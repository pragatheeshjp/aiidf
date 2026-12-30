#!/usr/bin/env node
// Token, cost and context report for one Claude Code session (main session plus its subagents).
// Usage (from the AIIDF root):
//   node .claude/scripts/session-metrics.mjs                 latest session of this workspace
//   node .claude/scripts/session-metrics.mjs list            recent sessions of this workspace
//   node .claude/scripts/session-metrics.mjs <id|file.jsonl> [--json]
//   node .claude/scripts/session-metrics.mjs context <id|file.jsonl> [--json]  what filled the main session's context, by source and over time
//   node .claude/scripts/session-metrics.mjs ticket <KEY> [--json]   one ticket across all its sessions
//   node .claude/scripts/session-metrics.mjs summary [--json]        every ticket, agent type and month, from the transcripts
//     plus artifacts/metrics/sessions.jsonl (saved by the SessionEnd hook, so it outlives deleted transcripts)
// Reads only the local transcripts in ~/.claude/projects/; sends nothing anywhere.
// Costs are API list prices: on a subscription plan they show relative cost, not a bill.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// Timestamps in the machine's own time zone, with its offset (2026-12-29T20:20:33+05:30): readable, and Date.parse still reads them.
const localIso = (d = new Date()) => { const o = -d.getTimezoneOffset(), p = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0"); return new Date(d.getTime() + o * 60000).toISOString().slice(0, 19) + (o >= 0 ? "+" : "-") + p(o / 60) + ":" + p(o % 60); };

// $ per million tokens (API list prices, checked 2026-12-23 on platform.claude.com/docs/en/about-claude/pricing). write5m = 1.25x input, write1h = 2x input.
const PRICES = {
  'claude-fable-5-2': { in: 8, out: 40, read: 0.2 },
  'claude-opus-5-6': { in: 4, out: 20, read: 0.2 },
  'claude-opus-5-5': { in: 4, out: 20, read: 0.2 },
  'claude-sonnet-5-6': { in: 2, out: 10, read: 0.1 },
  'claude-sonnet-5-5': { in: 2, out: 10, read: 0.1 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5, read: 0.01 },
};

const asJson = process.argv.includes('--json');
const arg = process.argv.slice(2).find((a) => !a.startsWith('--'));
// Claude Code stores transcripts per launch folder: C:\AIIDF -> ~/.claude/projects/C--AIIDF
const projDir = path.join(os.homedir(), '.claude', 'projects', process.cwd().replace(/[:\\/.]/g, '-'));
const sessions = () => (fs.existsSync(projDir) ? fs.readdirSync(projDir).filter((n) => n.endsWith('.jsonl'))
  .map((n) => ({ n, p: path.join(projDir, n), m: fs.statSync(path.join(projDir, n)).mtimeMs, s: fs.statSync(path.join(projDir, n)).size }))
  .sort((a, b) => b.m - a.m) : []);
if (arg === 'list') {
  for (const s of sessions().slice(0, 15)) console.log(`${localIso(new Date(s.m)).slice(0, 16)}  ${(s.s / 1024).toFixed(0).padStart(6)} KB  ${s.n.replace('.jsonl', '')}`);
  process.exit(0);
}
if (arg === 'summary' || arg === 'ticket') {
  const want = arg === 'ticket' ? process.argv.slice(2).filter((a) => !a.startsWith('--'))[1] : null;
  if (arg === 'ticket' && !want) { console.error('usage: session-metrics.mjs ticket <KEY> [--json]'); process.exit(2); }
  const { execFileSync } = await import('node:child_process');
  const reports = new Map();
  const logFile = path.join(process.cwd(), 'artifacts', 'metrics', 'sessions.jsonl');
  if (fs.existsSync(logFile)) for (const l of fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean)) {
    try { const r = JSON.parse(l); if (r.session) reports.set(r.session, r); } catch {}
  }
  const savedIds = new Set(reports.keys()); let live = 0;
  const transcripts = sessions();
  for (const t of transcripts) { // a live transcript is newer than its saved line
    try { const r = JSON.parse(execFileSync(process.execPath, [process.argv[1], t.p, '--json'], { encoding: 'utf8', maxBuffer: 256e6, stdio: ['ignore', 'pipe', 'ignore'] })); reports.set(r.session, r); live++; } catch {}
  }
  const saved = [...savedIds].filter((id) => !transcripts.some((t) => t.n === id + '.jsonl')).length;
  const add = (a, u) => { for (const k of Object.keys(emptyUsage())) a[k] += u?.[k] || 0; return a; };
  const tickets = {}, months = {}, unknown = new Set(); const total = emptyUsage();
  // Per agent type, plus the main session as one row: runs, calls, context, output, minutes, cost.
  const byAgent = {};
  const addAgent = (name, calls, peak, output, minutes, cost) => {
    const a = (byAgent[name] ||= { runs: 0, calls: 0, peakSum: 0, peakMax: 0, output: 0, minutes: 0, cost: 0 });
    a.runs++; a.calls += calls || 0; a.peakSum += peak || 0; a.peakMax = Math.max(a.peakMax, peak || 0); a.output += output || 0; a.minutes += minutes || 0; a.cost += cost || 0;
  };
  for (const r of [...reports.values()].sort((x, y) => Date.parse(x.start) - Date.parse(y.start))) { // oldest first: tickets list in the order they started
    for (const m of r.unpricedModels || []) unknown.add(m);
    const month = (r.start || '').slice(0, 7) || '(unknown)';
    months[month] = add(months[month] || emptyUsage(), r.total);
    add(total, r.total);
    addAgent('(main session)', r.main?.calls, r.mainContext?.peak, r.main?.output, r.activeMinutes, r.main?.cost);
    for (const a of r.agents || []) addAgent(a.type || '(unknown)', a.calls, a.peakContext, a.output, a.minutes, a.cost);
    for (const [tk, u] of Object.entries(r.perTicket || {})) {
      tickets[tk] ||= { ...emptyUsage(), sessions: 0, first: r.start };
      add(tickets[tk], u); tickets[tk].sessions++;
      if (Date.parse(r.start) < Date.parse(tickets[tk].first)) tickets[tk].first = r.start;
    }
  }
  const n = (x) => Math.round(x).toLocaleString('en-US'), $ = (x) => '$' + x.toFixed(2);
  const note = `Sources: ${live} transcript(s), ${saved} saved-only session(s). Cost = API list prices.`;
  const warn = unknown.size ? `WARNING: no price for ${[...unknown].join(', ')}; priced like the newest model of the same family.` : '';
  if (want) {
    // An epic counts with its stories (from its state file).
    let keys = [want];
    try { keys = keys.concat((JSON.parse(fs.readFileSync(path.join(process.cwd(), "artifacts", want, "state.json"), "utf8")).stories ?? []).map((x) => x.key)); } catch {}
    const t = keys.map((k) => tickets[k]).filter(Boolean).reduce((a, u) => { if (!a) return { ...u }; for (const k of Object.keys(emptyUsage())) a[k] += u[k]; a.sessions = Math.max(a.sessions, u.sessions); return a; }, null);
    // Every session that worked on the ticket (or its stories), oldest first, with its agents: the timeline for epic-metrics.
    const list = [...reports.values()].filter((r) => keys.some((k) => r.perTicket?.[k])).sort((x, y) => Date.parse(x.start) - Date.parse(y.start)).map((r) => ({
      session: r.session, start: r.start, end: r.end, wallMinutes: r.wallMinutes, activeMinutes: r.activeMinutes, peakContext: r.mainContext?.peak ?? null,
      total: r.total, savedByHook: savedIds.has(r.session),
      agents: (r.agents || []).map((a) => ({ type: a.type, description: a.description, ticket: a.ticket, start: a.start ?? null, end: a.end ?? null, minutes: a.minutes, calls: a.calls, input: a.input, cacheWrite: a.write5m + a.write1h, cacheRead: a.cacheRead, output: a.output, cost: a.cost })),
    }));
    if (asJson) { console.log(JSON.stringify({ ticket: want, includes: keys, found: !!t, ...(t || {}), sessions: list, unpricedModels: [...unknown] }, null, 2)); process.exit(0); }
    if (!t) { console.log(`${want}: no usage found in this workspace's sessions. ${note}`); process.exit(0); }
    console.log(`${want}: ${n(t.calls)} API calls, ${n(t.output)} output tokens, ${n(t.cacheRead)} cache-read tokens, ${$(t.cost)} across ${t.sessions} session(s), subagents included${keys.length > 1 ? `, with ${keys.length - 1} stories` : ""}. The current session counts up to now. ${note}`);
    if (warn) console.log(warn);
    process.exit(0);
  }
  const agentsOut = Object.fromEntries(Object.entries(byAgent).map(([k, a]) => [k, { runs: a.runs, calls: a.calls, avgPeakContext: Math.round(a.peakSum / a.runs), maxPeakContext: a.peakMax, output: a.output, minutes: a.minutes, cost: a.cost, avgCost: a.cost / a.runs }]));
  if (asJson) { console.log(JSON.stringify({ tickets, months, agents: agentsOut, total, unpricedModels: [...unknown], sources: { live, saved } }, null, 2)); process.exit(0); }
  const rowS = (name, u, extra = '') => `| ${name} |${extra} ${n(u.calls)} | ${n(u.output)} | ${n(u.cacheRead)} | ${$(u.cost)} |`;
  console.log('# Usage summary\n\n## By ticket\n| Ticket | Sessions | API calls | Output | Cache read | Cost |\n|---|---:|---:|---:|---:|---:|');
  for (const [tk, u] of Object.entries(tickets)) console.log(rowS(tk, u, ` ${u.sessions} |`));
  console.log('\n## By agent (the main session counts one run per session; minutes are active time, pauses over 5 min left out)\n| Agent | Runs | API calls | Avg peak ctx | Max peak ctx | Output | Active min | Avg min/run | Cost | Avg cost/run |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const [k, a] of Object.entries(agentsOut).sort((x, y) => y[1].cost - x[1].cost)) console.log(`| ${k} | ${a.runs} | ${n(a.calls)} | ${n(a.avgPeakContext)} | ${n(a.maxPeakContext)} | ${n(a.output)} | ${a.minutes.toFixed(0)} | ${(a.minutes / a.runs).toFixed(1)} | ${$(a.cost)} | ${$(a.avgCost)} |`);
  console.log('\n## By month\n| Month | API calls | Output | Cache read | Cost |\n|---|---:|---:|---:|---:|');
  for (const [m, u] of Object.entries(months).sort()) console.log(rowS(m, u));
  console.log(rowS('**Total**', total));
  console.log('\n' + note); if (warn) console.log(warn);
  process.exit(0);
}

if (arg === 'context') {
  const want = process.argv.slice(2).filter((a) => !a.startsWith('--'))[1];
  let cf = want && fs.existsSync(want) ? want : want ? path.join(projDir, want.replace(/\.jsonl$/, '') + '.jsonl') : sessions().find((x) => x.s > 20000)?.p;
  if (!cf || !fs.existsSync(cf)) { console.error('usage: session-metrics.mjs context <id|file.jsonl> [--json]'); process.exit(2); }
  const r = contextReport(readLines(cf).filter((e) => !e.isSidechain));
  if (asJson) console.log(JSON.stringify({ session: path.basename(cf, '.jsonl'), ...r }, null, 2));
  else {
    console.log(`# Context of ${path.basename(cf, '.jsonl')}\n`);
    console.log(`- Start: ${r.start.toLocaleString('en-US')} tokens · peak: ${r.peak.toLocaleString('en-US')} · API calls: ${r.calls} · compactions: ${r.resets}`);
    console.log(`- Growth after the start, split by source (estimated from the text added between calls):\n`);
    console.log('| Source | Tokens | Share |\n|---|---:|---:|');
    for (const [k, v] of r.sources) console.log(`| ${k} | ${Math.round(v / 1000)}k | ${Math.round((100 * v) / r.growth)}% |`);
    console.log('\n| Time | Context |\n|---|---:|');
    for (const [t, c] of r.timeline) console.log(`| ${t} | ${Math.round(c / 1000)}k |`);
  }
  process.exit(0);
}

// Splits the main session's context growth between API calls over what was added in between (tool results by
// tool, agent replies, the assistant's own calls and text, reminders), in proportion to the characters added.
function contextReport(L) {
  const SKIP = new Set(['prompt_snapshot', 'environment', 'model', 'date', 'credential_org', 'command_permissions', 'session_context', 'auto_mode', 'remote_session_change']);
  const len = (x) => JSON.stringify(x ?? '').length;
  const idTool = {}, cat = {}, points = [];
  let prev = null, bucket = [], lastId = null, start = null, peak = 0, resets = 0;
  const add = (k, n) => bucket.push([k, n]);
  const tool = (n) => (n.startsWith('mcp__') ? (/atlassian/i.test(n) ? 'Jira (MCP)' : 'MCP') : n);
  for (const e of L) {
    if (e.type === 'system' && e.subtype === 'compact_boundary') resets++;
    if (e.type === 'assistant' && e.message?.usage) {
      const u = e.message.usage;
      const ctx = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
      if (e.message.id !== lastId) {
        if (start === null) start = ctx;
        if (prev !== null) { const d = ctx - prev, tot = bucket.reduce((a, [, n]) => a + n, 0); if (d > 0) for (const [k, n] of tot ? bucket : [['(other)', 1]]) cat[k] = (cat[k] || 0) + (d * n) / (tot || 1); }
        prev = ctx; bucket = []; lastId = e.message.id; peak = Math.max(peak, ctx); points.push([e.timestamp, ctx]);
      }
      for (const b of e.message.content || []) {
        if (b.type === 'tool_use') { idTool[b.id] = tool(b.name); add(`assistant: ${idTool[b.id]} call`, len(b.input)); }
        else if (b.type === 'text') add('assistant: text', b.text.length);
      }
    } else if (e.type === 'user') {
      const c = e.message?.content;
      if (typeof c === 'string') add(/Subagent hand-back|agent-message/.test(c) ? 'agent replies (hand-back)' : 'user and injected text', c.length);
      else for (const b of c || []) {
        if (b.type === 'tool_result') add(`result: ${idTool[b.tool_use_id] || '?'}`, len(b.content));
        else if (b.type === 'text') add(/Base directory for this skill/.test(b.text) ? 'skill bodies' : 'user and injected text', b.text.length);
      }
    } else if (e.type === 'attachment' && !SKIP.has(e.attachment?.type)) {
      add(e.attachment?.type === 'queued_command' ? 'agent replies (task notification)' : `reminders: ${e.attachment?.type}`, len(e.attachment));
    }
  }
  const growth = Object.values(cat).reduce((a, b) => a + b, 0) || 1;
  const sources = Object.entries(cat).filter(([, v]) => v >= growth * 0.01).sort((a, b) => b[1] - a[1]);
  const step = Math.max(1, Math.ceil(points.length / 10));
  const timeline = points.filter((_, i) => i % step === 0 || i === points.length - 1).map(([t, c]) => [Number.isNaN(Date.parse(t)) ? String(t).slice(11, 16) : localIso(new Date(t)).slice(11, 16), c]);
  return { start: start ?? 0, peak, calls: points.length, resets, growth: Math.round(growth), sources: sources.map(([k, v]) => [k, Math.round(v)]), timeline };
}

let file = arg;
if (!file) file = sessions().find((s) => s.s > 20000)?.p; // latest real session (skip tiny ones)
else if (!fs.existsSync(file)) file = path.join(projDir, file.replace(/\.jsonl$/, '') + '.jsonl');
if (!file || !fs.existsSync(file)) { console.error(`No transcript found (looked in ${projDir}). Run from the AIIDF root or pass a .jsonl path.`); process.exit(2); }

function readLines(f) {
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

const unpriced = new Set();

function emptyUsage() { return { calls: 0, input: 0, output: 0, thinking: 0, cacheRead: 0, write5m: 0, write1h: 0, cost: 0 }; }

function addUsage(acc, model, u) {
  let p = PRICES[model];
  if (!p) {
    // Unknown model: price it like the newest model of its family and say so in the report.
    if (model && model !== '<synthetic>') unpriced.add(model);
    const fam = ['fable', 'opus', 'haiku'].find((f) => String(model).includes(f)) || 'sonnet';
    p = PRICES[Object.keys(PRICES).find((k) => k.includes(fam))];
  }
  const cc = u.cache_creation || {};
  let w5 = cc.ephemeral_5m_input_tokens ?? 0;
  let w1 = cc.ephemeral_1h_input_tokens ?? 0;
  const totalWrite = u.cache_creation_input_tokens ?? 0;
  if (w5 + w1 === 0 && totalWrite) w1 = totalWrite; // Claude Code uses the 1h TTL when no split is recorded
  const inp = u.input_tokens ?? 0, out = u.output_tokens ?? 0, read = u.cache_read_input_tokens ?? 0;
  acc.calls++; acc.input += inp; acc.output += out; acc.cacheRead += read; acc.write5m += w5; acc.write1h += w1;
  acc.thinking += u.output_tokens_details?.thinking_tokens ?? 0;
  acc.cost += (inp * p.in + out * p.out + read * p.read + w5 * p.in * 1.25 + w1 * p.in * 2) / 1e6;
  return inp + read + w5 + w1; // context size of this request
}

// Collapse streamed chunks: one API response is spread over several lines that share message.id.
function assistantCalls(lines) {
  const byId = new Map();
  for (const l of lines) {
    if (l.type !== 'assistant' || !l.message?.usage) continue;
    const id = l.message.id || l.requestId || l.uuid;
    byId.set(id, l); // the last chunk carries the final usage
  }
  return [...byId.values()];
}

const main = readLines(file);
const subDir = path.join(path.dirname(file), path.basename(file, '.jsonl'), 'subagents');

// --- ticket attribution from eng-state commands in the main transcript ---
const ticketAt = []; // [timestamp, ticket]
const toolCounts = {};
const spawnTicket = new Map(); // toolUseId -> ticket
let current = '(setup)';
let userPrompts = 0, compactions = 0;
// Compaction kinds: 'full' (context filled up), 'idle' (Claude Code compacted while the developer was away,
// marked by a 'compacted_while_away' notice right after the boundary) and 'manual' (/compact).
const compactionList = [];
const ts = (l) => (l.timestamp ? Date.parse(l.timestamp) : NaN);
for (const l of main) {
  if (l.type === 'system' && l.subtype === 'compact_boundary') {
    compactions++;
    const trig = l.compactMetadata?.trigger;
    compactionList.push({ at: l.timestamp, kind: trig === 'manual' ? 'manual' : 'full', preTokens: l.compactMetadata?.preTokens ?? null });
  }
  if (l.type === 'system' && l.tag === 'compacted_while_away' && compactionList.length) compactionList[compactionList.length - 1].kind = 'idle';
  if (l.type === 'user' && !l.isMeta && typeof l.message?.content === 'string' && !/^<(local-command|command-|bash-)/.test(l.message.content) && !/^## Context Usage/.test(l.message.content)) userPrompts++;
  if (l.type !== 'assistant') continue;
  for (const c of l.message?.content || []) {
    if (c.type !== 'tool_use') continue;
    toolCounts[c.name] = (toolCounts[c.name] || 0) + 1;
    const cmd = c.input?.command || '';
    const m = cmd.match(/eng-state\.mjs\s+(init|switch|quick|story-start)\s+([A-Z][A-Z0-9]+-\d+(?:-\d+)?(?:\.\d+)?)/);
    if (m && m[2] !== current) { current = m[2]; ticketAt.push([ts(l), current]); }
    if (c.name === 'Agent' || c.name === 'Task') spawnTicket.set(c.id, current);
  }
}
// Active minutes: sum of gaps between entries shorter than 5 minutes (pauses and waits left out).
function activeMin(times) { return [...times].sort((a, b) => a - b).reduce((acc, t, i, s) => acc + (i && t - s[i - 1] < 300000 ? t - s[i - 1] : 0), 0) / 60000; }
function ticketFor(t) { let k = '(setup)'; for (const [at, tk] of ticketAt) if (at <= t) k = tk; return k; }

// --- main session ---
const totals = {}; const perTicket = {}; const perModel = {};
const mainU = emptyUsage();
let peakCtx = 0, lastCtx = 0;
for (const l of assistantCalls(main)) {
  const model = l.message.model; if (model === '<synthetic>') continue;
  const tk = ticketFor(ts(l));
  perTicket[tk] ||= emptyUsage(); perModel[model] ||= emptyUsage();
  const ctx = addUsage(mainU, model, l.message.usage);
  addUsage(perTicket[tk], model, l.message.usage); addUsage(perModel[model], model, l.message.usage);
  peakCtx = Math.max(peakCtx, ctx); lastCtx = ctx;
}

// --- subagents ---
const agents = [];
if (fs.existsSync(subDir)) {
  for (const f of fs.readdirSync(subDir).filter((n) => n.endsWith('.jsonl'))) {
    const lines = readLines(path.join(subDir, f));
    const metaFile = path.join(subDir, f.replace(/\.jsonl$/, '.meta.json'));
    const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};
    const u = emptyUsage(); let peak = 0; let model = meta.model;
    for (const l of assistantCalls(lines)) {
      if (l.message.model === '<synthetic>') continue;
      model = l.message.model; peak = Math.max(peak, addUsage(u, model, l.message.usage));
      perModel[model] ||= emptyUsage(); addUsage(perModel[model], model, l.message.usage);
    }
    // Agent times from its own messages: a subagent transcript starts with attachments stamped with the session's start.
    const times = lines.filter((l) => l.type === 'user' || l.type === 'assistant').map(ts).filter((x) => !Number.isNaN(x));
    const sp = spawnTicket.get(meta.toolUseId);
    const tk = (sp && sp !== '(setup)' ? sp : null) || (meta.description?.match(/[A-Z][A-Z0-9]+-\d+(?:-\d+)?(?:\.\d+)?/) || [])[0] || ticketFor(times[0]);
    perTicket[tk] ||= emptyUsage();
    for (const l of assistantCalls(lines)) if (l.message.model !== '<synthetic>') addUsage(perTicket[tk], l.message.model, l.message.usage);
    agents.push({ type: meta.agentType, description: meta.description, ticket: tk, model, peakContext: peak,
      start: times.length ? localIso(new Date(Math.min(...times))) : null, end: times.length ? localIso(new Date(Math.max(...times))) : null, minutes: activeMin(times), wallMinutes: times.length ? (Math.max(...times) - Math.min(...times)) / 60000 : 0, ...u });
  }
}

const times = main.map(ts).filter((x) => !Number.isNaN(x));
const all = emptyUsage();
for (const u of [mainU, ...agents]) for (const k of Object.keys(all)) all[k] += u[k];
const report = {
  session: path.basename(file, '.jsonl'),
  start: localIso(new Date(Math.min(...times))), end: localIso(new Date(Math.max(...times))),
  wallMinutes: (Math.max(...times) - Math.min(...times)) / 60000,
  // active time: sum of gaps between transcript entries shorter than 5 minutes
  activeMinutes: [...times].sort((a, b) => a - b).reduce((acc, t, i, s) => acc + (i && t - s[i - 1] < 300000 ? t - s[i - 1] : 0), 0) / 60000,
  userPrompts, compactions, toolCounts,
  compactionsByKind: compactionList.reduce((a, c) => (a[c.kind]++, a), { full: 0, idle: 0, manual: 0 }),
  compactionList,
  mainContext: { peak: peakCtx, last: lastCtx },
  main: mainU, subagentTotal: agents.reduce((a, s) => { for (const k of Object.keys(a)) a[k] += s[k]; return a; }, emptyUsage()),
  total: all, perModel, perTicket, agents,
  unpricedModels: [...unpriced],
};

if (asJson) { console.log(JSON.stringify(report, null, 2)); process.exit(0); }

const n = (x) => Math.round(x).toLocaleString('en-US');
const $ = (x) => '$' + x.toFixed(2);
const row = (name, u) => `| ${name} | ${n(u.calls)} | ${n(u.input)} | ${n(u.write5m + u.write1h)} | ${n(u.cacheRead)} | ${n(u.output)} | ${$(u.cost)} |`;
const head = '| | API calls | Input | Cache write | Cache read | Output | Cost |\n|---|---:|---:|---:|---:|---:|---:|';
console.log(`# Session ${report.session}\n`);
console.log(`- Time: ${report.start} → ${report.end} (${report.wallMinutes.toFixed(0)} min)`);
console.log(`- Active: about ${report.activeMinutes.toFixed(0)} min (gaps over 5 min left out)`);
console.log(`- User messages: ${userPrompts} · subagents: ${agents.length}`);
console.log(`- Compactions: ${compactions} (context full ${report.compactionsByKind.full}, idle ${report.compactionsByKind.idle}, manual ${report.compactionsByKind.manual})` +
  (compactionList.length ? ' — ' + compactionList.map((c) => `${c.kind} at ${c.preTokens == null ? '?' : n(c.preTokens)} tokens`).join(', ') : ''));
console.log(`- Main context: peak ${n(peakCtx)} tokens, latest ${n(lastCtx)} tokens`);
console.log(`- Cache hit rate (all): ${(100 * all.cacheRead / (all.cacheRead + all.input + all.write5m + all.write1h)).toFixed(1)}%\n`);
console.log('## Totals\n' + head);
console.log(row('Main session', mainU)); console.log(row('Subagents', report.subagentTotal)); console.log(row('**Total**', all));
console.log('\n## By model\n' + head); for (const [m, u] of Object.entries(perModel)) console.log(row(m, u));
console.log('\n## By ticket (main + its subagents)\n' + head); for (const [t, u] of Object.entries(perTicket)) console.log(row(t, u));
const hm = (t) => (t ? localIso(new Date(t)).slice(11, 16) : '');
console.log('\n## Subagents (in start order; local time)\n| Start | End | Agent | Task | Ticket | Model | Calls | Peak ctx | Output | Active min | Cost |\n|---|---|---|---|---|---|---:|---:|---:|---:|---:|');
for (const a of [...agents].sort((x, y) => (Date.parse(x.start) || 0) - (Date.parse(y.start) || 0))) console.log(`| ${hm(a.start)} | ${hm(a.end)} | ${a.type} | ${a.description} | ${a.ticket} | ${a.model?.replace('claude-', '')} | ${a.calls} | ${n(a.peakContext)} | ${n(a.output)} | ${a.minutes.toFixed(1)} | ${$(a.cost)} |`);
console.log('\n## Tool calls (main)\n' + Object.entries(toolCounts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · '));
console.log('\nCost = API list prices; cache writes priced at the 1h rate (2x input) unless the transcript records a 5m split.');
if (unpriced.size) console.log(`WARNING: no price for ${[...unpriced].join(', ')}; priced like the newest model of the same family. Add it to PRICES.`);
