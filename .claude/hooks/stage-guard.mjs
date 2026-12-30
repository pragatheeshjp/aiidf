#!/usr/bin/env node
// PreToolUse hook (matcher: Edit|Write|MultiEdit|NotebookEdit).
// Blocks edits under repos/<project>/ unless there is an active ticket for THAT project which is either
// plan-approved or in quick mode within its limits. Exempt paths inside a project (gate.exempt, e.g. docs/)
// and everything outside repos/ (docs/, artifacts/, project-kit/) pass through, except an epic story's file written to
// artifacts/<STORY>/ instead of artifacts/<EPIC>/<STORY>/. Exempt entries: "dir/" = a folder at the
// project root, "a/b.md" = that path, a bare file name = that name at the root, except names in gate.exemptAnyFolder
// (CLAUDE.md), which match in every folder. Every block is written to the active ticket's blocks.log.
// Exit code 2 = block (stderr is shown to Claude). Fails closed if state is unreadable or the guard itself crashes.
import { readFileSync, writeFileSync, existsSync, appendFileSync } from "node:fs";
import { join, resolve, relative, isAbsolute, sep } from "node:path";
// Timestamps in the machine's own time zone, with its offset (2026-12-29T20:20:33+05:30): readable, and Date.parse still reads them.
const localIso = (d = new Date()) => { const o = -d.getTimezoneOffset(), p = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0"); return new Date(d.getTime() + o * 60000).toISOString().slice(0, 19) + (o >= 0 ? "+" : "-") + p(o / 60) + ":" + p(o % 60); };

// Fail closed: a crash in this guard blocks the tool call instead of letting it through (exit 1 would allow it).
process.on("uncaughtException", (e) => {
  process.stderr.write(`Blocked: the stage-guard guard failed (${e?.message ?? e}). Ask the developer to check .claude/hooks/stage-guard.mjs.\n`);
  process.exit(2);
});

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}

const ROOT = resolve(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());
let cfg;
try {
  cfg = JSON.parse(readFileSync(join(ROOT, ".claude", "config", "framework-config.json"), "utf8"));
} catch {
  process.exit(0); // not a framework workspace: nothing to guard
}
const ARTIFACTS = join(ROOT, cfg.directories.artifacts);
const REPOS = join(ROOT, cfg.directories.repos);

const raw = input.tool_input?.file_path ?? input.tool_input?.notebook_path ?? "";
if (!raw) process.exit(0);
const target = resolve(isAbsolute(raw) ? raw : join(input.cwd || ROOT, raw));
const lower = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
// Epic story files belong in artifacts/<EPIC>/<STORY>/: a file written to artifacts/<STORY>/ for a story of the active
// epic is blocked (that made a second folder with the story's name). Anything unreadable here lets the write through.
{
  const relArt = relative(lower(ARTIFACTS), lower(target));
  const top = relArt && !relArt.startsWith("..") && !isAbsolute(relArt) && relArt.includes(sep) ? relArt.split(sep)[0].toUpperCase() : "";
  if (top) {
    try {
      const active = readFileSync(join(ARTIFACTS, ".active"), "utf8").trim();
      const st = JSON.parse(readFileSync(join(ARTIFACTS, active, "state.json"), "utf8"));
      if (st.mode === "epic" && top !== active.toUpperCase() && (st.stories ?? []).some((t) => t.key.toUpperCase() === top)) {
        const story = st.stories.find((t) => t.key.toUpperCase() === top).key;
        const file = relArt.split(sep).slice(1).join("/");
        try { appendFileSync(join(ARTIFACTS, active, "blocks.log"), JSON.stringify({ ts: localIso(), hook: "stage-guard", rule: "epic story file outside the epic folder", detail: `artifacts/${story}/${file}`.slice(0, 200) }) + "\n"); } catch {}
        process.stderr.write(`Blocked by the stage gate: ${story} is a story of epic ${active}, so its files go in artifacts/${active}/${story}/, not artifacts/${story}/.\n` +
          `Write artifacts/${active}/${story}/${file} instead.${/jira-draft\.md$/i.test(file) ? ` Jira drafts in an epic: none per story; the wrap-up writes artifacts/${active}/jira-draft.md.` : ""} Do not try another way.\n`);
        process.exit(2);
      }
    } catch {}
  }
}
const relNative = relative(lower(REPOS), lower(target));
if (relNative === "" || relNative.startsWith("..") || isAbsolute(relNative)) process.exit(0); // not under repos/
const parts = relNative.split(sep);
if (parts.length === 1) process.exit(0); // a file directly in repos/ (its README)
const project = parts[0];
const inner = parts.slice(1).join("/");

const fileName = inner.split("/").pop();
if (cfg.gate.exempt.some((e) => (e.endsWith("/") ? inner.startsWith(lower(e)) : inner === lower(e)))) process.exit(0);
if ((cfg.gate.exemptAnyFolder ?? []).some((e) => fileName === lower(e))) process.exit(0);

