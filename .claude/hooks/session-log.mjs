#!/usr/bin/env node
// SessionEnd hook: saves this session's token, cost and context report as one line in
// artifacts/metrics/sessions.jsonl (local, git-ignored), so the numbers outlive the transcript.
// Runs after the session ends: adds nothing to Claude's context and costs no tokens.
// The hook returns at once and a detached worker does the work; any error is ignored.
import { readFileSync, appendFileSync, mkdirSync, existsSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// Timestamps in the machine's own time zone, with its offset (2026-12-29T20:20:33+05:30): readable, and Date.parse still reads them.
const localIso = (d = new Date()) => { const o = -d.getTimezoneOffset(), p = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0"); return new Date(d.getTime() + o * 60000).toISOString().slice(0, 19) + (o >= 0 ? "+" : "-") + p(o / 60) + ":" + p(o % 60); };

const here = fileURLToPath(import.meta.url);

if (process.argv[2] === "--worker") {
  const [, , , transcript, reason, root] = process.argv;
  try {
    const script = join(root, ".claude", "scripts", "session-metrics.mjs");
    const out = execFileSync(process.execPath, [script, transcript, "--json"], { cwd: root, encoding: "utf8", timeout: 120000 });
    const report = JSON.parse(out);
    const dir = join(root, "artifacts", "metrics");
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, "sessions.jsonl"), JSON.stringify({ endedAt: localIso(), reason, ...report }) + "\n");
  } catch {}
  process.exit(0);
}

try {
  const input = JSON.parse(readFileSync(0, "utf8"));
  const transcript = input.transcript_path;
  const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || dirname(dirname(dirname(here)));
  if (transcript && existsSync(transcript)) {
    const child = spawn(process.execPath, [here, "--worker", transcript, String(input.reason || "other"), root],
      { detached: true, stdio: "ignore", windowsHide: true });
    child.on("error", () => {});
    child.unref();
  }
} catch {}
process.exit(0);
