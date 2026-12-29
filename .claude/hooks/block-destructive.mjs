#!/usr/bin/env node
// PreToolUse hook (matcher: Bash).
// Backstop for the permission deny list: permission patterns can be bypassed (e.g. /bin/rm, bash -c '...'),
// so this scans the whole command text. Exit code 2 = block, stderr is shown to Claude.
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

function readInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return {};
  }
}

// Record the block in the active ticket's blocks.log so /eng-pr and /eng-learn can spot false or repeated blocks.
// Only the rule and a short, truncated command or path are kept; never fails.
function logBlock(what, detail) {
  try {
    const root = process.env.CLAUDE_PROJECT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
    const key = readFileSync(join(root, "artifacts", ".active"), "utf8").trim();
    if (!/^[A-Z][A-Z0-9]*-\d+(-\d+)?(\.\d+)?$/.test(key)) return;
    appendFileSync(join(root, "artifacts", key, "blocks.log"), JSON.stringify({ ts: new Date().toISOString(), hook: "block-destructive", rule: what, detail: String(detail).slice(0, 200) }) + "\n");
  } catch {}
}

// The command with heredoc bodies and quoted strings blanked out (used by rules that must not match inside text).
function withoutQuotedText(cmd) {
  return cmd
    .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, "<<HEREDOC")
    .replace(/'[^']*'|"(?:\\[\s\S]|[^"\\])*"/g, "''");
}

const input = readInput();
const command = input.tool_input?.command ?? "";
if (!command) process.exit(0);

