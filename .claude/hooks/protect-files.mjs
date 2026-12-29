#!/usr/bin/env node
// PreToolUse hook (matcher: Read|Edit|Write).
// Blocks access to secrets and edits to protected files. Exit code 2 = block, stderr is shown to Claude.
import { readFileSync, appendFileSync } from "node:fs";
import { join, resolve, dirname, relative, isAbsolute, sep } from "node:path";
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
    appendFileSync(join(root, "artifacts", key, "blocks.log"), JSON.stringify({ ts: new Date().toISOString(), hook: "protect-files", rule: what, detail: String(detail).slice(0, 200) }) + "\n");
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
  [/(^|\/)\.claude\/(settings(\.local)?\.json|hooks\/)/.test(p), "Claude Code settings and hooks (change via a reviewed PR)"],
  [/(^|\/)artifacts\/(\.active|\.session-ticket\.json|\.pending-quick\.json|[^/]+\/(state\.json|audit\.log|blocks\.log|quick-files\.json))$/.test(p), "ticket state files (change them only with node .claude/hooks/eng-state.mjs)"],
  // A script that runs the developer-only decisions would get round the Bash hook.
  [/\.(m?js|cjs|ts|sh|ps1|py|bat|cmd)$/.test(p) && !/(^|\/)\.claude\/validation\/test-hooks\.mjs$/.test(p) && /eng-state[\s\S]*(?<![\w-])(approve-plan|quick|story-retry)(?![\w-])/.test(String(input.tool_input?.content ?? input.tool_input?.new_string ?? "")), "a script that approves a plan or grants quick mode (the developer runs those)"],
];

// Product knowledge stays out of every context except the knowledge-keeper agent's (used by /eng-ask and /eng-pr).
const knowledgeRule = [/(^|\/)product-knowledge(\/|$)/.test(p) && !/(^|\/)product-knowledge\/README\.md$/.test(p) && input.agent_type !== "knowledge-keeper", "the product knowledge base (use /eng-ask <project> <question>; only the knowledge-keeper agent opens it)"];
// Report-only agents write their reports under artifacts/ and nowhere else (the reviewer must not change what it judges).
const REPORT_AGENTS = ["planner", "requirement-analyst", "code-reviewer", "bug-analyzer", "release-agent"];
const root = process.env.CLAUDE_PROJECT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const fromArtifacts = relative(resolve(root, "artifacts"), resolve(input.cwd || root, rawPath));
const outsideArtifacts = fromArtifacts === "" || fromArtifacts === ".." || fromArtifacts.startsWith(`..${sep}`) || isAbsolute(fromArtifacts);
const reportRule = [REPORT_AGENTS.includes(input.agent_type) && outsideArtifacts, `files outside artifacts/ by the ${input.agent_type} agent (it only writes its report)`];
const rules = [knowledgeRule, ...(isWrite ? [...secretRules, ...writeRules, reportRule] : secretRules)];
for (const [matched, what] of rules) {
  if (matched) {
    logBlock(`${tool}: ${what}`, rawPath);
    process.stderr.write(`Blocked by company policy: ${tool} on ${what}. Path: ${rawPath}. Ask the developer if this is really needed.\n`);
    process.exit(2);
  }
}
process.exit(0);
