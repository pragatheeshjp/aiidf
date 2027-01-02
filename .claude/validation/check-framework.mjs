#!/usr/bin/env node
// Checks the framework itself: JSON validity, frontmatter, size budgets, wiring and cross-references.
// No dependencies. Exit 0 when there are no errors (warnings are allowed), 1 when there are errors.
//
//   node .claude/validation/check-framework.mjs              run all checks
//   node .claude/validation/check-framework.mjs --inventory  also print a generated inventory (counts come from disk)
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const C = join(ROOT, ".claude");
const errors = [];
const warns = [];
const err = (m) => errors.push(m);
const warn = (m) => warns.push(m);
const rel = (p) => relative(ROOT, p).split(sep).join("/");
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const list = (d) => (existsSync(d) ? readdirSync(d) : []);
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();

function json(p) {
  try {
    return JSON.parse(read(p));
  } catch (e) {
    err(`${rel(p)}: invalid JSON (${e.message})`);
    return null;
  }
}
function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return null;
  const fm = {};
  let lastKey = null;
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (kv) {
      fm[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
      lastKey = kv[1];
    } else if (/^\s+-\s+/.test(line) && lastKey) {
      fm[lastKey] = (fm[lastKey] ? fm[lastKey] + "," : "") + line.replace(/^\s+-\s+/, "").trim();
    }
  }
  return fm;
}
function budget(p, bytes, warnAt, errAt, what) {
  if (bytes > errAt) err(`${rel(p)}: ${what} is ${bytes} bytes (limit ${errAt})`);
  else if (bytes > warnAt) warn(`${rel(p)}: ${what} is ${bytes} bytes (target ${warnAt})`);
}
// Paths mentioned in a doc must exist (skip placeholders and globs).
const LOCAL_FILES = new Set([".claude/settings.local.json", ".claude/.upgrade-manifest.json"]);
function checkRefs(p, text) {
  const seen = new Set();
  for (const m of text.matchAll(/`((?:\.claude|\.github|docs|project-kit|\.\.)\/[A-Za-z0-9_./-]+)`/g)) {
    const ref = m[1].replace(/[.,;:]+$/, "");
    if (seen.has(ref) || /[<>*{}]/.test(ref)) continue;
    seen.add(ref);
    if (ref.startsWith("..")) { err(`${rel(p)}: path ${ref} points outside the repository`); continue; }
    // Local by design (git-ignored, created per machine): a fresh clone and CI do not have it.
    if (LOCAL_FILES.has(ref)) continue;
    if (/^docs\/(adr|[a-z-]+)\/?$/.test(ref) && !existsSync(join(ROOT, ref))) { warn(`${rel(p)}: ${ref} does not exist yet`); continue; }
    // .github/ files belong to each project; the workspace holds them in project-kit/
    const target = ref.startsWith(".github/") ? join(ROOT, "project-kit", ref) : join(ROOT, ref);
    if (!existsSync(target) && !existsSync(target.replace(/\/$/, ""))) err(`${rel(p)}: references missing path ${ref}`);
  }
  for (const m of text.matchAll(/node (\.claude\/[A-Za-z0-9_./-]+\.mjs)/g)) {
    if (!existsSync(join(ROOT, m[1]))) err(`${rel(p)}: references missing script ${m[1]}`);
  }
}

const schema = json(join(C, "schemas", "frontmatter.json")) ?? { command: {}, agent: {}, skill: {} };
const cfg = json(join(C, "config", "framework-config.json"));
const B = cfg?.budgets ?? {};
for (const f of ["risk.json", "gates.json"]) json(join(C, "config", f));
const settings = json(join(C, "settings.json"));
json(join(ROOT, ".mcp.json"));

// ---- commands ----
const commands = list(join(C, "commands")).filter((f) => f.endsWith(".md"));
for (const f of commands) {
  const p = join(C, "commands", f);
  const text = read(p);
  const fm = frontmatter(text);
  if (!fm) { err(`${rel(p)}: missing frontmatter`); continue; }
  for (const k of schema.command.required ?? []) if (!fm[k]) err(`${rel(p)}: frontmatter missing "${k}"`);
  if (schema.command.namePrefix && !f.startsWith(schema.command.namePrefix)) err(`${rel(p)}: command file name must start with "${schema.command.namePrefix}"`);
  if (fm.description && fm.description.length > (schema.command.descriptionMax ?? 1e9)) warn(`${rel(p)}: description is ${fm.description.length} chars`);
  if (fm["disable-model-invocation"] !== "true") warn(`${rel(p)}: stage commands should set disable-model-invocation: true`);
  budget(p, Buffer.byteLength(text), B.commandBytesWarn ?? 6000, B.commandBytesError ?? 10000, "command");
  checkRefs(p, text);
}

