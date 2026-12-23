#!/usr/bin/env node
// Status line: a context bar plus the active ticket and model, shown under the prompt.
//   [######----------] 38% of 1M · 380k tokens · SMD-5 (implementing) · Sonnet 5.6 · $3.10 this session
// Reads the JSON Claude Code sends on stdin; costs no model tokens. Never fails: prints what it can.
import { readFileSync, existsSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { join } from "node:path";

let d = {};
try { d = JSON.parse(readFileSync(0, "utf8")); } catch {}
const cw = d.context_window ?? {};

// Context in use: the documented percentage if present, else the last request's input side.
let size = cw.context_window_size ?? cw.size ?? null;
let used = null;
const cu = cw.current_usage;
if (cu) used = (cu.input_tokens ?? 0) + (cu.cache_creation_input_tokens ?? 0) + (cu.cache_read_input_tokens ?? 0);
if (used == null && cw.used_percentage != null && size) used = Math.round((cw.used_percentage / 100) * size); // after /compact current_usage is null
if (used == null && d.transcript_path && existsSync(d.transcript_path)) used = lastContextFromTranscript(d.transcript_path);
let pct = cw.used_percentage ?? (used != null && size ? (100 * used) / size : null);
if (!size && used != null) size = used > 200000 ? 1000000 : 200000;

const parts = [];
if (pct != null) {
  const width = 16, filled = Math.max(0, Math.min(width, Math.round((pct / 100) * width)));
  const colour = pct >= 70 ? "\x1b[31m" : pct >= 40 ? "\x1b[33m" : "\x1b[32m";
  parts.push(`${colour}[${"#".repeat(filled)}${"-".repeat(width - filled)}] ${Math.round(pct)}%\x1b[0m of ${fmt(size)}` + (used != null ? ` · ${fmt(used)} tokens` : ""));
} else parts.push("context: n/a");

// Active ticket (artifacts/.active) and its stage.
const root = d.workspace?.project_dir ?? d.workspace?.current_dir ?? d.cwd ?? process.cwd();
try {
  const key = readFileSync(join(root, "artifacts", ".active"), "utf8").trim();
  if (key) {
    let stage = "";
    try { stage = JSON.parse(readFileSync(join(root, "artifacts", key, "state.json"), "utf8")).stage; } catch {}
    parts.push(stage ? `${key} (${stage})` : key);
  }
} catch {}
if (d.model?.display_name) parts.push(d.model.display_name);
if (typeof d.cost?.total_cost_usd === "number") parts.push(`$${d.cost.total_cost_usd.toFixed(2)} this session`);
if (pct != null && pct >= 70) parts.push("consider /clear or /compact");
process.stdout.write(parts.join(" · "));

function fmt(n) { return n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n); }

// Read only the end of the transcript and take the newest assistant usage.
function lastContextFromTranscript(file) {
  try {
    const len = statSync(file).size, take = Math.min(len, 256 * 1024), buf = Buffer.alloc(take);
    const fd = openSync(file, "r"); readSync(fd, buf, 0, take, len - take); closeSync(fd);
    const lines = buf.toString("utf8").split("\n").reverse();
    for (const l of lines) {
      if (!l.includes('"usage"')) continue;
      try {
        const u = JSON.parse(l).message?.usage;
        if (u) return (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
      } catch {}
    }
  } catch {}
  return null;
}
