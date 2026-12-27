// PreToolUse hook for the review agents: allows only "gh pr view" and "gh pr diff". Exit code 2 blocks.
import { readFileSync } from "node:fs";

const ALLOWED = /^gh pr (view|diff)( [A-Za-z0-9_.\/=,-]+)*$/;
let command = "";
try {
  command = String(JSON.parse(readFileSync(0, "utf8")).tool_input.command).trim();
} catch {
  // unreadable input is blocked below
}
if (!ALLOWED.test(command) || / (--web|-w)\b/.test(command)) {
  console.error('Blocked: reviewers may only run a plain "gh pr view" or "gh pr diff" command.');
  process.exit(2);
}
