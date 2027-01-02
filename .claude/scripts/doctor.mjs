#!/usr/bin/env node
// Environment check for one developer machine. Run from the AIIDF root:
//   node .claude/scripts/doctor.mjs
// Prints OK / WARN / FAIL with a fix for each item. Reads no secrets: for tokens it only checks that the
// variable is set. Exit code 1 when anything FAILs.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const results = [];
const add = (status, item, detail, fix = "") => results.push({ status, item, detail, fix });

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: opts.timeout ?? 15000, shell: process.platform === "win32", input: opts.input, cwd: opts.cwd ?? ROOT });
  return { ok: r.status === 0, code: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() };
}
const version = (text) => (text.match(/(\d+)\.(\d+)\.(\d+)/) || [])[0];

// ---- tools ----
const major = Number(process.versions.node.split(".")[0]);
major >= 22 ? add("OK", "Node.js", process.versions.node) : add("FAIL", "Node.js", process.versions.node, "Install Node 22 or later (a project's .nvmrc names its exact major).");

const git = run("git", ["--version"]);
git.ok ? add("OK", "Git", version(git.out)) : add("FAIL", "Git", "not found", "Install Git.");

if (process.platform === "win32") {
  const bash = run("bash", ["--version"]);
  bash.ok ? add("OK", "Git Bash (runs the hooks)", version(bash.out)) : add("FAIL", "Git Bash (runs the hooks)", "bash not on PATH", "Install Git for Windows and make sure bash is on PATH; the framework hooks run through it.");
}

const pnpm = run("pnpm", ["--version"]);
pnpm.ok ? add("OK", "pnpm", pnpm.out.split("\n").pop()) : add("WARN", "pnpm", "not found", "Needed for pnpm projects: run `corepack enable` (ships with Node), then `pnpm --version`. npm projects use npm.");

const gh = run("gh", ["--version"]);
if (!gh.ok) add("WARN", "GitHub CLI", "not found", "Install gh; /eng-pr uses it to open pull requests.");
else {
  const auth = run("gh", ["auth", "status"]);
  auth.ok ? add("OK", "GitHub CLI", `${version(gh.out)}, signed in`) : add("WARN", "GitHub CLI", `${version(gh.out)}, not signed in`, "Run `gh auth login`.");
}

const docker = run("docker", ["info", "--format", "{{.ServerVersion}}"], { timeout: 20000 });
docker.ok ? add("OK", "Docker", `engine ${docker.out}`) : add("WARN", "Docker", "not running or not installed", "Start Docker Desktop (needed for docker compose and supabase start).");

const supa = run("supabase", ["--version"]);
supa.ok ? add("OK", "Supabase CLI", supa.out) : add("WARN", "Supabase CLI", "not found", "Install the Supabase CLI for the local database (supabase start).");

const leaks = run("gitleaks", ["version"]);
leaks.ok ? add("OK", "gitleaks (optional)", leaks.out) : add("WARN", "gitleaks (optional)", "not found", "Optional: install gitleaks to scan for secrets locally (gitleaks git --staged); CI scans every PR.");

// ---- framework ----
const hook = (name, command) => run("node", [join(ROOT, ".claude", "hooks", name)], { input: JSON.stringify({ tool_input: { command } }) });
const blocked = hook("block-destructive.mjs", "rm -rf /tmp/doctor-test");
const allowed = hook("block-destructive.mjs", "git status");
blocked.code === 2 && allowed.code === 0
  ? add("OK", "Safety hooks", "destructive command blocked, normal command allowed")
  : add("FAIL", "Safety hooks", `unexpected exit codes (${blocked.code}/${allowed.code})`, "Check .claude/hooks and that Node can run them; run the validator.");

const validator = run("node", [join(ROOT, ".claude", "validation", "check-framework.mjs")]);
validator.ok ? add("OK", "Framework validator", validator.out.split("\n").pop()) : add("FAIL", "Framework validator", validator.out.split("\n").pop(), "Run node .claude/validation/check-framework.mjs and fix the errors.");

// Framework version, and how far behind origin/main this workspace is as of the last fetch (no network call here).
let fwVersion = "?";
try { fwVersion = JSON.parse(readFileSync(join(ROOT, ".claude", "config", "framework-config.json"), "utf8")).version; } catch {}
const top = run("git", ["rev-parse", "--show-toplevel"]);
if (!top.ok || resolve(top.out).toLowerCase() !== ROOT.toLowerCase()) add("INFO", "AIIDF version", `${fwVersion}, not a git clone`, "A maintainer's test copy: refresh it with node .claude/scripts/upgrade.mjs --from <clone>. Team workspaces are clones.");
else {
  const behind = run("git", ["rev-list", "--count", "HEAD..origin/main"]);
  const fetchHead = join(ROOT, ".git", "FETCH_HEAD");
  const age = existsSync(fetchHead) ? Math.floor((Date.now() - statSync(fetchHead).mtimeMs) / 86400000) : null;
  const asOf = age === null ? "never fetched" : age === 0 ? "fetched today" : `last fetch ${age} day(s) ago`;
  if (!behind.ok) add("WARN", "AIIDF version", `${fwVersion}, origin/main not found`, "Run: git fetch origin");
  else if (Number(behind.out) > 0) add("WARN", "AIIDF version", `${fwVersion}, ${behind.out} commit(s) behind origin/main (${asOf})`, "See what changes: node .claude/scripts/upgrade.mjs --check. Update: run node .claude/scripts/upgrade.mjs yourself (a terminal, or ! in Claude Code), then restart Claude Code.");
  else add(age !== null && age > 7 ? "WARN" : "OK", "AIIDF version", `${fwVersion}, up to date with origin/main (${asOf})`, "Check for a newer version: node .claude/scripts/upgrade.mjs --check");
}

