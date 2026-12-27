#!/usr/bin/env node
// Knowledge staleness check (read-only, no tokens). Run from the AIIDF root:
//   node .claude/scripts/knowledge-check.mjs <project> [--summary | --json]
//   node .claude/scripts/knowledge-check.mjs --all [--summary | --json]
//
// Compares product-knowledge/<project>/knowledge.md with the product repo's git history:
//   - uncovered commits: commits on the main branch since the file's "Synced:" time (fallback: "Last built" /
//     "Last updated" date) whose ticket key is not in its Change history, or that carry no key at all
//   - risky areas: uncovered commits that touch knowledge.staleness.riskyPaths (migrations, routes, auth)
//   - dead references: backticked paths in the file that no longer exist in the repo
//   - the same dead-reference check for the repo's own docs/knowledge.md
// Prints only metadata (status, counts, commit subjects, dead paths), never knowledge text: the rule that only
// the knowledge-keeper agent reads product-knowledge/ still holds. Warn only: exit 0 whatever the status.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const cfg = JSON.parse(readFileSync(join(ROOT, ".claude", "config", "framework-config.json"), "utf8"));
const S = {
  checkUpTo: 4,
  maxAgeDays: 90,
  fetchWarnDays: 7,
  riskyPaths: ["supabase/migrations/", "/routes/", "/auth/"],
  ignoreSubjects: "^(chore|build)\\(deps",
  branches: ["origin/main", "main", "origin/master", "master"],
  ...(cfg.knowledge?.staleness ?? {}),
};
const REPOS = join(ROOT, cfg.directories.repos);
const KEY_RE = /\b(MANUAL-\d{8}-\d{3}|[A-Z][A-Z0-9]{1,9}-\d{1,6})(?:\.\d{1,2})?\b/g;
const DAY = 86400000;

const git = (dir, args) => {
  const r = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
};

// The time the knowledge was last brought in line with the code.
function syncedAt(text) {
  const synced = text.match(/^Synced:\s*(\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?Z?)?)/m);
  if (synced) return { at: new Date(synced[1].length === 10 ? synced[1] + "T00:00:00Z" : synced[1]), source: "Synced" };
  const dates = [...text.matchAll(/Last (?:built|updated)[^:\n]*:\s*(\d{4}-\d{2}-\d{2})/g)].map((m) => m[1]).sort();
  return dates.length ? { at: new Date(dates.at(-1) + "T00:00:00Z"), source: "Last built date (no Synced line)" } : null;
}

