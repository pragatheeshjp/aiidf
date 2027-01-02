#!/usr/bin/env node
// Updates this AIIDF workspace to the latest framework on origin/main. The developer runs it, never Claude
// (block-destructive stops Claude from running it, except with --check):
//   node .claude/scripts/upgrade.mjs            show what changes, update, then check the result
//   node .claude/scripts/upgrade.mjs --check    show what would change; changes nothing
//   node .claude/scripts/upgrade.mjs --yes      also update while a ticket is mid-stage (implementing or reviewing)
// Maintainers refresh a copy that is not a git clone (a test copy) from a clone's committed HEAD:
//   node .claude/scripts/upgrade.mjs --from <AIIDF clone> [--into <copy>] [--check] [--yes]
// A git pull never touches the local files (artifacts/, repos/, settings.local.json: all gitignored). --from keeps
// them too, plus the copy's .mcp.json and product-knowledge/, and removes only files it copied before.
// Exit 0: updated, already current, or --check. Exit 1: stopped (the reason and the fix are printed).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const val = (f) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : undefined; };
const CHECK = has("--check"), YES = has("--yes");
const SELF = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BRANCH = "main";

const say = (s = "") => console.log(s);
function stop(reason, fix) {
  say(`\nSTOPPED  ${reason}`);
  if (fix) say(`  -> ${fix}`);
  process.exit(1);
}
function git(cwd, gargs, opts = {}) {
  const r = spawnSync("git", ["-C", cwd, ...gargs], { encoding: opts.encoding ?? "utf8", input: opts.input === undefined ? undefined : Buffer.from(opts.input, "utf8"), maxBuffer: 256 * 1024 * 1024, timeout: opts.timeout ?? 120000 });
  return { ok: r.status === 0, out: opts.encoding === "buffer" ? r.stdout : (r.stdout ?? "").trim(), err: String(r.stderr ?? "").trim() };
}
// Same folder, whatever the spelling (case, short 8.3 names, links).
const real = (p) => { try { return realpathSync.native(resolve(p)).toLowerCase(); } catch { return resolve(p).toLowerCase(); } };
const isClone = (dir) => { const r = git(dir, ["rev-parse", "--show-toplevel"]); return r.ok && real(r.out) === real(dir); };
const versionOf = (text) => { try { return JSON.parse(text).version ?? "?"; } catch { return "?"; } };
const cmp = (a, b) => { const pa = String(a).split(".").map(Number), pb = String(b).split(".").map(Number); for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); return 0; };

