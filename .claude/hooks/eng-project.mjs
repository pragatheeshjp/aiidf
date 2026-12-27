#!/usr/bin/env node
// Registers a project folder under repos/ with the framework. Run by the developer (an "ask" permission).
//
//   node .claude/hooks/eng-project.mjs add <name> [--no-kit]   copy missing project-kit files into repos/<name>
//                                                              and allow read-only git for that exact repo in
//                                                              .claude/settings.local.json (personal, git-ignored:
//                                                              each developer registers the projects they cloned)
//   node .claude/hooks/eng-project.mjs list                    show the folders under repos/ and whether they are registered
//   node .claude/hooks/eng-project.mjs diff <name> [--summary]  compare repos/<name> with the current project-kit (read-only):
//                                                              missing files, kit-owned files that differ, project-owned
//                                                              files that differ (expected: each project fills them in)
//
// Clone or create the folder first:  git clone <url> repos/<name>   (or  git init -b main repos/<name>)
// Never overwrites an existing file. Exit codes: 0 ok, 2 user error.
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync, copyFileSync } from "node:fs";
import { join, resolve, dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const cfg = JSON.parse(readFileSync(join(ROOT, ".claude", "config", "framework-config.json"), "utf8"));
const REPOS = join(ROOT, cfg.directories.repos);
const KIT = join(ROOT, cfg.directories.kit);
const SHARED = join(ROOT, ".claude", "settings.json");
const LOCAL = join(ROOT, ".claude", "settings.local.json");
const readJson = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {});
const allowOf = (f) => readJson(f).permissions?.allow ?? [];
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const fail = (m) => {
  process.stderr.write(`eng-project: ${m}\n`);
  process.exit(2);
};
const rulesFor = (name) => cfg.projectGitAllow.map((sub) => `Bash(git -C repos/${name} ${sub} *)`);
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();
function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

// Kit files each project is expected to change (filled-in CLAUDE.md files, its own knowledge, owners, Node version,
// ignores). Every other kit file is kit-owned: a difference there usually means the project missed a kit update.
const PROJECT_OWNED = cfg.kit?.projectOwned ?? [];
const norm = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n").replace(/\s+$/, "");
function kitDiff(name) {
  const dir = join(REPOS, name);
  const out = { missing: [], kitOwned: [], projectOwned: [], same: 0 };
  for (const src of walk(KIT)) {
    const rel = relative(KIT, src).split(sep).join("/");
    const dst = join(dir, rel);
    if (!existsSync(dst)) out.missing.push(rel);
    else if (norm(src) === norm(dst)) out.same++;
    else (PROJECT_OWNED.includes(rel) ? out.projectOwned : out.kitOwned).push(rel);
  }
  return out;
}

const [cmd, name, ...rest] = process.argv.slice(2);
if (cmd === "diff") {
  if (!NAME_RE.test(name ?? "") || !isDir(join(REPOS, name ?? ""))) fail(`no project folder repos/${name ?? ""}`);
  const d = kitDiff(name);
  if (rest.includes("--summary")) {
    console.log(`kit: ${d.missing.length} missing, ${d.kitOwned.length} kit-owned differ, ${d.projectOwned.length} project-owned differ, ${d.same} same`);
  } else {
    console.log(`repos/${name} compared with project-kit/ (nothing is changed)`);
    const show = (title, list, hint) => { console.log(`\n${title}: ${list.length}${list.length ? " (" + hint + ")" : ""}`); for (const f of list) console.log(`  ${f}`); };
    show("Missing", d.missing, "the kit added them after this project was registered");
    show("Kit-owned, different", d.kitOwned, "probably a kit update this project does not have yet");
    show("Project-owned, different", d.projectOwned, "expected; compare by hand only if the kit template changed");
    console.log(`\nSame as the kit: ${d.same}`);
    console.log(`Compare one file: git diff --no-index project-kit/<file> repos/${name}/<file>`);
    if (d.missing.length || d.kitOwned.length) console.log(`To update: a small ticket for ${name} (plan, review, PR). Nothing here overwrites a project file.`);
  }
} else if (cmd === "list") {
  const allow = [...allowOf(SHARED), ...allowOf(LOCAL)];
  const dirs = isDir(REPOS) ? readdirSync(REPOS).filter((d) => isDir(join(REPOS, d))) : [];
  if (!dirs.length) console.log("no project folders under repos/ yet");
  for (const d of dirs) {
    const registered = rulesFor(d).every((r) => allow.includes(r));
    console.log(`${d}  ${isDir(join(REPOS, d, ".git")) ? "git" : "no-git"}  ${registered ? "registered" : "NOT registered (run: eng-project.mjs add " + d + ")"}`);
  }
} else if (cmd === "add") {
  if (!NAME_RE.test(name ?? "")) fail(`invalid project name "${name ?? ""}"`);
  const dir = join(REPOS, name);
  if (!isDir(dir)) fail(`repos/${name} does not exist. Clone or create it first: git clone <url> repos/${name}`);
  const created = [];
  const kept = [];
  if (!rest.includes("--no-kit")) {
    for (const src of walk(KIT)) {
      const rel = relative(KIT, src);
      const dst = join(dir, rel);
      if (existsSync(dst)) {
        kept.push(rel);
        continue;
      }
      mkdirSync(dirname(dst), { recursive: true });
      copyFileSync(src, dst);
      created.push(rel);
    }
  }
  // Product knowledge folder for this project (outside the repo; committed to the AIIDF repository).
  const kb = join(ROOT, "product-knowledge", name, "knowledge.md");
  let kbCreated = false;
  if (!existsSync(kb)) {
    mkdirSync(dirname(kb), { recursive: true });
    writeFileSync(kb, readFileSync(join(ROOT, ".claude", "templates", "knowledge-template.md"), "utf8").replaceAll("{{PROJECT}}", name));
    kbCreated = true;
  }
  const settings = readJson(LOCAL);
  settings.permissions ??= {};
  settings.permissions.allow ??= [];
  const added = rulesFor(name).filter((r) => !settings.permissions.allow.includes(r));
  settings.permissions.allow.push(...added);
  if (added.length) writeFileSync(LOCAL, JSON.stringify(settings, null, 2) + "\n");
  console.log(`project ${name} registered`);
  console.log(`  kit files created: ${created.length ? created.map((f) => f.split("\\").join("/")).join(", ") : "none"}`);
  if (kept.length) console.log(`  kit files already present (left untouched): ${kept.length}`);
  console.log(`  read-only git rules added to .claude/settings.local.json (personal): ${added.length}`);
  if (created.length) console.log(`  commit the new kit files in repos/${name} so the team shares them`);
  console.log(`  product knowledge: ${kbCreated ? `created product-knowledge/${name}/knowledge.md; build it with /eng-ask ${name} build` : "already present"}`);
  console.log(`  next: fill the placeholders in repos/${name}/CLAUDE.md, then /eng-start <KEY> ${name}`);
} else {
  fail("usage: eng-project.mjs add <name> [--no-kit] | list | diff <name> [--summary]");
}
