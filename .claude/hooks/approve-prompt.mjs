#!/usr/bin/env node
// UserPromptSubmit hook: the developer approves by typing it in the chat.
// Claude cannot submit a user prompt, and block-destructive.mjs stops Claude running approve-plan or quick itself,
// so a typed approval is the only way a plan is approved or quick mode is granted.
//
//   approve                      approves the active ticket's plan (stage "planned")
//   approve by <name>            the same, recording <name> as approver (required for HIGH: the tech lead)
//   approve quick <KEY>          grants the pending quick-mode request for that ticket (expires after 30 minutes)
//   retry <STORY>                more review rounds for an epic story that reached the limit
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
const m = prompt.match(/^(?:approve\s+quick\s+([A-Z][A-Z0-9]*-\d+(?:-\d+)?(?:\.\d+)?)|approve|approved|approve (?:the )?plan)(?:\s+by\s+(.{2,60}?))?[.!]?$/i);
const retry = prompt.match(/^retry\s+([A-Z][A-Z0-9]*-\d+(?:-\d+)?(?:\.\d+)?)[.!]?$/i);
if (!m && !retry) process.exit(0);
const quickKey = (m?.[1] ?? "").toUpperCase();
const approver = (m?.[2] ?? "").trim();
const QUICK_TTL_MS = 30 * 60 * 1000;

const root = process.env.CLAUDE_PROJECT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const state = join(root, ".claude", "hooks", "eng-state.mjs");
const run = (args) => spawnSync(process.execPath, [state, ...args], { cwd: root, encoding: "utf8" });
const say = (text) => { process.stdout.write(`[approval hook] ${text}\n`); process.exit(0); };
const REPEAT = "Tell the developer exactly who is recorded as approver, so they can correct it (a wrong approval is undone with revoke-plan).";

// "approve by end of day" names a time, not a person: refuse it rather than record a time as the approver.
const TIME_RE = /\b(today|tonight|tomorrow|yesterday|eod|eow|eom|noon|midnight|morning|afternoon|evening|later|asap|now|soon|monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekend|next (week|month|sprint)|end of (the )?(day|week|month|sprint))\b|\d/i;
if (approver && TIME_RE.test(approver)) say(`NOT approved: "${approver}" looks like a time, not a person. Ask the developer to type "approve" or "approve by <name>".`);

if (retry) {
  const r = run(["story-retry", retry[1].toUpperCase()]);
  say(r.status === 0 ? `The developer typed "${prompt}": ${r.stdout.trim()}.` : `No retry was recorded: ${r.stderr.trim()}`);
}

// 1. A pending quick-mode request (written by: eng-state.mjs request-quick <KEY> <project> --reason "...").
// Only "approve quick <KEY>" grants it, so an old request can never take over the approval of a plan.
const pendingFile = join(root, "artifacts", ".pending-quick.json");
const drop = () => { try { unlinkSync(pendingFile); } catch {} };
let pending = null;
if (existsSync(pendingFile)) {
  try { pending = JSON.parse(readFileSync(pendingFile, "utf8")); } catch {}
  if (!(pending?.key && pending?.project && pending?.reason && Date.now() - Date.parse(pending.at) < QUICK_TTL_MS)) {
    pending = null;
    drop();
  }
}
if (quickKey) {
  if (!pending) say("Quick mode was NOT granted: no quick-mode request is waiting (requests expire after 30 minutes). Run request-quick again.");
  if (pending.key !== quickKey) say(`Quick mode was NOT granted: the waiting request is for ${pending.key}, not ${quickKey}.`);
  drop();
  const r = run(["quick", pending.key, pending.project, "--reason", pending.reason, "--via", "prompt", ...(approver ? ["--approver", approver] : [])]);
  say(r.status === 0 ? `The developer typed "${prompt}": ${r.stdout.trim()}. ${REPEAT}` : `Quick mode was NOT granted: ${r.stderr.trim()}`);
}
const HINT = pending ? ` A quick-mode request for ${pending.key} is also waiting: to grant it, the developer types: approve quick ${pending.key}` : "";

// 2. The active ticket's plan.
const st = run(["status"]);
if (st.status !== 0) say(`The developer typed "${prompt}", but there is no active ticket with a plan to approve.${HINT}`);
const r = run(["approve-plan", "--via", "prompt", ...(approver ? ["--approver", approver] : [])]);
say(r.status === 0
  ? `The developer typed "${prompt}": ${r.stdout.trim()}. ${REPEAT}${HINT}`
  : `The plan was NOT approved: ${r.stderr.trim()} (for HIGH risk the developer types: approve by <tech lead name>)${HINT}`);