const rules = [
  [/\brm\s+(-[a-zA-Z]*\s+)*-[a-zA-Z]*(rf|fr)\b|\brm\s+(-[a-zA-Z]*r[a-zA-Z]*\s+-[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*\s+-[a-zA-Z]*r)/, "recursive force delete (rm -rf)"],
  [/\bgit(?:\s+(?:-[Cc]\s+\S+|--[a-z-]+=\S+))*\s+push\b.*(--force\b|--force-with-lease\b|\s-f(\s|$))/, "force push"],
  [/\bgit(?:\s+(?:-[Cc]\s+\S+|--[a-z-]+=\S+))*\s+push\b.*(?:^|[\s:/])(main|master|develop)(?:\s|$)/, "push to a protected branch"],
  [/\bgit(?:\s+(?:-[Cc]\s+\S+|--[a-z-]+=\S+))*\s+reset\s+--hard\b/, "git reset --hard"],
  [/\bgit(?:\s+(?:-[Cc]\s+\S+|--[a-z-]+=\S+))*\s+clean\s+-[a-zA-Z]*f/, "git clean -f"],
  [/\bsupabase\s+(link|projects)\b|\bsupabase\s+db\s+(push|pull|remote)\b/, "Supabase command that targets a remote project"],
  [/\b(drop\s+(table|database|schema)|truncate\s+table)\b/i, "destructive SQL (DROP/TRUNCATE)"],
  [/\bdocker\s+system\s+prune\b|\bdocker\s+volume\s+(rm|prune)\b/, "Docker prune/volume removal"],
  [/\bgh\s+(pr\s+merge|release|repo\s+delete)\b/, "gh merge/release/repo delete (humans do this)"],
  [/\bgit\b[^\n]*\s--no-verify\b|\bHUSKY=0\b/, "skipping git hooks (--no-verify / HUSKY=0)"],
  // A .env FILE name starts the token (after a space, quote, =, / or \): `process.env.X` in code is not a file.
  [/\b(cat|type|more|less|head|tail|grep|sed|awk|cp|mv|Get-Content)\b[^|;&\n]*(?:^|[\s"'=/\\*])\.env(?!\.(example|sample|template)\b)(\.[A-Za-z0-9_-]+)?(?![A-Za-z0-9_-])/, "reading .env files via the shell"],
  // Only env/printenv used as the command itself (line start, after | ; & or $( , or after xargs/sudo) with nothing
  // after it but a pipe, redirect or end. Checked on the command with quoted text and heredocs removed, so a grep
  // pattern like '\.env|x', a path like apps/.env or draft text inside node -e "..." is not read as a dump.
  [/(?:^\s*|[|;&(]\s*|\bxargs\s+|\bsudo\s+)(?:printenv|env)\s*(?:$|[|;&)>])/m, "dumping environment variables", withoutQuotedText],
  [/\b(curl|wget)\b[^|\n]*\|\s*(ba|z)?sh\b/, "piping a download into a shell"],
  [/\bchmod\s+-R\s+777\b/, "chmod -R 777"],
  // Plan approval and quick-mode consent belong to the developer, who runs them with the ! prefix. Claude may not run
  // them in any form (chained, inside node -e, behind a variable): a permission prompt alone was bypassed that way.
  [/eng-state[\s\S]*(?<![\w-])(approve-plan|quick|story-retry)(?![\w-])|(?<![\w-])(approve-plan|quick|story-retry)(?![\w-])[\s\S]*eng-state/, "plan approval or quick-mode consent: these are the developer's decisions. Show the plan (or run request-quick) and ask the developer to type: approve (HIGH: approve by <tech lead>)"],
  // Faking the typed approval: running the approval hook by hand, or starting a second Claude that types it.
  // Reading or committing the hook file stays allowed.
  [/\b(node|bun|deno)\b[^\n]*approve-prompt|(^|[|;&(]\s*)["']?[^\s"'|;&]*approve-prompt\.mjs/m, "running the approval hook by hand: only the developer's typed message may trigger it"],
  [/(?<![\w.-])claude(\.exe|\.cmd)?["']?\s+([^|;&\n]*\s)?(-p|--print)(?![\w-])/, "starting a nested headless Claude session (claude -p)"],
  [/^(?![\s\S]*eng-state\.mjs)[\s\S]*>>?\s*["']?\S*(state\.json|artifacts[\\/]\.active|audit\.log|quick-files\.json)/, "writing ticket state files (use node .claude/hooks/eng-state.mjs)"],
  [/^(?=[\s\S]*(state\.json|artifacts[\\/]\.(active|session-ticket\.json|pending-quick\.json)|audit\.log|blocks\.log|quick-files\.json))(?![\s\S]*eng-state\.mjs)(?=[\s\S]*(\btee\b|\bsed\s+-i|\brm\b|\bmv\b|\bcp\b|Set-Content|Out-File|Add-Content|writeFile))/, "modifying ticket state files (use node .claude/hooks/eng-state.mjs)"],
];

// Product knowledge: only the knowledge-keeper agent may touch it from the shell.
if (/product-knowledge/.test(command) && input.agent_type !== "knowledge-keeper") rules.unshift([/product-knowledge/, "the product knowledge base (use /eng-ask <project> <question>; only the knowledge-keeper agent opens it)"]);

for (const [re, what, view] of rules) {
  if (re.test(view ? view(command) : command)) {
    logBlock(what, command);
    process.stderr.write(`Blocked by company policy: ${what}. Command: ${command}\nIf this is genuinely required, ask the developer to run it themselves.\n`);
    process.exit(2);
  }
}

// One ticket per session, unless the developer decides otherwise: starting or switching to a different ticket in a
// session that already worked on one is stopped once, so Claude asks; --same-session records the developer's choice.
const start = command.match(/eng-state\.mjs["']?\s+(init|switch)\s+([A-Z][A-Z0-9]*-\d+(?:-\d+)?(?:\.\d+)?)/);
if (start && input.session_id) {
  const root = process.env.CLAUDE_PROJECT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const file = join(root, "artifacts", ".session-ticket.json");
  let prev = null;
  try { prev = JSON.parse(readFileSync(file, "utf8")); } catch {}
  if (prev && prev.session === input.session_id && prev.key !== start[2] && !/\s--same-session\b/.test(command)) {
    process.stderr.write(`This session already worked on ${prev.key}. Before starting ${start[2]}, ask the developer: run /clear first and start ${start[2]} in a fresh session (recommended: less context, lower cost), or continue in this session. Only if they choose to continue, repeat the command with --same-session.\n`);
    process.exit(2);
  }
  try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify({ session: input.session_id, key: start[2], at: new Date().toISOString() }) + "\n"); } catch {}
}
process.exit(0);
