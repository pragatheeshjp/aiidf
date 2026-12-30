#!/usr/bin/env node
// PreToolUse hook (matcher: any Atlassian MCP server, whatever its name: mcp__atlassian__*,
// mcp__atlassian-mcp-v2__*, mcp__claude_ai_Atlassian__*). Jira is read, commented on and moved between
// statuses only; Claude never creates, edits, links, logs work on or deletes Jira issues. A split stays in
// artifacts/ (part keys such as SMD-5.1). Exit code 2 = block, stderr is shown to Claude.
//   reads (get*, list*, search*, lookup*, discover, ...)          allowed
//   comment, transition                                            allowed when artifacts/<active>/jira-draft.md
//                                                                  exists; the permission prompt still asks
//   Confluence operations                                          left to the permission rules
//   anything else (create, edit, link, worklog, delete, unknown)   blocked
// For executeRead / executeWrite / executeDestructive the operation is the "name" inside the input.
import { readFileSync, existsSync, appendFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// Timestamps in the machine's own time zone, with its offset (2026-12-29T20:20:33+05:30): readable, and Date.parse still reads them.
const localIso = (d = new Date()) => { const o = -d.getTimezoneOffset(), p = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0"); return new Date(d.getTime() + o * 60000).toISOString().slice(0, 19) + (o >= 0 ? "+" : "-") + p(o / 60) + ":" + p(o % 60); };

// Fail closed: a crash in this guard blocks the tool call instead of letting it through (exit 1 would allow it).
process.on("uncaughtException", (e) => {
  process.stderr.write(`Blocked: the jira-guard guard failed (${e?.message ?? e}). Ask the developer to check .claude/hooks/jira-guard.mjs.\n`);
  process.exit(2);
});

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {}
const tool = String(input.tool_name ?? "");
if (!/^mcp__.*atlassian/i.test(tool)) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const activeFile = join(root, "artifacts", ".active");
const active = existsSync(activeFile) ? readFileSync(activeFile, "utf8").trim() : "";

function block(why, op) {
  try {
    if (/^[A-Z][A-Z0-9]*-\d+(-\d+)?(\.\d+)?$/.test(active)) appendFileSync(join(root, "artifacts", active, "blocks.log"), JSON.stringify({ ts: localIso(), hook: "jira-guard", rule: why, detail: op.slice(0, 200) }) + "\n");
  } catch {}
  process.stderr.write(`BLOCKED by jira-guard: ${why} (${op}). Jira is only read, commented on and moved between statuses; Claude never creates, edits, links or deletes issues. A split stays in artifacts/ as part keys (KEY.1, KEY.2). Do not try another way; tell the developer.\n`);
  process.exit(2);
}

const toolOp = tool.split("__").pop();
const op = /^execute(Read|Write|Destructive)$/.test(toolOp) ? String(input.tool_input?.name ?? "") : toolOp;
if (toolOp === "executeDestructive") block("destructive Jira operation", op || toolOp);
if (!op) block("operation name missing", toolOp);

if (/confluence/i.test(op)) process.exit(0);
if (/^(get|list|search|lookup|fetch|discover|atlassianUserInfo|atlassianHome)/i.test(op) && toolOp !== "executeWrite") process.exit(0);
if (/^(addCommentToJiraIssue|addOrEditJiraIssueComment|transitionJiraIssue)$/i.test(op)) {
  if (!active || !existsSync(join(root, "artifacts", active, "jira-draft.md"))) block("no approved draft: write artifacts/<KEY>/jira-draft.md and get the developer's approval first", op);
  process.exit(0);
}
block("Jira write other than a comment or a status change", op);
