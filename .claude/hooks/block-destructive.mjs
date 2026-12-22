#!/usr/bin/env node
// PreToolUse hook (matcher: Bash).
// Backstop for the permission deny list: permission patterns can be bypassed (e.g. /bin/rm, bash -c '...'),
// so this scans the whole command text. Exit code 2 = block, stderr is shown to Claude.
import { readFileSync } from "node:fs";

function readInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return {};
  }
}

const command = readInput().tool_input?.command ?? "";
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
  [/\b(printenv|env)\s*($|[|;&])/, "dumping environment variables"],
  [/\b(curl|wget)\b[^|\n]*\|\s*(ba|z)?sh\b/, "piping a download into a shell"],
  [/\bchmod\s+-R\s+777\b/, "chmod -R 777"],
  [/^(?![\s\S]*eng-state\.mjs)[\s\S]*>>?\s*["']?\S*(state\.json|artifacts[\\/]\.active|audit\.log|quick-files\.json)/, "writing ticket state files (use node .claude/hooks/eng-state.mjs)"],
  [/^(?=[\s\S]*(state\.json|artifacts[\\/]\.active|audit\.log|quick-files\.json))(?![\s\S]*eng-state\.mjs)(?=[\s\S]*(\btee\b|\bsed\s+-i|\brm\b|\bmv\b|\bcp\b|Set-Content|Out-File|Add-Content|writeFile))/, "modifying ticket state files (use node .claude/hooks/eng-state.mjs)"],
];

for (const [re, what] of rules) {
  if (re.test(command)) {
    process.stderr.write(`Blocked by company policy: ${what}. Command: ${command}\nIf this is genuinely required, ask the developer to run it themselves.\n`);
    process.exit(2);
  }
}
process.exit(0);
