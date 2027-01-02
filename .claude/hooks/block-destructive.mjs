#!/usr/bin/env node
// PreToolUse hook (matcher: Bash|PowerShell: the same command field).
// Backstop for the permission deny list: permission patterns can be bypassed (e.g. /bin/rm, bash -c '...'),
// so this scans the whole command text. Exit code 2 = block, stderr is shown to Claude.
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from "node:fs";
import { join, resolve, dirname, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
// Timestamps in the machine's own time zone, with its offset (2026-12-29T20:20:33+05:30): readable, and Date.parse still reads them.
const localIso = (d = new Date()) => { const o = -d.getTimezoneOffset(), p = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0"); return new Date(d.getTime() + o * 60000).toISOString().slice(0, 19) + (o >= 0 ? "+" : "-") + p(o / 60) + ":" + p(o % 60); };

// Fail closed: a crash in this guard blocks the command instead of letting it through (exit 1 would allow it).
process.on("uncaughtException", (e) => {
  process.stderr.write(`Blocked: the block-destructive guard failed (${e?.message ?? e}). Ask the developer to check .claude/hooks/block-destructive.mjs.\n`);
  process.exit(2);
});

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
    appendFileSync(join(root, "artifacts", key, "blocks.log"), JSON.stringify({ ts: localIso(), hook: "block-destructive", rule: what, detail: String(detail).slice(0, 200) }) + "\n");
  } catch {}
}

// The command with heredoc bodies and quoted strings blanked out (used by rules that must not match inside text).
function withoutQuotedText(cmd) {
  return cmd
    .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, "<<HEREDOC")
    .replace(/'[^']*'|"(?:\\[\s\S]|[^"\\])*"/g, "''");
}