const shared = [".mcp.json", ".claude/settings.json", "CLAUDE.md", ".claude/rules", ".claude/hooks"];
const drift = run("git", ["diff", "--name-only", "HEAD", "--", ...shared]);
if (drift.ok && drift.out) add("WARN", "Shared configuration", `changed locally: ${drift.out.split("\n").join(", ")}`, "Personal changes belong in settings.local.json, CLAUDE.local.md or user-scope MCP; restore with git checkout -- <file>, or propose the change in a PR.");
else if (drift.ok) add("OK", "Shared configuration", "same as git");

// ---- MCP ----
try {
  const mcp = JSON.parse(readFileSync(join(ROOT, ".mcp.json"), "utf8"));
  const servers = Object.keys(mcp.mcpServers ?? {});
  add(servers.length ? "OK" : "WARN", "MCP servers in .mcp.json", servers.join(", ") || "none", servers.length ? "" : "Restore .mcp.json from git.");
  const vars = [...JSON.stringify(mcp).matchAll(/\$\{([A-Z0-9_]+)\}/g)].map((m) => m[1]);
  for (const v of new Set(vars)) {
    process.env[v] ? add("OK", `Token variable ${v}`, "set (value not shown)") : add("WARN", `Token variable ${v}`, "not set", `Set ${v} in your shell profile (a read-only token), then restart Claude Code.`);
  }
  add("INFO", "MCP login", "cannot be checked from here", "In Claude Code run /mcp: each server should be connected (Atlassian needs a browser login).");
} catch {
  add("FAIL", "MCP servers in .mcp.json", "missing or invalid JSON", "Restore .mcp.json from git.");
}

// ---- projects ----
const repos = join(ROOT, "repos");
const projects = existsSync(repos) ? readdirSync(repos).filter((n) => statSync(join(repos, n)).isDirectory()) : [];
if (!projects.length) add("INFO", "Projects", "none under repos/", "Clone one: /eng-project <name> <git-url>.");
for (const p of projects) {
  const dir = join(repos, p);
  const notes = [];
  if (!existsSync(join(dir, ".git"))) notes.push("not a git repository");
  if (!existsSync(join(dir, "CLAUDE.md"))) notes.push("no CLAUDE.md");
  const pm = existsSync(join(dir, "pnpm-lock.yaml")) ? "pnpm" : existsSync(join(dir, "package-lock.json")) ? "npm" : "pnpm";
  if (existsSync(join(dir, "package.json")) && !existsSync(join(dir, "node_modules"))) notes.push(`dependencies not installed (${pm} install)`);
  if (existsSync(join(dir, "pnpm-lock.yaml")) && existsSync(join(dir, "package-lock.json"))) notes.push("both pnpm-lock.yaml and package-lock.json: keep one");
  const want = existsSync(join(dir, ".nvmrc")) ? readFileSync(join(dir, ".nvmrc"), "utf8").trim().replace(/^v/, "") : "";
  if (/^\d+/.test(want) && Number(want.split(".")[0]) !== major) notes.push(`wants Node ${want} (.nvmrc), this machine runs ${process.versions.node}: local results may differ from CI`);
  const kit = run("node", [join(ROOT, ".claude", "hooks", "eng-project.mjs"), "diff", p, "--summary"]);
  if (kit.ok && !/^kit: 0 missing, 0 kit-owned/.test(kit.out)) notes.push(`${kit.out} (details: node .claude/hooks/eng-project.mjs diff ${p})`);
  const kb = run("node", [join(ROOT, ".claude", "scripts", "knowledge-check.mjs"), p, "--summary"]);
  if (kb.ok && !/^knowledge: FRESH/.test(kb.out)) notes.push(`${kb.out} (details: /eng-ask ${p} check)`);
  if (existsSync(join(dir, ".husky")) && !run("git", ["-C", dir, "config", "core.hooksPath"]).out.includes(".husky")) notes.push("git hooks not installed (pnpm install runs husky)");
  notes.length ? add("WARN", `Project ${p}`, notes.join("; "), `See each note; register with /eng-project ${p} if needed.`) : add("OK", `Project ${p}`, "ready");
}

// ---- report ----
const width = Math.max(...results.map((r) => r.item.length));
for (const r of results) {
  console.log(`${r.status.padEnd(4)}  ${r.item.padEnd(width)}  ${r.detail}${r.fix && r.status !== "OK" ? `\n      ${" ".repeat(width)}  -> ${r.fix}` : ""}`);
}
const fails = results.filter((r) => r.status === "FAIL").length;
const warns = results.filter((r) => r.status === "WARN").length;
console.log(`\n${fails} fail, ${warns} warn`);
process.exit(fails ? 1 : 0);
