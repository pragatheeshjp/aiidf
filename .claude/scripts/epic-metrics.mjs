#!/usr/bin/env node
// Per-story metrics for an epic, built from the files (no tokens, no guessing). Run from the AIIDF root:
//   node .claude/scripts/epic-metrics.mjs <EPIC> [--write] [--json]
// Sources: artifacts/<EPIC>/state.json (stories, rounds, manual checks), audit.log (start and pass times per
// story), artifacts/<EPIC>/<STORY>/review.md (finding counts from its Summary line), blocks.log (guardrail blocks
// per story) and git (commits per story). --write saves the table to artifacts/<EPIC>/epic-metrics.md.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2);
const epic = args.find((a) => !a.startsWith("--"));
const dir = join(ROOT, "artifacts", epic ?? "");
if (!epic || !/^([A-Z][A-Z0-9]{1,9}-\d{1,6}|MANUAL-\d{8}-\d{3})$/.test(epic) || !existsSync(join(dir, "state.json"))) {
  process.stderr.write("usage: epic-metrics.mjs <EPIC> [--write] [--json]   (needs artifacts/<EPIC>/state.json)\n");
  process.exit(2);
}
const state = JSON.parse(readFileSync(join(dir, "state.json"), "utf8"));
if (state.mode !== "epic") {
  process.stderr.write(`${epic} is not an epic\n`);
  process.exit(2);
}
const jsonl = (f) => (existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : []);
const audit = jsonl(join(dir, "audit.log"));
const blocks = jsonl(join(dir, "blocks.log"));
const repo = join(ROOT, "repos", state.project ?? "");
const commits = (a, b) => {
  if (!a || !b || !existsSync(join(repo, ".git"))) return null;
  const r = spawnSync("git", ["-C", repo, "rev-list", "--count", `${a}..${b}`], { encoding: "utf8" });
  return r.status === 0 ? Number(r.stdout.trim()) : null;
};
const hhmm = (ts) => (ts ? new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "");
const findings = (story) => {
  const f = join(dir, story, "review.md");
  if (!existsSync(f)) return null;
  const t = readFileSync(f, "utf8");
  const n = (sev) => Number((t.match(new RegExp(`${sev}\\s*[:=]?\\s*(\\d+)`, "i")) ?? [])[1] ?? 0);
  return { blocker: n("BLOCKER"), major: n("MAJOR"), minor: n("MINOR"), nit: n("NIT") };
};

const rows = (state.stories ?? []).map((t) => {
  const mine = audit.filter((e) => e.story === t.key);
  const start = mine.find((e) => e.cmd === "story-start")?.ts ?? null;
  const end = [...mine].reverse().find((e) => e.cmd === "story-pass")?.ts ?? null;
  const checks = (state.manualChecks ?? []).filter((c) => c.story === t.key);
  const inWindow = (e) => start && Date.parse(e.ts) >= Date.parse(start) && (!end || Date.parse(e.ts) <= Date.parse(end));
  return {
    key: t.key, title: t.title, risk: t.risk, status: t.status, start, end,
    minutes: start && end ? Math.round((Date.parse(end) - Date.parse(start)) / 60000) : null,
    rounds: t.rounds, findings: findings(t.key), commits: commits(t.startSha, t.endSha),
    manualChecks: checks.map((c) => ({ id: c.id, kind: c.kind, status: c.status })),
    blocks: blocks.filter(inWindow).length,
  };
});
const sum = (k) => rows.reduce((a, r) => a + (r[k] ?? 0), 0);
const fsum = (k) => rows.reduce((a, r) => a + (r.findings?.[k] ?? 0), 0);
const checks = state.manualChecks ?? [];
const totals = {
  stories: rows.length, passed: rows.filter((r) => r.status === "passed").length, minutes: sum("minutes"), rounds: sum("rounds"),
  commits: sum("commits"), blocks: blocks.length,
  findings: { blocker: fsum("blocker"), major: fsum("major"), minor: fsum("minor"), nit: fsum("nit") },
  manualChecks: { total: checks.length, pending: checks.filter((c) => c.status === "pending").length, passed: checks.filter((c) => c.status === "passed").length, failed: checks.filter((c) => c.status === "failed").length },
};

if (args.includes("--json")) {
  console.log(JSON.stringify({ epic, project: state.project, rows, totals }, null, 2));
  process.exit(0);
}
const f = (x) => (x ? `${x.blocker}/${x.major}/${x.minor}${x.nit ? ` (+${x.nit} nit)` : ""}` : "no review");
const lines = [
  `# ${epic} epic metrics`,
  "",
  `Built by \`epic-metrics.mjs\` from state.json, audit.log, the story reviews, blocks.log and git. Times are local and include waiting for the developer.`,
  "",
  "| # | Story | Risk | Status | Start | End | Min | Review rounds | Findings (B/M/m) | Manual checks | Blocks | Commits |",
  "|---|---|---|---|---|---|---:|---:|---|---|---:|---:|",
  ...rows.map((r, i) => `| ${i + 1} | ${r.key}${r.title ? ` ${r.title}` : ""} | ${r.risk} | ${r.status} | ${hhmm(r.start)} | ${hhmm(r.end)} | ${r.minutes ?? ""} | ${r.rounds} | ${f(r.findings)} | ${r.manualChecks.map((c) => `${c.id} (${c.kind}, ${c.status})`).join(", ") || "none"} | ${r.blocks} | ${r.commits ?? ""} |`),
  "",
  `Totals: ${totals.passed}/${totals.stories} stories passed · ${totals.minutes} story minutes · ${totals.rounds} review rounds · findings ${totals.findings.blocker} BLOCKER, ${totals.findings.major} MAJOR, ${totals.findings.minor} MINOR · manual checks ${totals.manualChecks.total} (${totals.manualChecks.pending} pending, ${totals.manualChecks.passed} passed, ${totals.manualChecks.failed} failed) · ${totals.blocks} guardrail blocks in the epic · ${totals.commits} story commits.`,
  `Token usage: \`node .claude/scripts/session-metrics.mjs ticket ${epic}\`.`,
];
const out = lines.join("\n") + "\n";
if (args.includes("--write")) {
  writeFileSync(join(dir, "epic-metrics.md"), out);
  console.log(`written: artifacts/${epic}/epic-metrics.md (${rows.length} stories)`);
} else process.stdout.write(out);