// ---- agents ----
const agents = list(join(C, "agents")).filter((f) => f.endsWith(".md"));
const skillNames = list(join(C, "skills")).filter((d) => isDir(join(C, "skills", d)));
for (const f of agents) {
  const p = join(C, "agents", f);
  const text = read(p);
  const fm = frontmatter(text);
  if (!fm) { err(`${rel(p)}: missing frontmatter`); continue; }
  for (const k of schema.agent.required ?? []) if (!fm[k]) err(`${rel(p)}: frontmatter missing "${k}"`);
  if (fm.name && fm.name !== f.replace(/\.md$/, "")) err(`${rel(p)}: name "${fm.name}" does not match file name`);
  if (fm.model && schema.agent.models && !schema.agent.models.includes(fm.model)) err(`${rel(p)}: model "${fm.model}" not in ${schema.agent.models.join("/")}`);
  for (const s of (fm.skills ?? "").split(",").filter(Boolean)) if (!skillNames.includes(s.trim())) err(`${rel(p)}: skill "${s.trim()}" does not exist`);
  budget(p, Buffer.byteLength(text), B.agentBytesWarn ?? 5000, B.agentBytesError ?? 8000, "agent");
  checkRefs(p, text);
}

// ---- skills ----
for (const d of skillNames) {
  const p = join(C, "skills", d, "SKILL.md");
  if (!existsSync(p)) { err(`${rel(join(C, "skills", d))}: missing SKILL.md`); continue; }
  const text = read(p);
  const fm = frontmatter(text);
  if (!fm) { err(`${rel(p)}: missing frontmatter`); continue; }
  for (const k of schema.skill.required ?? []) if (!fm[k]) err(`${rel(p)}: frontmatter missing "${k}"`);
  if (fm.name && fm.name !== d) err(`${rel(p)}: name "${fm.name}" does not match folder name`);
  if (fm.description && fm.description.length > (schema.skill.descriptionMax ?? 1e9)) warn(`${rel(p)}: description is ${fm.description.length} chars`);
  budget(p, Buffer.byteLength(text), B.skillBytesWarn ?? 4000, B.skillBytesError ?? 7000, "skill");
  checkRefs(p, text);
}

// ---- skill descriptions are loaded on every turn: keep their total small ----
let skillDescriptionCharsTotal = 0;
for (const d of skillNames) {
  const fm = existsSync(join(C, "skills", d, "SKILL.md")) ? frontmatter(read(join(C, "skills", d, "SKILL.md"))) : null;
  if (fm?.description) skillDescriptionCharsTotal += fm.description.length + (fm.name?.length ?? 0);
}
if (skillDescriptionCharsTotal > (B.skillDescriptionCharsError ?? 9000)) err(`skills: descriptions total ${skillDescriptionCharsTotal} chars (limit ${B.skillDescriptionCharsError ?? 9000}); they load on every turn`);
else if (skillDescriptionCharsTotal > (B.skillDescriptionCharsWarn ?? 6000)) warn(`skills: descriptions total ${skillDescriptionCharsTotal} chars (target ${B.skillDescriptionCharsWarn ?? 6000}); they load on every turn`);

// ---- always-on context budget (CLAUDE.md + rules without paths:) ----
let alwaysOn = 0;
let scopedRules = 0;
const claudeMd = join(ROOT, "CLAUDE.md");
if (existsSync(claudeMd)) alwaysOn += statSync(claudeMd).size;
for (const f of list(join(C, "rules")).filter((x) => x.endsWith(".md"))) {
  const p = join(C, "rules", f);
  const text = read(p);
  const scoped = /^---\n(?:[^\n]*\n)*?paths:/.test(text.split("\n---\n")[0] + "\n");
  if (scoped) scopedRules++;
  else alwaysOn += Buffer.byteLength(text);
  checkRefs(p, text);
}
if (existsSync(claudeMd)) checkRefs(claudeMd, read(claudeMd));
budget(claudeMd, alwaysOn, B.alwaysOnBytesWarn ?? 12000, B.alwaysOnBytesError ?? 16000, "always-on context (CLAUDE.md + unscoped rules)");

