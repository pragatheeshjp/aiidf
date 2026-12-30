#!/usr/bin/env node
// PreToolUse hook (matcher: Read|Edit|Write|MultiEdit|Grep).
// Blocks access to secrets and edits to protected files. Exit code 2 = block, stderr is shown to Claude.
import { readFileSync, appendFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// Timestamps in the machine's own time zone, with its offset (2026-12-29T20:20:33+05:30): readable, and Date.parse still reads them.
const localIso = (d = new Date()) => { const o = -d.getTimezoneOffset(), p = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0"); return new Date(d.getTime() + o * 60000).toISOString().slice(0, 19) + (o >= 0 ? "+" : "-") + p(o / 60) + ":" + p(o % 60); };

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
    appendFileSync(join(root, "artifacts", key, "blocks.log"), JSON.stringify({ ts: localIso(), hook: "protect-files", rule: what, detail: String(detail).slice(0, 200) }) + "\n");
  } catch {}
}

const input = readInput();
const tool = input.tool_name ?? "";
const rawPath = input.tool_input?.file_path ?? input.tool_input?.path ?? "";
if (!rawPath) process.exit(0);

// Normalise Windows paths so one set of patterns works everywhere.
const p = rawPath.replace(/\\/g, "/");
const isWrite = tool === "Edit" || tool === "Write" || tool === "MultiEdit";

const isEnvFile = /(^|\/)\.env(\.[^/]+)?$/.test(p) && !/\.(example|sample|template)$/.test(p);

// Blocked for read AND write.
const secretRules = [
  [isEnvFile, "environment/secret files (.env*)"],
  [/(^|\/)secrets?(\/|$)/.test(p), "a secrets folder"],
  [/(^|\/)supabase\/\.temp(\/|$)/.test(p), "supabase/.temp (linked-project data)"],
  [/(^|\/)\.(ssh|aws|gnupg)(\/|$)/.test(p), "credential folders (.ssh/.aws/.gnupg)"],
  [/\.(pem|key|p12|pfx)$/.test(p), "private key / certificate files"],
];

// Blocked for write only.
const writeRules = [
  [/(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/.test(p), "lockfiles (change them via the package manager)"],
  [/(^|\/)\.git(\/|$)/.test(p), ".git internals"],
  // The guards, their config and their tests. Open only in a maintainer session: Claude Code started by the developer
  // with AIIDF_MAINTAINER=1 in its environment, which Claude's own commands cannot set for the hooks.
  [/(^|\/)\.claude\/(settings(\.local)?\.json|hooks\/|config\/|validation\/)/.test(p) && process.env.AIIDF_MAINTAINER !== "1", "Claude Code settings, hooks, framework config and tests (a maintainer session only: start Claude Code with AIIDF_MAINTAINER=1, change via a reviewed PR)"],
  [/(^|\/)artifacts\/(\.active|\.session-ticket\.json|\.pending-quick\.json|[^/]+\/(state\.json|audit\.log|blocks\.log|quick-files\.json))$/.test(p), "ticket state files (change them only with node .claude/hooks/eng-state.mjs)"],
  // A script that runs the developer-only decisions would get round the Bash hook.
  [/\.(m?js|cjs|ts|sh|ps1|py|bat|cmd)$/.test(p) && !/(^|\/)\.claude\/validation\/test-hooks\.mjs$/.test(p) && /eng-state[\s\S]*(?<![\w-])(approve-plan|quick)(?![\w-])/.test(String(input.tool_input?.content ?? input.tool_input?.new_string ?? "")), "a script that approves a plan or grants quick mode (the developer runs those)"],
];

// Product knowledge stays out of every context except the knowledge-keeper agent's (used by /eng-ask and /eng-pr).
const knowledgeRule = [/(^|\/)product-knowledge(\/|$)/.test(p) && !/(^|\/)product-knowledge\/README\.md$/.test(p) && input.agent_type !== "knowledge-keeper", "the product knowledge base (use /eng-ask <project> <question>; only the knowledge-keeper agent opens it)"];
const rules = [knowledgeRule, ...(isWrite ? [...secretRules, ...writeRules] : secretRules)];
for (const [matched, what] of rules) {
  if (matched) {
    logBlock(`${tool}: ${what}`, rawPath);
    process.stderr.write(`Blocked by company policy: ${tool} on ${what}. Path: ${rawPath}. Ask the developer if this is really needed.\n`);
    process.exit(2);
  }
}
process.exit(0);
