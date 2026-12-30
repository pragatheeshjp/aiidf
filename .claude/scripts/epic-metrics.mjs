#!/usr/bin/env node
// Per-story metrics for an epic, built from the files (no tokens, no guessing). Run from the AIIDF root:
//   node .claude/scripts/epic-metrics.mjs <EPIC> [--write] [--json]
// Sources: artifacts/<EPIC>/state.json (stories, rounds, manual checks), audit.log (start and pass times per
// story), artifacts/<EPIC>/<STORY>/review.md (finding counts from its Summary line), blocks.log (guardrail blocks
// per story) and git (commits per story). --write saves the table to artifacts/<EPIC>/epic-metrics.md.
// The run timeline adds every session of the epic (from session-metrics.mjs ticket <EPIC>, so from the transcripts and
// artifacts/metrics/sessions.jsonl) with its agents, start and end times, tokens and cost. --no-sessions skips it.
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

// ---- run timeline: every session of the epic, with its agents ----
let sm = null;
if (!args.includes("--no-sessions")) {
  const r = spawnSync(process.execPath, [join(ROOT, ".claude", "scripts", "session-metrics.mjs"), "ticket", epic, "--json"],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 256e6, timeout: 600000, stdio: ["ignore", "pipe", "ignore"] });
  try { if (r.status === 0) sm = JSON.parse(r.stdout); } catch {}
}
const byId = new Map();
for (const x of sm?.sessions ?? []) byId.set(x.session, { id: x.session, start: x.start, end: x.end, peak: x.peakContext,
  tokens: { input: x.total.input, cacheWrite: x.total.write5m + x.total.write1h, cacheRead: x.total.cacheRead, output: x.total.output }, cost: x.total.cost,
  savedByHook: x.savedByHook, agents: x.agents ?? [] });
const passes = audit.filter((e) => e.cmd === "story-pass");
const within = (x, e) => x.start && x.end && Date.parse(e.ts) >= Date.parse(x.start) && Date.parse(e.ts) <= Date.parse(x.end) + 1000;
const sorted = [...byId.values()].sort((a, b) => (Date.parse(a.start) || 0) - (Date.parse(b.start) || 0));
// A story pass belongs to the latest session open at the time (a session left open after /clear overlaps the next one).
const owner = new Map(passes.map((e) => [e, [...sorted].reverse().find((x) => within(x, e))]));
const timeline = sorted.map((x) => ({
  ...x, minutes: x.start && x.end ? Math.round((Date.parse(x.end) - Date.parse(x.start)) / 60000) : null,
  storiesPassed: passes.filter((e) => owner.get(e) === x).map((e) => e.story),
}));
const runTotals = timeline.reduce((a, x) => {
  for (const k of ["input", "cacheWrite", "cacheRead", "output"]) a[k] += x.tokens?.[k] ?? 0;
  a.cost += x.cost ?? 0; a.agents += x.agents.length; return a;
}, { sessions: timeline.length, input: 0, cacheWrite: 0, cacheRead: 0, output: 0, cost: 0, agents: 0 });

if (args.includes("--json")) {
  console.log(JSON.stringify({ epic, project: state.project, rows, totals, timeline, runTotals }, null, 2));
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
const kt = (x) => (x == null ? "" : x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : x >= 1000 ? `${Math.round(x / 1000)}k` : String(x));
const mins = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 60000) : "");
if (timeline.length) lines.push(
  "",
  "## Run timeline",
  "",
  "Every session that worked on the epic or its stories, oldest first, each followed by its agents (↳). Tokens and cost are whole sessions, subagents included; times are local; minutes are wall time.",
  "",
  "| Start | End | Min | Session / agent | Stories passed | Peak ctx | Input | Cache write | Cache read | Output | Cost | Saved by SessionEnd hook |",
  "|---|---|---:|---|---|---:|---:|---:|---:|---:|---:|---|",
  ...timeline.flatMap((x) => [
    `| ${hhmm(x.start)} | ${hhmm(x.end)} | ${x.minutes ?? ""} | **session** ${String(x.id).slice(0, 8)} | ${x.storiesPassed.join(", ") || "none"} | ${kt(x.peak)} | ${kt(x.tokens?.input)} | ${kt(x.tokens?.cacheWrite)} | ${kt(x.tokens?.cacheRead)} | ${kt(x.tokens?.output)} | $${(x.cost ?? 0).toFixed(2)} | ${x.savedByHook == null ? "?" : x.savedByHook ? "yes" : "no"} |`,
    ...[...x.agents].sort((a, b) => (Date.parse(a.start) || 0) - (Date.parse(b.start) || 0)).map((a) =>
      `| ${hhmm(a.start)} | ${hhmm(a.end)} | ${mins(a.start, a.end)} | ↳ ${a.type ?? "agent"}: ${String(a.description ?? "").replace(/\|/g, "/")} (${a.ticket ?? ""}) | | | ${kt(a.input)} | ${kt(a.cacheWrite)} | ${kt(a.cacheRead)} | ${kt(a.output)} | $${(a.cost ?? 0).toFixed(2)} | |`),
  ]),
  "",
  `Run totals: ${runTotals.sessions} sessions · ${runTotals.agents} agent runs · tokens in ${kt(runTotals.input)}, cache write ${kt(runTotals.cacheWrite)}, cache read ${kt(runTotals.cacheRead)}, out ${kt(runTotals.output)} · $${runTotals.cost.toFixed(2)} (API list prices).`,
);
const out = lines.join("\n") + "\n";
if (args.includes("--write")) {
  writeFileSync(join(dir, "epic-metrics.md"), out);
  console.log(`written: artifacts/${epic}/epic-metrics.md (${rows.length} stories)`);
} else process.stdout.write(out);
