#!/usr/bin/env node
// PreToolUse hook (matcher: Read|Edit|Write|MultiEdit|Grep|Glob).
// Blocks access to secrets and edits to protected files. Exit code 2 = block, stderr is shown to Claude.
import { readFileSync, appendFileSync, realpathSync, existsSync } from "node:fs";
import { join, resolve, dirname, isAbsolute, basename } from "node:path";
import { fileURLToPath } from "node:url";
// Timestamps in the machine's own time zone, with its offset (2026-12-29T20:20:33+05:30): readable, and Date.parse still reads them.
const localIso = (d = new Date()) => { const o = -d.getTimezoneOffset(), p = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0"); return new Date(d.getTime() + o * 60000).toISOString().slice(0, 19) + (o >= 0 ? "+" : "-") + p(o / 60) + ":" + p(o % 60); };

// Fail closed: a crash in this guard blocks the tool call instead of letting it through (exit 1 would allow it).
process.on("uncaughtException", (e) => {
  process.stderr.write(`Blocked: the protect-files guard failed (${e?.message ?? e}). Ask the developer to check .claude/hooks/protect-files.mjs.\n`);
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
    appendFileSync(join(root, "artifacts", key, "blocks.log"), JSON.stringify({ ts: localIso(), hook: "protect-files", rule: what, detail: String(detail).slice(0, 200) }) + "\n");
  } catch {}
}

const input = readInput();
const tool = input.tool_name ?? "";
const ti = input.tool_input ?? {};
const rawPath = ti.file_path ?? ti.notebook_path ?? ti.path ?? "";
// Glob patterns name files too: Grep's glob, Glob's pattern.
const globs = [tool === "Grep" ? ti.glob : null, tool === "Glob" ? ti.pattern : null].filter((g) => g != null);
if (!rawPath && !globs.length) process.exit(0);
if (rawPath !== "" && typeof rawPath !== "string") throw new Error("file path is not a string");

// One path, however it is spelled: resolved against the workspace (no . or ..), without what Windows ignores (a
// stream suffix such as ::$DATA, trailing dots and spaces), plus its real path when the file or its folder exists
// (8.3 short names, junctions). Every rule is matched case-insensitively against each spelling.
const root = resolve(process.env.CLAUDE_PROJECT_DIR || input.cwd || dirname(dirname(dirname(fileURLToPath(import.meta.url)))));
function spellings(raw) {
  if (!raw) return [];
  let a = resolve(isAbsolute(raw) ? raw : join(input.cwd || root, raw));
  const drive = /^[A-Za-z]:/.test(a) ? a.slice(0, 2) : "";
  a = drive + a.slice(drive.length).split(/[\\/]/).map((seg) => seg.replace(/:.*$/, "").replace(/[. ]+$/, (m) => (seg === m ? m : ""))).join("/");
  const out = [a];
  try {
    if (existsSync(a)) out.push(realpathSync.native(a));
    else if (existsSync(dirname(a))) out.push(join(realpathSync.native(dirname(a)), basename(a)));
  } catch {}
  return [...new Set(out.map((x) => x.replace(/\\/g, "/")))];
}
const paths = [...spellings(rawPath), ...globs.map((g) => String(g).replace(/\\/g, "/"))];
const isWrite = tool === "Edit" || tool === "Write" || tool === "MultiEdit";
const any = (re) => paths.some((p) => re.test(p));
// A .env file, or a glob that can match one (.env*, .e*, .*): .env.example/.sample/.template are fine.
// Grep reads content, so any dot-glob that could reach .env counts (.*, .e*); Glob only lists names, so only a pattern
// that spells out .e, .en or .env does.
const envGlob = tool === "Grep" ? /(^|[\/{,])\.(e|en|env)?[*?[{]|(^|[\/{,])\.env(?!\.(example|sample|template)\b)/i : /(^|[\/{,])\.(e|en|env)[*?[{]|(^|[\/{,])\.env(?!\.(example|sample|template)\b)/i;
const isEnvFile = paths.some((p) => (/(^|\/)\.env(\.[^/]+)?$/i.test(p) && !/\.(example|sample|template)$/i.test(p)) || (globs.includes(p) && envGlob.test(p)));
const p = paths[0] ?? "";

// Blocked for read AND write.
const secretRules = [
  [isEnvFile, "environment/secret files (.env*)"],
  [any(/(^|\/)secrets?(\/|$)/i), "a secrets folder"],
  [any(/(^|\/)supabase\/\.temp(\/|$)/i), "supabase/.temp (linked-project data)"],
  [any(/(^|\/)\.(ssh|aws|gnupg)(\/|$)/i), "credential folders (.ssh/.aws/.gnupg)"],
  [any(/\.(pem|key|p12|pfx)$/i), "private key / certificate files"],
];

// Blocked for write only.
const writeRules = [
  [any(/(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/i), "lockfiles (change them via the package manager)"],
  [any(/(^|\/)\.git(\/|$)/i), ".git internals"],
  // The guards, their config and their tests. Open only in a maintainer session: Claude Code started by the developer
  // with AIIDF_MAINTAINER=1 in its environment, which Claude's own commands cannot set for the hooks.
  [any(/(^|\/)\.claude\/(settings(\.local)?\.json|hooks\/|config\/|validation\/)/i) && process.env.AIIDF_MAINTAINER !== "1", "Claude Code settings, hooks, framework config and tests (a maintainer session only: start Claude Code with AIIDF_MAINTAINER=1, change via a reviewed PR)"],
  [any(/(^|\/)artifacts\/(\.active|\.session-ticket\.json|\.pending-quick\.json|[^/]+\/(state\.json|audit\.log|blocks\.log|quick-files\.json))$/i), "ticket state files (change them only with node .claude/hooks/eng-state.mjs)"],
  // A script that runs the developer-only decisions would get round the Bash hook.
  // Only approve-plan, or quick as a command word of its own ('quick' in quotes, or "eng-state.mjs quick"): a reason
  // such as 'quick copy fix in the header' is not quick mode.
  [any(/\.(m?js|cjs|ts|sh|ps1|py|bat|cmd)$/i) && !any(/(^|\/)\.claude\/validation\/test-hooks\.mjs$/i) && /eng-state[\s\S]*((?<![\w-])approve-plan(?![\w-])|['"`]quick['"`]|eng-state(\.mjs)?['"`]?\s+quick\b)/.test(String(ti.content ?? ti.new_string ?? "")), "a script that approves a plan or grants quick mode (the developer runs those)"],
];

// Product knowledge stays out of every context except the knowledge-keeper agent's (used by /eng-ask and /eng-pr).
const knowledgeRule = [paths.some((q) => /(^|\/)product-knowledge(\/|$)/i.test(q) && !/(^|\/)product-knowledge\/README\.md$/i.test(q)) && input.agent_type !== "knowledge-keeper", "the product knowledge base (use /eng-ask <project> <question>; only the knowledge-keeper agent opens it)"];
const rules = [knowledgeRule, ...(isWrite ? [...secretRules, ...writeRules] : secretRules)];
for (const [matched, what] of rules) {
  if (matched) {
    logBlock(`${tool}: ${what}`, rawPath || globs.join(" "));
    process.stderr.write(`Blocked by company policy: ${tool} on ${what}. Path: ${rawPath || globs.join(" ")}. Ask the developer if this is really needed.\n`);
    process.exit(2);
  }
}
process.exit(0);
