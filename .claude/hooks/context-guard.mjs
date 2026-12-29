#!/usr/bin/env node
// PostToolUse hook: watches the main session's context size and stops a session before it grows too large.
// Context = the last main-session API call's input + cache read + cache write tokens, read from the transcript tail
// (subagent calls are not counted: they have their own context). Limits: "context" in framework-config.json.
//
// Runner session (AIIDF_RUNNER=<EPIC>, set by .claude/scripts/eng-epic-run.mjs for the fresh sessions it starts):
//   soft limit reached and a story just passed (story-pass)  -> tell Claude to end the session (clean restart point)
//   hard limit reached at any point                          -> tell Claude to finish the current step and end
//   it also records each session's context in artifacts/<EPIC>/runner/sessions/<session>.json for the runner.
// Interactive session: one warning per limit and session, so the developer can /clear and resume from disk.
// A message is shown to Claude through exit code 2 (stderr). Any error of its own: exit 0, never in the way.
import { readFileSync, writeFileSync, mkdirSync, existsSync, openSync, readSync, fstatSync, closeSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const ok = () => process.exit(0);
const say = (text) => { process.stderr.write(`[context guard] ${text}\n`); process.exit(2); };
let input = {};
try { input = JSON.parse(readFileSync(0, "utf8")); } catch { ok(); }

const root = process.env.CLAUDE_PROJECT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
let cfg = {};
try { cfg = JSON.parse(readFileSync(join(root, ".claude", "config", "framework-config.json"), "utf8")); } catch {}
const SOFT = cfg.context?.softTokens ?? 180000;
const HARD = cfg.context?.hardTokens ?? 230000;
const EVERY = cfg.context?.repeatEvery ?? 5;

// Last main-session assistant usage, read from the end of the transcript (at most the last 2 MB).
function contextOf(file) {
  let fd;
  try {
    fd = openSync(file, "r");
    const size = fstatSync(fd).size;
    const len = Math.min(size, 2 * 1024 * 1024);
    const buf = Buffer.alloc(len);
    readSync(fd, buf, 0, len, size - len);
    const lines = buf.toString("utf8").split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('"usage"')) continue;
      let e;
      try { e = JSON.parse(lines[i]); } catch { continue; }
      const u = e?.message?.usage;
      if (e?.type !== "assistant" || e.isSidechain || !u) continue;
      return (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    }
  } catch {} finally { if (fd !== undefined) closeSync(fd); }
  return 0;
}

const sid = String(input.session_id ?? "nosession").replace(/[^A-Za-z0-9_-]/g, "");
const ctx = input.transcript_path ? contextOf(input.transcript_path) : 0;
if (!ctx) ok();
const k = Math.round(ctx / 1000);
const cmd = String(input.tool_input?.command ?? "");
const storyPassed = input.tool_name === "Bash" && /eng-state\.mjs\s+story-pass\b/.test(cmd) && !/\b(fail|error)\b/i.test(JSON.stringify(input.tool_response ?? "").slice(0, 400));

// Per-session memory: what was already said, and how many calls since.
const memFile = join(tmpdir(), `aiidf-context-guard-${sid}.json`);
let mem = { calls: 0, warned: {}, peak: 0 };
try { mem = { ...mem, ...JSON.parse(readFileSync(memFile, "utf8")) }; } catch {}
mem.calls++;
mem.peak = Math.max(mem.peak, ctx);
const remember = () => { try { writeFileSync(memFile, JSON.stringify(mem)); } catch {} };

const runner = (process.env.AIIDF_RUNNER ?? "").trim();
if (runner && /^[A-Z][A-Z0-9_]*-\d+$/.test(runner)) {
  try {
    const dir = join(root, cfg.directories?.artifacts ?? "artifacts", runner, "runner", "sessions");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${sid}.json`), JSON.stringify({ session: sid, context: ctx, peak: mem.peak, calls: mem.calls, at: new Date().toISOString() }) + "\n");
  } catch {}
  if (ctx >= HARD) {
    const first = !mem.warned.hard;
    if (first || mem.calls - (mem.warned.hardAt ?? 0) >= EVERY) {
      mem.warned.hard = true; mem.warned.hardAt = mem.calls; remember();
      say(`HARD LIMIT: main-session context is ${k}k (limit ${Math.round(HARD / 1000)}k). Finish only the step in progress: if an agent is running, wait for its report; do not start a new story, agent or review round. Make sure eng-state reflects where you are, then end your turn with one line: "context restart at ${k}k". The epic runner starts a fresh session that resumes from the state on disk.`);
    }
  } else if (ctx >= SOFT && storyPassed) {
    mem.warned.soft = true; remember();
    say(`Context is ${k}k (restart point ${Math.round(SOFT / 1000)}k) and a story just passed, so its state is saved. Finish this story's wrap-up line (pending manual checks), do not start the next story, and end your turn with one line: "context restart at ${k}k". The epic runner continues in a fresh session.`);
  }
  remember();
  ok();
}

// Interactive session: warn once per limit.
if (ctx >= HARD && !mem.warned.hard) {
  mem.warned.hard = true; remember();
  say(`Main-session context is ${k}k, over the ${Math.round(HARD / 1000)}k limit. At the next safe point (a story passed, a stage finished) tell the developer: "Context is ${k}k. Recommended: /clear, then resume (for an epic: /eng-implement or /eng-review; state is on disk)." Do not start a large new step before telling them.`);
}
if (ctx >= SOFT && storyPassed && !mem.warned.soft) {
  mem.warned.soft = true; remember();
  say(`Context is ${k}k and a story just passed. Tell the developer: "Context is ${k}k. Recommended: /clear, then /eng-implement (state is on disk)." Then continue only if they say so.`);
}
remember();
ok();
