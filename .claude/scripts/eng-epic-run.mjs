#!/usr/bin/env node
// Epic runner: delivers an approved epic's stories in a chain of fresh headless Claude sessions, so no session's
// context grows past the limits in framework-config.json ("context"). Each session resumes from the state on disk
// (eng-state), runs the story loop (epic-delivery part B) and ends when the context guard says so, when every story
// has passed, or when it needs the developer. The interactive session starts this in the background after the plan
// approval, and is told when it ends.
//
//   node .claude/scripts/eng-epic-run.mjs <EPIC> [--max-sessions N]
//
// The last line is always "RUNNER-END <status>: <detail>". Exit codes:
//   0 all-passed (wrap-up next)   2 precondition   3 question or approval needed (artifacts/<EPIC>/runner/question.md)
//   4 session error   5 no progress   6 session limit   7 another runner is active for this epic
// Files: artifacts/<EPIC>/runner/ runner.log, session-<n>.json (each session's result), sessions/ (context per
// session, written by the context guard), question.md (written by a session), answers.md (written by the
// interactive session with the developer's answers), brief.md (optional standing instructions); every new session reads both first.
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const cfg = JSON.parse(readFileSync(join(ROOT, ".claude", "config", "framework-config.json"), "utf8"));
const R = cfg.epic?.runner ?? {};
const args = process.argv.slice(2);
const EPIC = args[0] ?? "";
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const MAX = Number(flag("--max-sessions") ?? R.maxSessions ?? 10);
const MAX_IDLE = R.maxIdleSessions ?? 2;
const TIMEOUT_MIN = R.sessionTimeoutMinutes ?? 180;

const ARTIFACTS = join(ROOT, cfg.directories?.artifacts ?? "artifacts");
const DIR = join(ARTIFACTS, EPIC, "runner");
const QUESTION = join(DIR, "question.md");
const LOG = join(DIR, "runner.log");
const LOCK = join(DIR, "lock.json");