// The command without its plain eng-state.mjs parts: each part (split at && || ; | and line breaks) that is an
// eng-state.mjs call with no redirect is dropped; everything else is kept for the state-file rules.
function outsideEngState(cmd) {
  return cmd.split(/&&|\|\||;|\||\r?\n/)
    .filter((part) => !(/^\s*node\s+["']?(\.[\\/])?\.claude[\\/]hooks[\\/]eng-state\.mjs["']?(\s|$)/.test(part) && !/>/.test(part)))
    .join("\n");
}

// The command split into its parts (at && || ; | and line breaks), one per line, so a rule that reads one command
// (".", "[^\n]") never runs from one part into the next: "git push -u origin x && git log origin/main" is two parts.
const byPart = (cmd) => cmd.split(/&&|\|\||;|\||\r?\n/).join("\n");
// Free text dropped: the values of --reason, --title, --note, --no-jira and -m, so a reason that says "quick fix" or a
// commit message is not read as a command.
const withoutFreeText = (cmd) => cmd.replace(/(--(?:reason|title|note|no-jira|message)|\s-m)(\s*=\s*|\s+)("(?:\\[\s\S]|[^"\\])*"|'[^']*'|\S+)/g, "$1 X");
// A part that only checks or lists names (ls, test, git ls-files, git check-ignore, ...) does not read a file's content.
const NAME_ONLY = /^\s*(?:ls|dir|test|\[|stat|Test-Path|git(?:\s+-C\s+\S+)?\s+(?:ls-files|check-ignore|status))\b/;
const readsEnvFile = (cmd) => cmd.split("\n").filter((part) => !NAME_ONLY.test(part)).join("\n");
const SECRET_NAME = String.raw`\w*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY|CREDENTIAL|_PAT\b|^PAT\b)\w*`;
const GIT = String.raw`\bgit(?:\s+(?:-[Cc]\s+\S+|-c\s+\S+|--[a-z-]+=\S+))*\s+`;

// Text is not a command. A heredoc fed to anything but an interpreter (cat > file <<EOF ... EOF) is text, and so is a
// quoted string with spaces (prose such as "secrets live in .env files"). Both are dropped before the text-sensitive
// rules run. Kept: heredocs fed to an interpreter (node, python, sh ...), the code given to node -e/-p, python -c,
// sh/bash -c or pwsh -Command, and quoted strings without spaces (a quoted path such as ".env").
const INTERPRETER = /\b(?:node|nodejs|python3?|py|sh|bash|zsh|dash|pwsh|powershell|perl|ruby|deno|bun|php|osascript)\b/i;
const CODE_FLAG_BEFORE = /(?:\bnode\s+(?:-e|-p|--eval|--print)|\bpython3?\s+-c|\b(?:ba|z|da)?sh\s+-c|\b(?:pwsh|powershell)(?:\.exe)?\s+-Command|\bcmd(?:\.exe)?\s+\/c)\s*$/i;
function withoutTextHeredocs(cmd) {
  return cmd.replace(/(^|\n)([^\n]*?)<<-?\s*(['"]?)(\w+)\3([^\n]*)\n([\s\S]*?)\n[ \t]*\4[ \t]*(?=\n|$)/g,
    (whole, pre, line, q, tag, rest) => (INTERPRETER.test(line) ? whole : `${pre}${line}<<HEREDOC${rest}`));
}
function withoutProse(cmd) {
  const c = withoutTextHeredocs(cmd);
  return c.replace(/'[^']*'|"(?:\\[\s\S]|[^"\\])*"/g, (q, off) => (/\s/.test(q) && !CODE_FLAG_BEFORE.test(c.slice(Math.max(0, off - 40), off)) ? "''" : q));
}

// The framework (.claude/settings*.json, hooks/, config/, validation/) changes only in a maintainer session: Claude Code
// started by the developer with AIIDF_MAINTAINER=1. Outside one, a command part that names those paths is blocked unless
// it only runs a framework script, reads, or stages and commits (git add/commit change no working files). Free-text
// values (-m "..." etc.) are ignored, so a commit message may name the files.
const FRAMEWORK_PATH = /(?:^|[\s"'=\/\\(<>])\.claude[\\/](?:settings(?:\.local)?\.json|hooks[\\/]|config[\\/]|validation[\\/])/im;
const NO_REDIRECT_INTO_FRAMEWORK = String.raw`(?![^\n]*>\s*["']?[^\s"']*\.claude[\\/])`;
const FRAMEWORK_READ = new RegExp(String.raw`^(?:[A-Za-z_]\w*=\S*\s+)*(?:node\s+["']?(?:\.[\\/])?\.claude[\\/](?:hooks|scripts|validation)[\\/][\w.-]+\.mjs\b|(?:cat|head|tail|less|more|grep|egrep|rg|ls|dir|wc|diff|stat|file)\b|git(?:\s+-C\s+\S+)*\s+(?:diff|log|show|status|add|commit|ls-files|blame|grep)\b)` + NO_REDIRECT_INTO_FRAMEWORK, "i");
const frameworkWrites = (cmd) => process.env.AIIDF_MAINTAINER === "1" ? "" :
  withoutProse(withoutFreeText(cmd)).split(/&&|\|\||;|\||\r?\n/).map((part) => part.trim()).filter((part) => FRAMEWORK_PATH.test(part) && !FRAMEWORK_READ.test(part)).join("\n");

const input = readInput();
const command = input.tool_input?.command ?? "";
if (!command) process.exit(0);

// Updating the AIIDF workspace is the developer's step: they run node .claude/scripts/upgrade.mjs themselves (in a
// terminal, or with the ! prefix). Claude may run it only with --check, and may not pull the workspace's own git repository,
// or merge, rebase or reset it onto the remote (the AIIDF root, not a product repo under repos/): that would swap the hooks and
// settings under the running session. The folder is followed through cd and git -C, starting at the session's folder.
const WORKSPACE = process.env.CLAUDE_PROJECT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
function updatesWorkspace(cmd) {
  let cur = resolve(input.cwd || WORKSPACE);
  for (const raw of withoutProse(withoutFreeText(cmd)).split(/&&|\|\||;|\||\r?\n/)) {
    // sh -c "git pull" runs the same command: read the code inside.
    const part = raw.trim().replace(/^(?:[A-Za-z_]\w*=\S*\s+)*(?:ba|z|da)?sh\s+-c\s+["']?/, "");
    const cd = part.match(/^(?:cd|pushd|Set-Location)\s+["']?([^"'\s]+)["']?\s*$/i);
    if (cd) { cur = resolve(cur, cd[1]); continue; }
    if (/(?:^|[\s"'\/\\])upgrade\.mjs\b/i.test(part) && !/(?:^|\s)--check(?=\s|$)/.test(part) && !/^(?:cat|head|tail|less|more|grep|rg|ls|wc|diff|git\s+(?:diff|log|show|add|commit))\b/.test(part)) return true;
    const g = part.match(new RegExp(String.raw`^(?:[A-Za-z_]\w*=\S*\s+)*git((?:\s+(?:-[Cc]\s+\S+|-c\s+\S+|--[a-z-]+=\S+))*)\s+(?:pull\b|(?:merge|rebase|reset)\b(?=[^\n]*(?:\borigin\b|\bupstream\b|FETCH_HEAD|@\{u(?:pstream)?\})))`, "i"));
    if (!g) continue;
    const c = g[1].match(/-C\s+["']?([^"'\s]+)/);
    const rel = relative(WORKSPACE, c ? resolve(cur, c[1]) : cur);
    if (rel.startsWith("..") || isAbsolute(rel)) continue; // outside the workspace
    if (/^repos[\\/][^\\/]/.test(rel)) continue; // a product repository
    return true;
  }
  return false;
}

const rules = [
  // Destructive commands, each read within one part of the command; flags in any order, case or long form.
  [/\brm\b(?=[^\n]*\s(?:-[a-zA-Z]*[rR][a-zA-Z]*|--recursive)(?=\s|$))(?=[^\n]*\s(?:-[a-zA-Z]*f[a-zA-Z]*|--force)(?=\s|$))/m, "recursive force delete (rm -rf)", byPart],
  [/\b(?:Remove-Item|ri|del|erase|rmdir|rd)\b(?=[^\n]*\s-Recurse\b)(?=[^\n]*\s-Force\b)|\b(?:rd|rmdir|del|erase)\b(?=[^\n]*\s\/s\b)(?=[^\n]*\s\/q\b)/im, "recursive force delete (PowerShell or cmd)", byPart],
  [new RegExp(GIT + String.raw`push\b[^\n]*(?:\s--force(?:-with-lease|-if-includes)?\b|\s-[a-zA-Z]*f[a-zA-Z]*(?=\s|$)|\s["']?\+[^\s"']+)`, "m"), "force push", byPart],
  [new RegExp(GIT + String.raw`push\b[^\n]*(?:\s|:|\/|"|')(?:main|master|develop)(?=["'\s)]|$)`, "m"), "push to a protected branch", byPart],
  [new RegExp(GIT + String.raw`reset\b[^\n]*\s--hard\b`, "m"), "git reset --hard", byPart],
  [new RegExp(GIT + String.raw`clean\b[^\n]*\s(?:-[a-zA-Z]*f[a-zA-Z]*|--force)(?=\s|$)`, "m"), "git clean -f", byPart],
  [/\bsupabase\s+(link|projects)\b|\bsupabase\s+db\s+(push|pull|remote)\b/, "Supabase command that targets a remote project"],
  [/\b(drop\s+(table|database|schema)|truncate\s+table)\b/i, "destructive SQL (DROP/TRUNCATE)"],
  [/\bdocker\s+system\s+prune\b|\bdocker\s+volume\s+(rm|prune)\b/, "Docker prune/volume removal"],
  [/\bgh\s+(pr\s+merge|release|repo\s+delete)\b/, "gh merge/release/repo delete (humans do this)"],
  // Checked without quoted text and heredocs, so a note or commit message that only mentions the flag is not blocked;
  // the same text handed to a shell or node to run (sh -c "...", bash <<EOF, node -e "...") still is.
  [new RegExp(String.raw`\bgit\b[^\n]*\s--no-verify\b|\bHUSKY=(0\b|'')|` + GIT + String.raw`commit\b[^\n]*\s-[a-zA-Z]*n[a-zA-Z]*(?=\s|$)`, "m"), "skipping git hooks (--no-verify, -n or HUSKY=0)", (c) => byPart(withoutQuotedText(c))],
  [/(\b(sh|bash|zsh|cmd|pwsh|powershell)(\.exe)?\s+(-c|\/c|-Command)\b|\b(sh|bash|zsh)\s*<<|\bnode\s+(-e|--eval|-p)\b)[\s\S]*(\bgit\b[\s\S]*--no-verify\b|\bHUSKY=["']?0\b)/i, "skipping git hooks (--no-verify / HUSKY=0)"],
  // Any command that names a .env file, whatever the program (a part that only lists or tests names is fine). The name
  // starts a token (after a space, quote, =, /, ( or a path's backslash): `process.env.X` in code and a regex such as
  // '\.env' are not files. Wildcards that can match .env (.e*, .en?, .*) count. .env.example/.sample/.template are fine.
  [/(?:^|[\s"'=\/(<:]|(?<=[\w~.-])\\)(?:\.env(?!\.(?:example|sample|template)\b)(?:\.[A-Za-z0-9_*-]+)?(?![A-Za-z0-9_-])|\.(?:e|en|env)?[*?\[])/im, "reading .env files via the shell", (c) => readsEnvFile(byPart(withoutProse(c)))],
  // Secret-looking variables printed, and whole-environment dumps (printenv with or without a name, export -p,
  // node printing process.env, PowerShell env: listings). process.env.PORT in code and echo $PATH stay allowed.
  [new RegExp(String.raw`\b(?:echo|printf|Write-Output|Write-Host|print)\b[^\n]*\$\{?(?:env:)?` + SECRET_NAME + String.raw`|\bprocess\.env(?:\.|\[\s*['"])` + SECRET_NAME, "im"), "printing a secret environment variable", (c) => byPart(withoutTextHeredocs(c))],
  [/(?:^|\n)\s*(?:sudo\s+)?printenv\b|\bexport\s+-p\b|\bdeclare\s+-x\b|\bnode\s+(?:-p|--print|-e|--eval)\b[^\n]*\bprocess\.env\b(?!\s*(?:\.|\[|\?\.)\s*['"]?\w)|\b(?:Get-ChildItem|gci|ls|dir|Get-Item)\s+env:|\[Environment\]::GetEnvironmentVariables/im, "dumping environment variables", byPart],
  // Only env/printenv used as the command itself (line start, after | ; & or $( , or after xargs/sudo) with nothing
  // after it but a pipe, redirect or end. Checked on the command with quoted text and heredocs removed, so a grep
  // pattern like '\.env|x', a path like apps/.env or draft text inside node -e "..." is not read as a dump.
  [/(?:^\s*|[|;&(]\s*|\bxargs\s+|\bsudo\s+)(?:printenv|env)\s*(?:$|[|;&)>])/m, "dumping environment variables", withoutQuotedText],
  [/\b(curl|wget)\b[^|\n]*\|\s*(ba|z)?sh\b/, "piping a download into a shell"],
  [/\bchmod\s+-R\s+777\b/, "chmod -R 777"],
  // Plan approval and quick-mode consent belong to the developer, who runs them with the ! prefix. Claude may not run
  // them in any form (chained, inside node -e, behind a variable): a permission prompt alone was bypassed that way.
  [/eng-state[\s\S]*(?<![\w-])(approve-plan|quick)(?![\w-])|(?<![\w-])(approve-plan|quick)(?![\w-])[\s\S]*eng-state/, "plan approval or quick-mode consent: these are the developer's decisions. Show the plan (or run request-quick) and ask the developer to type: approve", withoutFreeText],
  [/^U$/, "updating the AIIDF workspace (upgrade.mjs, or git pull, or a merge, rebase or reset onto origin in the workspace root); the developer runs: node .claude/scripts/upgrade.mjs (Claude may run it with --check)", (c) => (updatesWorkspace(c) ? "U" : "")],
  [FRAMEWORK_PATH, "changing the framework (.claude settings, hooks, config or validation) from the shell; that needs a maintainer session: the developer starts Claude Code with AIIDF_MAINTAINER=1", frameworkWrites],
  // State file names match only as whole names: gate-audit.log or my-state.json are ordinary files.
  // Checked part by part (split at && || ; | and line breaks): only a part that is itself an eng-state.mjs call, with no
  // redirect, is exempt. A mention of eng-state.mjs elsewhere in the command no longer exempts the whole command.
  [/>>?\s*["']?(?:\S*[\\/])?(state\.json|artifacts[\\/]\.active|audit\.log|quick-files\.json)(?![\w.-])/i, "writing ticket state files (use node .claude/hooks/eng-state.mjs)", outsideEngState],
  [/--output[= ]\s*["']?(?:\S*[\\/])?(state\.json|audit\.log|blocks\.log|quick-files\.json|\.active|\.session-ticket\.json|\.pending-quick\.json)(?![\w.-])/i, "writing ticket state files (use node .claude/hooks/eng-state.mjs)"],
  [/^(?=[\s\S]*((?<![\w.-])(state\.json|audit\.log|blocks\.log|quick-files\.json)(?![\w.-])|artifacts[\\/]\.(active|session-ticket\.json|pending-quick\.json)))(?=[\s\S]*(\btee\b|\bsed\s+-i|\brm\b|\bmv\b|\bcp\b|Set-Content|Out-File|Add-Content|writeFile))/i, "modifying ticket state files (use node .claude/hooks/eng-state.mjs)", outsideEngState],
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
  try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify({ session: input.session_id, key: start[2], at: localIso() }) + "\n"); } catch {}
}
process.exit(0);