const deny = (msg, next) => {
  try {
    const active = readFileSync(join(ARTIFACTS, ".active"), "utf8").trim();
    if (/^[A-Z][A-Z0-9]*-\d+(-\d+)?(\.\d+)?$/.test(active) && existsSync(join(ARTIFACTS, active)))
      appendFileSync(join(ARTIFACTS, active, "blocks.log"), JSON.stringify({ ts: localIso(), hook: "stage-guard", rule: msg.slice(0, 120), detail: inner.slice(0, 200) }) + "\n");
  } catch {}
  process.stderr.write(`Blocked by the stage gate: ${msg}\n${next}\n`);
  process.exit(2);
};
const START = `Start the ticket with /eng-start <KEY> ${project} and get the plan approved by the developer, or use /eng-quick for a small fix. Do not try another way.`;

const activeFile = join(ARTIFACTS, ".active");
if (!existsSync(activeFile)) deny(`no active ticket, so ${raw} cannot be edited.`, START);
const key = readFileSync(activeFile, "utf8").trim();
let state;
try {
  state = JSON.parse(readFileSync(join(ARTIFACTS, key, "state.json"), "utf8"));
} catch {
  deny(`[DEGRADED:malformed:hook.stage-guard] state for active ticket "${key}" is missing or unreadable.`, "Ask the developer to check artifacts/" + key + "/state.json.");
}
if (state.status === "closed") deny(`ticket ${key} is closed.`, START);
if (lower(state.project ?? "") !== project) deny(`ticket ${key} belongs to project "${state.project}"; it cannot change repos/${parts[0]}.`, `Work on repos/${state.project}, or start a ticket for the other project. Do not try another way.`);

if (state.mode === "quick") {
  const q = cfg.quick;
  const segments = inner.split("/").map((s) => s.replace(/\.[^.]+$/, ""));
  const badPrefix = q.forbiddenPrefixes.find((p) => inner.startsWith(lower(p)));
  const badSegment = q.forbiddenSegments.find((s) => segments.includes(lower(s)));
  const PROMOTE = `This change is too big or too sensitive for quick mode. Tell the developer; they can run "node .claude/hooks/eng-state.mjs promote" and then /eng-start ${key} ${state.project} for a planned change.`;
  if (badPrefix || badSegment) deny(`quick mode does not allow changes to ${badPrefix ? `"${badPrefix}"` : `"${badSegment}" code`} (${raw}).`, PROMOTE);
  const listFile = join(ARTIFACTS, key, "quick-files.json");
  let files = [];
  try {
    files = JSON.parse(readFileSync(listFile, "utf8"));
  } catch {
    files = [];
  }
  if (!files.includes(inner)) {
    if (files.length >= q.maxFiles) deny(`quick mode is limited to ${q.maxFiles} files and ${key} has already changed ${files.length}.`, PROMOTE);
    files.push(inner);
    writeFileSync(listFile, JSON.stringify(files, null, 2) + "\n");
  }
  process.exit(0);
}

if (!state.planApproved) deny(`the plan for ${key} is not approved (stage: ${state.stage}).`, "Finish /eng-start: present the plan and ask the developer to type \"approve\" in the chat. Do not try another way.");

// Epics: edits only while a story is in progress and its plan is approved, or at wrap-up (every story passed)
// to fix the epic review's findings under the approved epic plan.
if (state.mode === "epic") {
  const stories = state.stories ?? [];
  if (!state.currentStory && stories.length && stories.every((t) => t.status === "passed")) process.exit(0);
  const story = stories.find((t) => t.key === state.currentStory);
  if (!story || !["implementing", "reviewing"].includes(story.status)) deny(`epic ${key} has no story in progress, so ${raw} cannot be changed.`, "Make this change inside the next story (node .claude/hooks/eng-state.mjs story-start <STORY> --sha <commit>), or ask the developer. Do not try another way.");
  if (story.needsApproval) deny(`the plan for ${story.key} changed and is not approved yet.`, "Show the changed story plan and ask the developer to type \"approve\". Do not try another way.");
  process.exit(0);
}

// Bug fixes start from a failing regression test: until it is recorded, only test files may change.
// Same pattern as TEST_FILE_RE in eng-state.mjs.
const TEST_FILE_RE = /(^|\/)(__tests__|tests?|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$/;
if (state.type === "bugfix" && !state.reproConfirmed && !TEST_FILE_RE.test(inner)) {
  deny(`${key} is a bug fix and its reproduction is not recorded yet, so ${raw} cannot be changed.`,
    "First write the regression test, run it and show it failing for the reported reason, then run: node .claude/hooks/eng-state.mjs confirm-repro --test <path>. Do not try another way.");
}
process.exit(0);