const out = (line) => { console.log(line); try { appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`); } catch {} };
function end(code, status, detail) {
  try { if (existsSync(LOCK) && JSON.parse(readFileSync(LOCK, "utf8")).pid === process.pid) unlinkSync(LOCK); } catch {}
  out(`RUNNER-END ${status}: ${detail}`);
  process.exit(code);
}

if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(EPIC)) { console.log("usage: node .claude/scripts/eng-epic-run.mjs <EPIC> [--max-sessions N]"); console.log("RUNNER-END precondition: missing or invalid epic key"); process.exit(2); }
const stateFile = join(ARTIFACTS, EPIC, "state.json");
const loadState = () => JSON.parse(readFileSync(stateFile, "utf8"));
if (!existsSync(stateFile)) { console.log(`RUNNER-END precondition: no state for ${EPIC}`); process.exit(2); }
mkdirSync(join(DIR, "sessions"), { recursive: true });

let s = loadState();
if (s.mode !== "epic") end(2, "precondition", `${EPIC} is not an epic`);
if (!s.planApproved) end(2, "precondition", `the epic plan of ${EPIC} is not approved (the developer types approve)`);
if (existsSync(QUESTION)) end(3, "question", `a question is still open in artifacts/${EPIC}/runner/question.md; answer it in answers.md and delete question.md first`);
if (existsSync(LOCK)) {
  let alive = false;
  try { process.kill(JSON.parse(readFileSync(LOCK, "utf8")).pid, 0); alive = true; } catch {}
  if (alive) { console.log(`RUNNER-END busy: another runner is active for ${EPIC}`); process.exit(7); }
}
writeFileSync(LOCK, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }) + "\n");

const passed = (st) => (st.stories ?? []).filter((t) => t.status === "passed").map((t) => t.key);
const needsApproval = (st) => (st.stories ?? []).filter((t) => t.needsApproval).map((t) => t.key);

const PROMPT = `Continue epic ${EPIC} from its current state: run the story loop (epic-delivery skill, part B) exactly as /eng-implement does.`;
const RULES = [
  `You are a fresh session started by the AIIDF epic runner for epic ${EPIC}. Nobody watches this session and nobody can answer you in it.`,
  `- First run \`node .claude/hooks/eng-state.mjs status\`. Then read artifacts/${EPIC}/runner/brief.md (standing instructions from the developer) and artifacts/${EPIC}/runner/answers.md (answers to earlier questions) if they exist; follow them.`,
  "- A story already in progress: continue it from the working tree (its changes since its start SHA are kept) and from its files in artifacts; do not start it over.",
  `- A question about one story, or its review round limit: run \`node .claude/hooks/eng-state.mjs story-park <STORY> --reason "<question>"\`, add the story, question, options and your recommendation to artifacts/${EPIC}/runner/parked.md, and go on with the next story that can start. Never guess an answer.`,
  `- A parked story the developer has answered (answers.md, or retry recorded): start it again with story-start, which restores its work.`,
  `- When no story can start, or for a plan change, a hook or permission block, or a failure that affects the whole epic: write artifacts/${EPIC}/runner/question.md (every open question, with options and your recommendation), then end your turn.`,
  "- Never end your turn while an agent is running: wait for its report first.",
  "- When the context guard tells you to end your turn, end it as it says.",
  "- Do not start the epic wrap-up (part C): when every story has passed, end your turn with: all stories passed.",
  "- Manual checks belong to the developer: record them as pending and continue.",
].join("\n");

const STRIP = ["CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_CHILD_SESSION", "CLAUDE_CODE_CHILD_NOTES_DIR",
  "CLAUDE_CODE_SESSION_ATTENDED", "CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN", "CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS",
  "CLAUDE_CODE_EXECPATH", "CLAUDE_PID", "CLAUDE_PROJECT_DIR", "CLAUDE_EFFORT", "AI_AGENT"];

function runSession() {
  const env = { ...process.env, AIIDF_RUNNER: EPIC };
  for (const k of STRIP) delete env[k];
  const cliArgs = ["-p", "--output-format", "json", "--permission-mode", R.permissionMode ?? "auto",
    "--allowedTools", ...(R.allowedTools ?? ["Bash(git -C repos/* commit *)"]), "--append-system-prompt", RULES];
  if (R.autocompactTokens) cliArgs.push("--autocompact", String(R.autocompactTokens));
  if (R.model) cliArgs.push("--model", R.model);
  const bin = process.env.AIIDF_CLAUDE_BIN || "claude";
  const [cmd, full] = bin.endsWith(".mjs") ? [process.execPath, [bin, ...cliArgs]] : [bin, cliArgs];
  return new Promise((done) => {
    const child = spawn(cmd, full, { cwd: ROOT, env, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    const timer = setTimeout(() => { stderr += `\n[runner] killed after ${TIMEOUT_MIN} minutes`; child.kill(); }, TIMEOUT_MIN * 60000);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) => { clearTimeout(timer); done({ code: -1, stdout, stderr: `${stderr}\n${e.message}` }); });
    child.on("close", (code) => { clearTimeout(timer); done({ code, stdout, stderr }); });
    child.stdin.end(PROMPT);
  });
}

const peakOf = (sid) => { try { return JSON.parse(readFileSync(join(DIR, "sessions", `${sid}.json`), "utf8")).peak ?? 0; } catch { return 0; } };
const oneLine = (t, n = 160) => String(t ?? "").replace(/\s+/g, " ").trim().slice(-n);

let idle = 0, cost = 0;
out(`runner start: ${EPIC}, ${passed(s).length}/${(s.stories ?? []).length} stories passed, at most ${MAX} sessions`);
for (let n = 1; n <= MAX; n++) {
  s = loadState();
  const before = passed(s);
  if ((s.stories ?? []).length && before.length === s.stories.length) end(0, "all-passed", `all ${before.length} stories of ${EPIC} passed; next: the wrap-up (/eng-review)`);
  if (needsApproval(s).length) end(3, "approval", `changed story plans need the developer's approval: ${needsApproval(s).join(", ")}`);

  const started = Date.now();
  const r = await runSession();
  let j = {};
  try { j = JSON.parse(r.stdout); } catch {}
  writeFileSync(join(DIR, `session-${n}.json`), JSON.stringify({ exit: r.code, result: j, stderr: r.stderr.slice(-4000) }, null, 2) + "\n");
  cost += j.total_cost_usd ?? 0;

  s = loadState();
  const now = passed(s);
  const gained = now.filter((k) => !before.includes(k));
  const current = s.currentStory ? ` | in progress ${s.currentStory}` : "";
  const denials = (j.permission_denials ?? []).map((d) => d.tool_name + (d.tool_input?.command ? `(${String(d.tool_input.command).slice(0, 60)})` : ""));
  const peak = peakOf(j.session_id ?? "");
  out(`session ${n}: passed ${gained.length ? gained.join(", ") : "none"}${current} | peak ${peak ? Math.round(peak / 1000) + "k" : "?"} | $${(j.total_cost_usd ?? 0).toFixed(2)} | ${j.num_turns ?? "?"} turns | ${Math.round((Date.now() - started) / 60000)} min${denials.length ? ` | denied: ${denials.join("; ")}` : ""} | "${oneLine(j.result)}"`);

  if (existsSync(QUESTION)) end(3, "question", `see artifacts/${EPIC}/runner/question.md: ${oneLine(readFileSync(QUESTION, "utf8"), 300)}`);
  if (r.code !== 0 || j.is_error || !j.session_id) end(4, "error", `session ${n} failed (exit ${r.code}): ${oneLine(j.result || r.stderr, 300)}`);
  if (needsApproval(s).length) end(3, "approval", `changed story plans need the developer's approval: ${needsApproval(s).join(", ")}`);
  if (s.stories.length && now.length === s.stories.length) end(0, "all-passed", `all ${now.length} stories of ${EPIC} passed in ${n} session(s), $${cost.toFixed(2)}; next: the wrap-up (/eng-review)`);
  idle = gained.length ? 0 : idle + 1;
  if (idle >= MAX_IDLE) end(5, "no-progress", `${idle} sessions in a row passed no story${denials.length ? `; denied: ${denials.join("; ")}` : ""}; last: "${oneLine(j.result, 300)}"`);
}
end(6, "session-limit", `${MAX} sessions used, ${passed(loadState()).length}/${loadState().stories.length} stories passed, $${cost.toFixed(2)}`);