// ---- settings: hook scripts exist ----
if (settings?.hooks) {
  for (const m of JSON.stringify(settings.hooks).matchAll(/\.claude\/hooks\/([A-Za-z0-9_.-]+\.mjs)/g)) {
    if (!existsSync(join(C, "hooks", m[1]))) err(`settings.json: hook script .claude/hooks/${m[1]} is missing`);
  }
}
for (const f of list(join(C, "hooks")).filter((x) => x.endsWith(".mjs"))) {
  if (!/^#!\/usr\/bin\/env node/.test(read(join(C, "hooks", f)))) warn(`.claude/hooks/${f}: missing node shebang`);
}

// ---- settings: every guard is still wired (removing or narrowing one must fail CI) ----
// Each guard must sit under its event with a matcher that still covers the listed tools (a wider matcher is fine),
// and run node on its script. Every hook runs with "shell": "bash". A short list of core deny rules must stay.
if (settings?.hooks) {
  const GUARDS = [
    ["PreToolUse", "protect-files.mjs", ["Read", "Edit", "Write", "MultiEdit", "Grep", "Glob"]],
    ["PreToolUse", "block-destructive.mjs", ["Bash", "PowerShell"]],
    ["PreToolUse", "stage-guard.mjs", ["Edit", "Write", "MultiEdit", "NotebookEdit", "Bash", "PowerShell"]],
    ["PreToolUse", "jira-guard.mjs", ["mcp__atlassian__editJiraIssue", "mcp__atlassian-mcp-v2__createJiraIssue", "mcp__claude_ai_Atlassian__createJiraIssue"]],
    ["UserPromptSubmit", "approve-prompt.mjs", []],
  ];
  const covers = (matcher, tool) => { try { return new RegExp(`^(?:${matcher})$`).test(tool); } catch { return false; } };
  for (const [event, script, tools] of GUARDS) {
    const groups = (settings.hooks[event] ?? []).filter((g) => (g.hooks ?? []).some((h) => new RegExp(`node\\s+"?\\$CLAUDE_PROJECT_DIR/\\.claude/hooks/${script.replace(".", "\\.")}"?`).test(h.command ?? "")));
    if (!groups.length) { err(`settings.json: guard ${script} is not wired under ${event}`); continue; }
    for (const t of tools) if (!groups.some((g) => covers(g.matcher ?? "", t))) err(`settings.json: ${script} no longer runs for ${t} (matcher ${groups.map((g) => JSON.stringify(g.matcher ?? "")).join(", ")})`);
  }
  for (const [event, arr] of Object.entries(settings.hooks)) for (const g of arr) for (const h of g.hooks ?? []) {
    if (h.type === "command" && h.shell !== "bash") err(`settings.json: a ${event} hook (${(h.command ?? "").slice(0, 60)}) is missing "shell": "bash"`);
  }
  const deny = settings.permissions?.deny ?? [];
  for (const r of ["Bash(rm -rf *)", "Bash(git push --force*)", "Bash(git reset --hard*)", "Bash(gh pr merge *)", "Bash(supabase db push *)", "Read(.env)", "mcp__atlassian__createJiraIssue", "PowerShell"]) {
    if (!deny.includes(r)) err(`settings.json: core deny rule ${r} is missing`);
  }
}

// ---- docs: file references resolve, the managed example keeps every deny rule, test counts agree ----
// docs/knowledge.md and docs/adr/ name each product repo's own docs; a reference marked "(being rewritten)" may be
// missing while its page is rewritten.
const docFiles = [...list(join(ROOT, "docs")).filter((x) => x.endsWith(".md")).map((x) => join(ROOT, "docs", x)), join(ROOT, "README.md")].filter((f) => existsSync(f));
for (const f of docFiles) {
  const text = read(f);
  for (const m of text.matchAll(/`((?:\.claude|\.github|docs|project-kit)\/[A-Za-z0-9_./-]+)`([^\n`]{0,60})/g)) {
    const ref = m[1].replace(/[.,;:]+$/, "");
    if (/[<>*{}]/.test(ref) || /^docs\/(knowledge\.md|adr(\/|$))/.test(ref) || /being rewritten/.test(m[2]) || LOCAL_FILES.has(ref)) continue;
    const found = [join(ROOT, ref), join(ROOT, "project-kit", ref)].some((c) => existsSync(c) || existsSync(c.replace(/\/$/, "")));
    if (!found) err(`${rel(f)}: references missing path ${ref}`);
  }
}
const managed = json(join(ROOT, "docs", "examples", "managed-settings.json"));
if (managed && settings) {
  const md = managed.permissions?.deny ?? [];
  for (const r of settings.permissions?.deny ?? []) if (!md.includes(r)) err(`docs/examples/managed-settings.json: deny rule ${r} from settings.json is missing`);
}
const testCounts = new Map();
for (const f of [...docFiles, join(C, "validation", "README.md")].filter((x) => existsSync(x))) {
  for (const m of read(f).matchAll(/\b(\d{2,4}) (?:payload tests|payloads|allowed and blocked cases)\b/g)) testCounts.set(m[1], [...(testCounts.get(m[1]) ?? []), rel(f)]);
}
if (testCounts.size > 1) err(`docs disagree on the number of hook tests: ${[...testCounts].map(([n, fs]) => `${n} in ${[...new Set(fs)].join(", ")}`).join("; ")}`);

// ---- release: framework-config.json's version, the top CHANGELOG entry and the major tag the kit pins agree ----
const version = cfg?.version ?? "";
const majorTag = `v${version.split(".")[0]}`;
if (!/^\d+\.\d+\.\d+$/.test(version)) err(`framework-config.json: version "${version}" is not X.Y.Z`);
const changelog = join(ROOT, "CHANGELOG.md");
const topEntry = existsSync(changelog) ? (read(changelog).match(/^## \[(\d+\.\d+\.\d+)\]/m) || [])[1] : undefined;
if (!topEntry) err("CHANGELOG.md is missing or has no \"## [X.Y.Z]\" entry");
else if (topEntry !== version) err(`CHANGELOG.md: the top entry is ${topEntry}, but framework-config.json's version is ${version}`);
if (cfg?.release?.majorTag !== majorTag) err(`framework-config.json: release.majorTag is ${cfg?.release?.majorTag}, expected ${majorTag}`);
const kitReview = join(ROOT, "project-kit", ".github", "workflows", "pr-review.yml");
const kitPin = existsSync(kitReview) ? (read(kitReview).match(/\/pr-review\.yml@([\w.-]+)/) || [])[1] : undefined;
if (kitPin !== majorTag) err(`project-kit/.github/workflows/pr-review.yml: pins the shared review at @${kitPin}, expected @${majorTag}`);
const sharedReview = join(ROOT, ".github", "workflows", "pr-review.yml");
const sharedRef = existsSync(sharedReview) ? (read(sharedReview).match(/aiidf_ref:[\s\S]*?default:\s*([\w.-]+)/) || [])[1] : undefined;
if (sharedRef !== majorTag) err(`.github/workflows/pr-review.yml: aiidf_ref defaults to ${sharedRef}, expected ${majorTag} (the agents must come from the pinned release)`);

// ---- project kit and gate config ----
for (const f of ["CLAUDE.md", ".gitignore", ".github/workflows/ci.yml", ".github/workflows/codeql.yml", ".github/pull_request_template.md", ".github/CODEOWNERS", ".github/dependabot.yml"]) {
  if (!existsSync(join(ROOT, "project-kit", f))) err(`project-kit/${f} is missing`);
}
if (cfg && !(Array.isArray(cfg.gate?.exempt) && cfg.directories?.repos && cfg.quick?.maxFiles && Array.isArray(cfg.projectGitAllow))) err("framework-config.json: gate.exempt, directories.repos, quick.maxFiles or projectGitAllow is missing");
for (const f of ["eng-state.mjs", "eng-project.mjs", "stage-guard.mjs"]) {
  if (!existsSync(join(C, "hooks", f))) err(`.claude/hooks/${f} is missing`);
}

// ---- inventory (always computed; printed on request) ----
const count = (d, pred = () => true) => list(join(C, d)).filter(pred).length;
const inventory = {
  commands: commands.length,
  agents: agents.length,
  skills: skillNames.length,
  rulesAlwaysOn: count("rules", (f) => f.endsWith(".md")) - scopedRules,
  rulesPathScoped: scopedRules,
  templates: count("templates", (f) => f.endsWith(".md") && f !== "README.md"),
  hooks: count("hooks", (f) => f.endsWith(".mjs")),
  alwaysOnBytes: alwaysOn,
  skillDescriptionChars: skillDescriptionCharsTotal,
};

for (const w of warns) console.log(`warn   ${w}`);
for (const e of errors) console.log(`ERROR  ${e}`);
if (process.argv.includes("--inventory")) {
  console.log("\nInventory (generated from disk):");
  for (const [k, v] of Object.entries(inventory)) console.log(`  ${k.padEnd(14)} ${v}`);
}
console.log(`\n${errors.length} error(s), ${warns.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
