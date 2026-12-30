#!/usr/bin/env node
// UserPromptSubmit hook: the developer approves by typing it in the chat.
// Claude cannot submit a user prompt, and block-destructive.mjs stops Claude running approve-plan or quick itself,
// so a typed approval is the only way a plan is approved or quick mode is granted.
//
//   approve                      approves the active ticket's plan (stage "planned", any risk level), or a pending
//                                quick-mode request made in this session just before (see 1. below)
//   approve by <name>            the same, recording <name> as approver (optional)
//
// Anything else (questions, requested changes) passes through to Claude unchanged. What this hook prints is added
// to Claude's context, so Claude can tell the developer what was recorded. It never blocks a prompt.
import { readFileSync, existsSync, unlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

let input = {};
try { input = JSON.parse(readFileSync(0, "utf8")); } catch { process.exit(0); }
const prompt = String(input.prompt ?? "").trim();
const m = prompt.match(/^(?:approve|approved|approve (?:the )?plan)(?:\s+by\s+(.{2,60}?))?[.!]?$/i);

const root = process.env.CLAUDE_PROJECT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const pendingFile = join(root, "artifacts", ".pending-quick.json");

// A quick-mode request counts only for the developer's very next reply: any other typed message withdraws it.
// (Notifications Claude Code injects start with "<" and are not the developer's reply.)
if (!m) {
  if (existsSync(pendingFile) && prompt && !prompt.startsWith("<")) {
    let p = null;
    try { p = JSON.parse(readFileSync(pendingFile, "utf8")); } catch {}
    try { unlinkSync(pendingFile); } catch {}
    process.stdout.write(`[approval hook] The developer did not approve the quick-mode request${p?.key ? ` for ${p.key}` : ""}; it is withdrawn. Do not ask again unless the developer wants quick mode.\n`);
  }
  process.exit(0);
}
const approver = (m[1] ?? "").trim();
const state = join(root, ".claude", "hooks", "eng-state.mjs");
const run = (args) => spawnSync(process.execPath, [state, ...args], { cwd: root, encoding: "utf8" });
const say = (text) => { process.stdout.write(`[approval hook] ${text}\n`); process.exit(0); };
const REPEAT = "Tell the developer exactly who is recorded as approver, so they can correct it (a wrong approval is undone with revoke-plan).";

// "approve by end of day" names a time, not a person: refuse it rather than record a time as the approver.
const TIME_RE = /\b(today|tonight|tomorrow|yesterday|eod|eow|eom|noon|midnight|morning|afternoon|evening|later|asap|now|soon|monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekend|next (week|month|sprint)|end of (the )?(day|week|month|sprint))\b|\d/i;
if (approver && TIME_RE.test(approver)) say(`NOT approved: "${approver}" looks like a time, not a person. Ask the developer to type "approve" or "approve by <name>".`);

// 1. A pending quick-mode request (written by: eng-state.mjs request-quick <KEY> <project> --reason "...").
// It is honoured only when it was made in this session, less than 30 minutes ago and after the active ticket's last
// change; otherwise it is dropped and the typed approval goes to the active plan.
let dropped = "";
if (existsSync(pendingFile)) {
  let p = null;
  try { p = JSON.parse(readFileSync(pendingFile, "utf8")); } catch {}
  try { unlinkSync(pendingFile); } catch {}
  const at = Date.parse(p?.at ?? "");
  let activeChanged = 0;
  try {
    const active = readFileSync(join(root, "artifacts", ".active"), "utf8").trim();
    activeChanged = Date.parse(JSON.parse(readFileSync(join(root, "artifacts", active, "state.json"), "utf8")).updatedAt) || 0;
  } catch {}
  const why = !(p?.key && p?.project && p?.reason) ? "it was unreadable"
    : p.session && input.session_id && p.session !== input.session_id ? "it was made in another session"
    : !at || Date.now() - at > 30 * 60000 ? "it was more than 30 minutes old"
    : activeChanged > at ? "the active ticket changed after it"
    : "";
  if (why) dropped = `The pending quick-mode request${p?.key ? ` for ${p.key}` : ""} was dropped (${why}). `;
  else {
    const r = run(["quick", p.key, p.project, "--reason", p.reason, "--via", "prompt", ...(approver ? ["--approver", approver] : [])]);
    say(r.status === 0 ? `The developer typed "${prompt}": ${r.stdout.trim()}. ${REPEAT}` : `Quick mode was NOT granted: ${r.stderr.trim()}`);
  }
}

// 2. The active ticket's plan.
const st = run(["status"]);
if (st.status !== 0) say(`${dropped}The developer typed "${prompt}", but there is no active ticket with a plan to approve.`);
const r = run(["approve-plan", "--via", "prompt", ...(approver ? ["--approver", approver] : [])]);
say(r.status === 0
  ? `${dropped}The developer typed "${prompt}": ${r.stdout.trim()}. ${REPEAT}`
  : `${dropped}The plan was NOT approved: ${r.stderr.trim()}`);