// Ticket keys recorded in the Change history section (a part key KEY.1 also covers KEY).
function coveredKeys(text) {
  const idx = text.search(/^## Change history/m);
  const section = idx < 0 ? "" : text.slice(idx);
  return new Set([...section.matchAll(KEY_RE)].map((m) => m[1]));
}

// Backticked tokens that look like repo paths. Skipped: branch names, lines that say the path is absent or
// planned ("no", "not", "missing", "would", "new", "future"...), and the repos/<project>/ prefix itself.
const EXT = /\.(md|mdx|ts|tsx|js|jsx|mjs|cjs|json|sql|ya?ml|toml|css|scss|html|sh|env\.example)$/;
const ABSENT = /\b(no|not|none|missing|absent|without|would|new|future|planned|later|yet|removed|deleted|instead of)\b|n't\b/i;
const BRANCH = /^(origin|upstream|feature|bugfix|hotfix|chore|epic|release|fix|feat)\//;
function citedPaths(text, project) {
  const out = new Set();
  for (const line of text.split("\n")) {
    if (ABSENT.test(line)) continue;
    for (const m of line.matchAll(/`([^`\n]+)`/g)) {
      let t = m[1].trim().replace(/[:#]\d+(-\d+)?$/, "").replace(/^\.\//, "").replace(new RegExp(`^repos/${project}/`), "");
      if (!t || BRANCH.test(t) || /\s|[<>{}*$|]|\.\.\.|^https?:|^[@/~.-]|^(node_modules|dist|coverage|\.next|build)\//.test(t)) continue;
      if (t.includes("/") || EXT.test(t)) out.add(t);
    }
  }
  return [...out];
}

function deadRefs(dir, text, project) {
  const tracked = (git(dir, ["ls-files"]) ?? "").split("\n").filter(Boolean);
  if (!tracked.length) return [];
  const exists = (p) => {
    const d = p.endsWith("/") ? p : p + "/";
    return existsSync(join(dir, p)) || tracked.some((f) => f === p || f.startsWith(d) || f.endsWith("/" + p) || f.includes("/" + d));
  };
  return citedPaths(text, project).filter((p) => !exists(p));
}

const risky = (file) => S.riskyPaths.some((r) => (r.startsWith("/") ? ("/" + file).includes(r) : file.startsWith(r)));

function check(project) {
  const dir = join(REPOS, project);
  const kbFile = join(ROOT, "product-knowledge", project, "knowledge.md");
  const repoKbFile = join(dir, "docs", "knowledge.md");
  const r = { project, status: "FRESH", notes: [], since: null, sinceSource: null, branch: null, uncovered: [], risky: [], dead: [], repoDead: [], fetchAgeDays: null };
  if (!existsSync(join(dir, ".git"))) return { ...r, status: "NO-GIT", notes: ["not a git repository"] };
  if (existsSync(repoKbFile)) r.repoDead = deadRefs(dir, readFileSync(repoKbFile, "utf8"), project);
  if (!existsSync(kbFile)) return { ...r, status: "MISSING", notes: [`no product knowledge yet: /eng-ask ${project} build`] };

  const text = readFileSync(kbFile, "utf8");
  const s = syncedAt(text);
  if (!s) return { ...r, status: "MISSING", notes: [`knowledge never built: /eng-ask ${project} build`] };
  r.since = s.at.toISOString().slice(0, 16) + "Z";
  r.sinceSource = s.source;
  r.branch = S.branches.find((b) => git(dir, ["rev-parse", "--verify", "--quiet", b]) !== null) ?? null;
  if (!r.branch) r.notes.push("no main branch found");

  const fetchHead = join(dir, ".git", "FETCH_HEAD");
  if (existsSync(fetchHead)) r.fetchAgeDays = Math.floor((Date.now() - statSync(fetchHead).mtimeMs) / DAY);
  if (r.branch?.startsWith("origin/") && (r.fetchAgeDays === null || r.fetchAgeDays > S.fetchWarnDays))
    r.notes.push(`local clone last fetched ${r.fetchAgeDays === null ? "never" : r.fetchAgeDays + " days ago"}: run git -C repos/${project} fetch for a true result`);

  if (r.branch) {
    const covered = coveredKeys(text);
    const ignore = new RegExp(S.ignoreSubjects);
    const log = git(dir, ["log", r.branch, "--no-merges", `--since=${s.at.toISOString()}`, "--format=%x1e%h%x1f%cI%x1f%s%x1f%b%x1f", "--name-only"]) ?? "";
    for (const rec of log.split("\x1e").filter((x) => x.trim())) {
      const [sha, date, subject, body, files = ""] = rec.split("\x1f");
      if (ignore.test(subject)) continue;
      const keys = [...`${subject}\n${body}`.matchAll(KEY_RE)].map((m) => m[1]);
      if (keys.some((k) => covered.has(k))) continue;
      const changed = files.split("\n").map((f) => f.trim()).filter(Boolean);
      const c = { sha, date: date.slice(0, 10), subject: subject.slice(0, 100), keys, riskyFiles: changed.filter(risky) };
      r.uncovered.push(c);
      if (c.riskyFiles.length) r.risky.push(...c.riskyFiles);
    }
    r.risky = [...new Set(r.risky)];
  }
  r.dead = deadRefs(dir, text, project);

  const oldest = r.uncovered.length ? Math.min(...r.uncovered.map((c) => Date.parse(c.date))) : null;
  const aged = oldest !== null && Date.now() - oldest > S.maxAgeDays * DAY;
  if (r.uncovered.length > S.checkUpTo || r.risky.length || r.dead.length || aged) r.status = "STALE";
  else if (r.uncovered.length || r.repoDead.length) r.status = "CHECK";
  if (aged) r.notes.push(`uncovered commits older than ${S.maxAgeDays} days`);
  return r;
}

function summary(r) {
  if (["NO-GIT", "MISSING"].includes(r.status)) return `knowledge: ${r.status} (${r.notes.join("; ")})`;
  const parts = [];
  if (r.uncovered.length) parts.push(`${r.uncovered.length} commit${r.uncovered.length > 1 ? "s" : ""} not recorded since ${r.since.slice(0, 10)}`);
  if (r.risky.length) parts.push("risky areas touched");
  if (r.dead.length) parts.push(`${r.dead.length} dead reference${r.dead.length > 1 ? "s" : ""}`);
  if (r.repoDead.length) parts.push(`repo docs/knowledge.md: ${r.repoDead.length} dead reference${r.repoDead.length > 1 ? "s" : ""}`);
  return `knowledge: ${r.status}${parts.length ? ` (${parts.join("; ")})` : ""}`;
}

function report(r) {
  const lines = [`# Knowledge check: ${r.project}`, "", `Status: ${r.status}`];
  if (r.since) lines.push(`Knowledge synced: ${r.since} (from ${r.sinceSource}) · compared with ${r.branch ?? "no branch"}`);
  for (const n of r.notes) lines.push(`Note: ${n}`);
  if (r.uncovered.length) {
    lines.push("", `Commits not recorded in the knowledge (${r.uncovered.length}):`);
    for (const c of r.uncovered) lines.push(`  ${c.sha} ${c.date} ${c.subject}${c.keys.length ? "" : " (no ticket key)"}${c.riskyFiles.length ? `  [risky: ${c.riskyFiles.slice(0, 3).join(", ")}${c.riskyFiles.length > 3 ? ", ..." : ""}]` : ""}`);
  }
  if (r.dead.length) lines.push("", `Paths the knowledge cites that no longer exist (${r.dead.length}):`, ...r.dead.map((p) => `  ${p}`));
  if (r.repoDead.length) lines.push("", `Paths repos/${r.project}/docs/knowledge.md cites that no longer exist (${r.repoDead.length}):`, ...r.repoDead.map((p) => `  ${p}`));
  if (r.status === "STALE" || r.status === "CHECK") lines.push("", `Refresh: /eng-ask ${r.project} refresh (updates only what these commits changed) · full rebuild: /eng-ask ${r.project} build`);
  if (r.repoDead.length) lines.push(`Repo docs/knowledge.md is fixed through a ticket (it is reviewed in the PR).`);
  return lines.join("\n");
}

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const name = args.find((a) => !a.startsWith("--"));
let projects;
if (flags.has("--all")) projects = existsSync(REPOS) ? readdirSync(REPOS).filter((d) => statSync(join(REPOS, d)).isDirectory()) : [];
else if (name && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) && existsSync(join(REPOS, name))) projects = [name];
else {
  process.stderr.write("usage: knowledge-check.mjs <project> | --all  [--summary | --json]\n");
  process.exit(2);
}
const results = projects.map(check);
if (flags.has("--json")) console.log(JSON.stringify(results.length === 1 && !flags.has("--all") ? results[0] : results, null, 2));
else if (flags.has("--summary")) for (const r of results) console.log(flags.has("--all") ? `${r.project}: ${summary(r)}` : summary(r));
else console.log(results.map(report).join("\n\n"));