// CHANGELOG sections newer than the current version ("## [1.1.0] - 2027-01-10" headings).
function changelogSince(text, current) {
  const out = [];
  for (const sec of String(text ?? "").split(/\n(?=## \[)/)) {
    const m = sec.match(/^## \[(\d+\.\d+\.\d+)\]/);
    if (m && cmp(m[1], current) > 0) out.push(sec.trim());
  }
  return out;
}

// Changed framework files grouped by kind, so the developer sees what the update touches.
function summarize(files) {
  const groups = [["settings and hooks", /^\.claude\/(settings\.json|hooks\/)/], ["agents", /^\.claude\/agents\//], ["commands", /^\.claude\/commands\//],
    ["skills", /^\.claude\/skills\//], ["rules", /^\.claude\/rules\//], ["other framework files", /^\.claude\//], ["project kit", /^project-kit\//],
    ["CLAUDE.md and .mcp.json", /^(CLAUDE\.md|\.mcp\.json)$/], ["docs", /^(docs\/|README\.md|CHANGELOG\.md)/], ["other", /./]];
  const counts = new Map();
  for (const f of files) { const g = groups.find(([, re]) => re.test(f)); counts.set(g[0], (counts.get(g[0]) ?? 0) + 1); }
  return [...counts].map(([k, n]) => `${n} ${k}`).join(", ");
}

// A ticket in the middle of a stage: an update changes the hooks and agents under it, so it needs --yes.
function midStage(root) {
  try {
    const key = readFileSync(join(root, "artifacts", ".active"), "utf8").trim();
    if (!/^[A-Z][A-Z0-9]*-\d+/.test(key)) return null;
    const s = JSON.parse(readFileSync(join(root, "artifacts", key, "state.json"), "utf8"));
    return ["implementing", "reviewing"].includes(s.stage) && s.status !== "closed" ? `${key} (${s.stage})` : null;
  } catch { return null; }
}
function guardMidStage(root) {
  const busy = midStage(root);
  if (!busy) return;
  if (CHECK && !YES) { say(`WARN     ticket ${busy} is in progress: the update will stop until it is finished or paused, or you add --yes.`); return; }
  if (!YES) stop(`ticket ${busy} is in progress; updating changes the hooks and agents it runs under.`, "Finish or pause it first, or rerun with --yes to update anyway.");
  say(`WARN     ticket ${busy} is in progress; updating anyway (--yes).`);
}

function runNode(root, script, extra = []) {
  const r = spawnSync(process.execPath, [join(root, script), ...extra], { cwd: root, encoding: "utf8", timeout: 300000 });
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() };
}
function checkAfter(root, changed, { doctor }) {
  const v = runNode(root, ".claude/validation/check-framework.mjs");
  say(`\n${v.ok ? "OK  " : "FAIL"}     framework validator: ${v.out.split("\n").pop()}`);
  if (!v.ok) say(v.out);
  if (changed.some((f) => f.startsWith("project-kit/"))) {
    const repos = join(root, "repos");
    const projects = existsSync(repos) ? readdirSync(repos).filter((n) => statSync(join(repos, n)).isDirectory()) : [];
    if (projects.length) say("\nThe project kit changed. Differences per project (copy what you need through a ticket):");
    for (const p of projects) say(`  ${p}: ${runNode(root, ".claude/hooks/eng-project.mjs", ["diff", p, "--summary"]).out}`);
  }
  if (doctor) { say("\nEnvironment check (/eng-doctor):"); say(runNode(root, ".claude/scripts/doctor.mjs").out); }
  say("\nRestart Claude Code (exit, then run claude again) so it loads the new hooks, settings, agents and commands.");
  process.exit(v.ok ? 0 : 1);
}

// ---------------------------------------------------------------- git clone: fast-forward to origin/main
function upgradeClone(root) {
  const branch = git(root, ["symbolic-ref", "--short", "HEAD"]).out;
  if (branch !== BRANCH) stop(`this workspace is on "${branch || "a detached HEAD"}", not ${BRANCH}.`, `Finish that work, then: git switch ${BRANCH}`);

  const dirty = git(root, ["diff", "--name-only", "HEAD"]).out.split("\n").filter(Boolean);
  if (dirty.length) {
    const notes = [];
    if (dirty.includes(".mcp.json")) notes.push(".mcp.json: keep tokens in environment variables (GITHUB_MCP_TOKEN), never in the file; personal servers go in user scope (claude mcp add --scope user). Then: git checkout -- .mcp.json");
    if (dirty.some((f) => f.startsWith("product-knowledge/"))) notes.push("product-knowledge/: commit the knowledge update and merge it through a pull request first");
    notes.push("anything else: propose it in a pull request, or undo it with git checkout -- <file>");
    stop(`tracked files are changed locally:\n           ${dirty.join("\n           ")}`, notes.join("\n  -> "));
  }

  say("Fetching origin ...");
  const fetch = git(root, ["fetch", "--tags", "--prune", "--force", "origin"]);
  if (!fetch.ok) stop(`git fetch failed: ${fetch.err.split("\n").pop()}`, "Check your network and GitHub access (gh auth status), then retry.");

  const [ahead, behind] = git(root, ["rev-list", "--left-right", "--count", `HEAD...origin/${BRANCH}`]).out.split(/\s+/).map(Number);
  const current = versionOf(readFileSync(join(root, ".claude", "config", "framework-config.json"), "utf8"));
  if (ahead > 0) stop(`${ahead} local commit(s) are not on origin/${BRANCH}.`, `Push them on a branch and merge through a pull request, then rerun. (List: git log origin/${BRANCH}..HEAD)`);
  if (!behind) { say(`\nUp to date: AIIDF ${current} (origin/${BRANCH} @ ${git(root, ["rev-parse", "--short", "HEAD"]).out}).`); process.exit(0); }

  const next = versionOf(git(root, ["show", `origin/${BRANCH}:.claude/config/framework-config.json`]).out);
  const changed = git(root, ["diff", "--name-only", "HEAD", `origin/${BRANCH}`]).out.split("\n").filter(Boolean);
  say(`\nAIIDF ${current} -> ${next}: ${behind} new commit(s), ${changed.length} file(s) changed (${summarize(changed)}).`);
  const notes = changelogSince(git(root, ["show", `origin/${BRANCH}:CHANGELOG.md`]).out, current);
  if (notes.length) say(`\n${notes.join("\n\n")}`);
  else say("\nNo CHANGELOG entry since your version: these are fixes within it. Commits:\n" + git(root, ["log", "--format=  %h %s", `HEAD..origin/${BRANCH}`]).out);

  guardMidStage(root);
  if (CHECK) { say("\n--check: nothing changed. Run without --check to update."); process.exit(0); }

  const merge = git(root, ["merge", "--ff-only", `origin/${BRANCH}`]);
  if (!merge.ok) stop(`the update could not be applied: ${merge.err.split("\n").slice(0, 6).join(" | ")}`, "An untracked file with the same name as a new framework file blocks it; move that file away and rerun.");
  say(`\nUpdated to AIIDF ${next} (origin/${BRANCH} @ ${git(root, ["rev-parse", "--short", "HEAD"]).out}).`);
  checkAfter(root, changed, { doctor: true });
}

// ---------------------------------------------------------------- copy (not a clone): refresh from a clone's HEAD
// Never overwritten: local files; copied only when missing: the copy's own MCP config, knowledge and folder READMEs.
const LOCAL = [/^\.claude\/settings\.local\.json$/, /^CLAUDE\.local\.md$/, /^\.claude\/\.upgrade-manifest\.json$/, /^\.env(\..*)?$/];
const IF_MISSING = [/^\.mcp\.json$/, /^product-knowledge\//, /^artifacts\//, /^repos\//];
const MANIFEST = ".claude/.upgrade-manifest.json";

// Every committed file of the clone's HEAD, read in one git process (git cat-file --batch), as Buffers.
function readTree(src) {
  const names = git(src, ["ls-tree", "-r", "-z", "--name-only", "HEAD"], { encoding: "buffer" }).out.toString("utf8").split("\0").filter(Boolean);
  const batch = git(src, ["cat-file", "--batch"], { encoding: "buffer", input: names.map((n) => `HEAD:${n}`).join("\n") + "\n" }).out;
  const files = new Map();
  let pos = 0;
  for (const name of names) {
    const nl = batch.indexOf(10, pos);
    const header = batch.subarray(pos, nl).toString("utf8").split(" ");
    if (header[1] === "missing") stop(`git could not read ${name} from ${src}`);
    const size = Number(header[2]);
    if (header[1] === "blob") files.set(name, batch.subarray(nl + 1, nl + 1 + size));
    pos = nl + 1 + size + 1;
  }
  return files;
}

function upgradeCopy(srcArg, intoArg) {
  const src = resolve(srcArg), dst = resolve(intoArg ?? SELF);
  if (!isClone(src)) stop(`${src} is not an AIIDF git clone.`, "Point --from at the root of a clone.");
  if (real(src) === real(dst)) stop("--from and the copy are the same folder.", "Run it in (or --into) the copy.");
  if (isClone(dst)) stop(`${dst} is a git clone.`, "Update a clone with: node .claude/scripts/upgrade.mjs (no --from)");
  if (!existsSync(join(dst, ".claude", "config", "framework-config.json"))) stop(`${dst} is not an AIIDF workspace.`, "Pass the copy's root with --into.");
  if (!CHECK && process.env.AIIDF_MAINTAINER !== "1") say("NOTE     --from is for maintainers refreshing test copies; team workspaces are clones (run without --from).");

  const files = readTree(src);
  const sha = git(src, ["rev-parse", "--short", "HEAD"]).out;
  const current = versionOf(readFileSync(join(dst, ".claude", "config", "framework-config.json"), "utf8"));
  const next = versionOf(files.get(".claude/config/framework-config.json")?.toString("utf8") ?? "");

  const write = [], keep = [];
  for (const [name, data] of files) {
    if (LOCAL.some((re) => re.test(name))) continue;
    const target = join(dst, name);
    if (IF_MISSING.some((re) => re.test(name)) && existsSync(target)) { keep.push(name); continue; }
    if (existsSync(target) && readFileSync(target).equals(data)) continue;
    write.push(name);
  }
  // Removed upstream: files the last refresh copied (manifest) that the clone no longer has. Without a manifest, files in
  // the framework's own folders that the clone does not have.
  let before = [];
  try { before = JSON.parse(readFileSync(join(dst, MANIFEST), "utf8")).files ?? []; } catch {
    const walk = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)])) : []);
    before = [".claude", ".github", "docs", "project-kit"].flatMap((d) => walk(join(dst, d))).map((p) => relative(dst, p).split(sep).join("/"));
  }
  const remove = before.filter((n) => !files.has(n) && !LOCAL.some((re) => re.test(n)) && !IF_MISSING.some((re) => re.test(n)) && existsSync(join(dst, n)));

  say(`Copy ${dst}\nAIIDF ${current} -> ${next} (from ${src} @ ${sha}): ${write.length} to write, ${remove.length} to remove, ${keep.length} local kept.`);
  if (write.length) say(`  write:  ${summarize(write)}`);
  for (const n of remove) say(`  remove: ${n}`);
  guardMidStage(dst);
  if (CHECK) { say("\n--check: nothing changed."); process.exit(0); }

  for (const n of write) { const t = join(dst, n); mkdirSync(dirname(t), { recursive: true }); writeFileSync(t, files.get(n)); }
  for (const n of remove) rmSync(join(dst, n), { force: true });
  writeFileSync(join(dst, MANIFEST), JSON.stringify({ from: src, sha, version: next, at: new Date().toISOString(), files: [...files.keys()].filter((n) => !LOCAL.some((re) => re.test(n)) && !IF_MISSING.some((re) => re.test(n))) }, null, 1) + "\n");
  say(`\nRefreshed to AIIDF ${next} (${sha}).`);
  checkAfter(dst, [...write, ...remove], { doctor: false });
}

const from = val("--from");
if (has("--from") && !from) stop("--from needs the path of an AIIDF clone.");
if (from) upgradeCopy(from, val("--into"));
else if (has("--into")) stop("--into works only with --from.");
else if (!isClone(SELF)) stop(`${SELF} is not a git clone, so it cannot pull.`, "Team workspaces are clones of the AIIDF repository. A maintainer's test copy: --from <clone>");
else upgradeClone(SELF);
