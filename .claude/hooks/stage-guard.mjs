#!/usr/bin/env node
// PreToolUse hook (matcher: Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell).
// Blocks edits (and shell commands that change files) under repos/<project>/ unless there is an active ticket for THAT project which is either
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

const lower = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
const START_FOR = (project) => `Start the ticket with /eng-start <KEY> ${project} and get the plan approved by the developer, or use /eng-quick for a small fix. Do not try another way.`;
// Same pattern as TEST_FILE_RE in eng-state.mjs.
const TEST_FILE_RE = /(^|\/)(__tests__|tests?|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$/;

function deny(msg, next, detail) {
  try {
    const active = readFileSync(join(ARTIFACTS, ".active"), "utf8").trim();
    if (/^[A-Z][A-Z0-9]*-\d+(-\d+)?(\.\d+)?$/.test(active) && existsSync(join(ARTIFACTS, active)))
      appendFileSync(join(ARTIFACTS, active, "blocks.log"), JSON.stringify({ ts: localIso(), hook: "stage-guard", rule: msg.slice(0, 120), detail: String(detail ?? "").slice(0, 200) }) + "\n");
  } catch {}
  process.stderr.write(`Blocked by the stage gate: ${msg}\n${next}\n`);
  process.exit(2);
}

// The gate for one change in repos/<project>/: inner = the path inside the project, or null for a shell command that
// changes files without naming them (a formatter on "."). Returns when the change is allowed; otherwise blocks.
//   opts.shell        a shell command: quick mode's file count cannot apply (the edit tools keep it)
//   opts.housekeeping a branch, commit or push: needs an approved plan (or quick mode) only, not a story in progress
//                     or a recorded bug reproduction, because it changes no file contents
function gate(project, inner, label, opts = {}) {
  if (inner !== null) {
    const fileName = inner.split("/").pop();
    if (cfg.gate.exempt.some((e) => (e.endsWith("/") ? inner.startsWith(lower(e)) : inner === lower(e)))) return;
    if ((cfg.gate.exemptAnyFolder ?? []).some((e) => fileName === lower(e))) return;
  }
  const START = START_FOR(project);
  const activeFile = join(ARTIFACTS, ".active");
  if (!existsSync(activeFile)) deny(`no active ticket, so ${label} cannot change repos/${project}.`, START, label);
  const key = readFileSync(activeFile, "utf8").trim();
  let state;
  try {
    state = JSON.parse(readFileSync(join(ARTIFACTS, key, "state.json"), "utf8"));
  } catch {
    deny(`[DEGRADED:malformed:hook.stage-guard] state for active ticket "${key}" is missing or unreadable.`, "Ask the developer to check artifacts/" + key + "/state.json.", label);
  }
  if (state.status === "closed") deny(`ticket ${key} is closed.`, START, label);
  if (lower(state.project ?? "") !== project) deny(`ticket ${key} belongs to project "${state.project}"; it cannot change repos/${project}.`, `Work on repos/${state.project}, or start a ticket for the other project. Do not try another way.`, label);

  if (state.mode === "quick") {
    const q = cfg.quick;
    const PROMOTE = `This change is too big or too sensitive for quick mode. Tell the developer; they can run "node .claude/hooks/eng-state.mjs promote" and then /eng-start ${key} ${state.project} for a planned change.`;
    if (inner !== null) {
      const segments = inner.split("/").map((x) => x.replace(/\.[^.]+$/, ""));
      const badPrefix = q.forbiddenPrefixes.find((x) => inner.startsWith(lower(x)));
      const badSegment = q.forbiddenSegments.find((x) => segments.includes(lower(x)));
      if (badPrefix || badSegment) deny(`quick mode does not allow changes to ${badPrefix ? `"${badPrefix}"` : `"${badSegment}" code`} (${label}).`, PROMOTE, label);
    }
    if (opts.shell || inner === null) return;
    const listFile = join(ARTIFACTS, key, "quick-files.json");
    let files = [];
    try { files = JSON.parse(readFileSync(listFile, "utf8")); } catch { files = []; }
    if (!files.includes(inner)) {
      if (files.length >= q.maxFiles) deny(`quick mode is limited to ${q.maxFiles} files and ${key} has already changed ${files.length}.`, PROMOTE, label);
      files.push(inner);
      writeFileSync(listFile, JSON.stringify(files, null, 2) + "\n");
    }
    return;
  }

  if (!state.planApproved) deny(`the plan for ${key} is not approved (stage: ${state.stage}).`, "Finish /eng-start: present the plan and ask the developer to type \"approve\" in the chat. Do not try another way.", label);
  if (opts.housekeeping) return;

  // Epics: edits only while a story is in progress and its plan is approved, or at wrap-up (every story passed)
  // to fix the epic review's findings under the approved epic plan.
  if (state.mode === "epic") {
    const stories = state.stories ?? [];
    if (!state.currentStory && stories.length && stories.every((t) => t.status === "passed")) return;
    const story = stories.find((t) => t.key === state.currentStory);
    if (!story || !["implementing", "reviewing"].includes(story.status)) deny(`epic ${key} has no story in progress, so ${label} cannot be changed.`, "Make this change inside the next story (node .claude/hooks/eng-state.mjs story-start <STORY> --sha <commit>), or ask the developer. Do not try another way.", label);
    if (story.needsApproval) deny(`the plan for ${story.key} changed and is not approved yet.`, "Show the changed story plan and ask the developer to type \"approve\". Do not try another way.", label);
    return;
  }

  // Bug fixes start from a failing regression test: until it is recorded, only test files may change.
  if (state.type === "bugfix" && !state.reproConfirmed && (inner === null || !TEST_FILE_RE.test(inner))) {
    deny(`${key} is a bug fix and its reproduction is not recorded yet, so ${label} cannot be changed.`,
      "First write the regression test, run it and show it failing for the reported reason, then run: node .claude/hooks/eng-state.mjs confirm-repro --test <path>. Do not try another way.", label);
  }
}

// repos/<project>/<inner> for a path, or null when it is not inside a project.
function inProject(absPath) {
  const rel = relative(lower(REPOS), lower(resolve(absPath)));
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return null;
  const segs = rel.split(sep);
  if (segs.length === 1 && !existsSync(join(REPOS, segs[0]))) return null;
  return { project: segs[0], inner: segs.length > 1 ? segs.slice(1).join("/") : "" };
}

// ---- shell commands: the same gate as the edit tools ----
// A command is read part by part (split at && || ; | and line breaks). A part works in a project when it names a path
// inside repos/<project>/ (git -C, --prefix, -C, --dir, any argument, a > target), or when the shell is already inside
// the project (a cd earlier in the command, or the session's current folder). Read-only parts always pass; any other
// part needs the gate. Shell text is checked, not what a command really does: obfuscated commands can still slip past.
const READ_ONLY = new RegExp([
  String.raw`^(?:cat|head|tail|less|more|grep|egrep|fgrep|rg|ls|dir|wc|diff|stat|tree|echo|printf|pwd|which|where|type|file|du|sort|uniq|cut|jq|true|test|\[)\b`,
  String.raw`^find\b(?![^\n]*\s-(?:delete|exec|execdir|ok|fprint)\b)`,
  String.raw`^(?:Get-Content|gc|Get-ChildItem|gci|Select-String|sls|Test-Path|Get-Item|gi|Measure-Object|Get-Location|Resolve-Path|Get-FileHash|Write-Output)\b`,
  String.raw`^git(?:\s+-C\s+\S+)*\s+(?:status|diff|log|show|rev-parse|ls-files|ls-remote|check-ignore|fetch|blame|grep|shortlog|describe|cat-file|remote(?:\s+-v)?\s*$|branch\s*(?:--show-current|-a|-r|--list|-v|-vv)?\s*$|config\s+--get)\b`,
  String.raw`^gh\s+(?:pr\s+(?:view|diff|list|checks|status)|run\s+(?:list|view|watch)|repo\s+view|api\s+[^\n]*-X\s*GET)\b`,
  String.raw`^(?:node|pnpm|npm|npx|yarn)\s+(?:-v|--version)\s*$`,
  String.raw`^(?:pnpm|npm|yarn)\s+(?:ls|list|why|outdated|view|info|audit(?![^\n]*\sfix))\b`,
  // framework scripts: they change ticket state in artifacts/, not product code
  String.raw`^node\s+["']?(?:\.[\\/])?\.claude[\\/](?:hooks|scripts|validation)[\\/]`,
  // tests, lint, typecheck and build: they only write ignored output (coverage/, dist/); --fix, --write and -u do not count
  String.raw`^(?:pnpm|npm|yarn)(?:\s+(?:--prefix|-C|--dir)\s+\S+)?\s+(?:run\s+)?(?:test|lint|typecheck|type-check|build|check|test:[\w:-]+|lint:[\w:-]+)\b(?![^\n]*\s(?:--fix|--write|-u|--update|--updateSnapshot)\b)`,
  String.raw`^(?:npx|pnpm(?:\s+exec)?|yarn(?:\s+exec)?)\s+(?:vitest|jest|tsc|eslint|prettier\s+--check|playwright\s+test)\b(?![^\n]*\s(?:--fix|--write|-u|--update|--updateSnapshot)\b)`,
  String.raw`^(?:pnpm\s+(?:install|i)\s+(?:[^\n]*\s)?--frozen-lockfile|npm\s+ci)\b`,
].join("|"), "i");
const HOUSEKEEPING = /^git(?:\s+-C\s+\S+)*\s+(?:checkout\s+-[bB]|switch\s+-[cC]|switch\s+[\w./-]+\s*$|checkout\s+(?!-)[\w./-]+\s*$|branch\s+(?!-[dD])[\w./-]+|add|commit|push|tag\s+-l)\b/;
// Text is not a command. A heredoc fed to anything but an interpreter (cat > file <<EOF ... EOF) is text, and so is a
// quoted string with spaces (prose such as "secrets live in .env files"). Both are dropped before the text-sensitive
// rules run. Kept: heredocs fed to an interpreter (node, python, sh ...), the code given to node -e/-p, python -c,
// sh/bash -c or pwsh -Command, and quoted strings without spaces (a quoted path such as ".env").
const INTERPRETER = /\b(?:node|nodejs|python3?|py|sh|bash|zsh|dash|pwsh|powershell|perl|ruby|deno|bun|php|osascript)\b/i;
const CODE_FLAG_BEFORE = /(?:\bnode\s+(?:-e|-p|--eval|--print)|\bpython3?\s+-c|\b(?:ba|z|da)?sh\s+-c|\b(?:pwsh|powershell)(?:\.exe)?\s+-Command|\bcmd(?:\.exe)?\s+\/c)\s*$/i;
function withoutTextHeredocs(cmd) {
  return cmd.replace(/(^|\n)([^\n]*?)<<-?\s*(['"]?)(\w+)\3([^\n]*)\n([\s\S]*?)\n[ \t]*\4[ \t]*(?=\n|$)/g,
    (whole, pre, line, q, tag, rest) => (INTERPRETER.test(line) ? whole : `${pre}${line}<<HEREDOC${rest}`));
}
function withoutProse(cmd) {
  const c = withoutTextHeredocs(cmd);
  return c.replace(/'[^']*'|"(?:\\[\s\S]|[^"\\])*"/g, (q, off) => (/\s/.test(q) && !CODE_FLAG_BEFORE.test(c.slice(Math.max(0, off - 40), off)) ? "''" : q));
}

const tokenize = (part) => (part.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((t) => t.replace(/^["']|["']$/g, ""));
const looksLikePath = (t) => /[\\/]/.test(t) || /^\.{1,2}$/.test(t) || /\.[A-Za-z0-9]{1,6}$/.test(t);

if (input.tool_name === "Bash" || input.tool_name === "PowerShell") {
  const command = input.tool_input?.command;
  if (typeof command !== "string" || !command.trim()) process.exit(0);
  let cur = resolve(input.cwd || ROOT);
  for (const rawPart of withoutTextHeredocs(command).split(/&&|\|\||;|\||\r?\n/)) {
    const part = rawPart.trim().replace(/^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)+/, "");
    if (!part) continue;
    const cd = part.match(/^(?:cd|pushd|Set-Location)\s+["']?([^"'\s]+)["']?\s*$/i);
    if (cd) { cur = resolve(cur, cd[1].replace(/^~(?=$|[\\/])/, process.env.USERPROFILE || process.env.HOME || "~")); continue; }
    const tokens = tokenize(part);
    // where this part works: an explicit -C / --prefix / --dir folder, else the current folder
    let base = cur;
    for (let i = 0; i < tokens.length - 1; i++) if (/^(?:-C|--prefix|--dir|--cwd)$/.test(tokens[i])) base = resolve(cur, tokens[i + 1]);
    for (const t of tokens) { const m = t.match(/^--(?:prefix|dir|cwd)=(.+)$/); if (m) base = resolve(cur, m[1]); }
    const redirects = [...part.matchAll(/>{1,2}\s*["']?([^"'\s&|;]+)/g)].map((m) => m[1]).filter((t) => !/^&?\d$/.test(t));
    const named = [];
    for (const t of [...tokens.filter(looksLikePath), ...redirects]) {
      if (/^(?:-C|--prefix|--dir|--cwd)$/.test(t) || /^https?:/.test(t) || /^[a-z]+:\/\//i.test(t)) continue;
      const hit = inProject(resolve(base, t.replace(/^--[\w-]+=/, "")));
      if (hit) named.push(hit);
    }
    const here = inProject(base);
    const writesByRedirect = redirects.some((t) => inProject(resolve(base, t)));
    if (READ_ONLY.test(part) && !writesByRedirect) continue;
    const opts = { shell: true, housekeeping: HOUSEKEEPING.test(part) };
    const targets = named.length ? named : here ? [{ project: here.project, inner: null }] : [];
    for (const t of targets) gate(t.project, t.inner === "" ? null : t.inner, part.slice(0, 120), opts);
  }
  process.exit(0);
}

// ---- edit tools ----
const raw = input.tool_input?.file_path ?? input.tool_input?.notebook_path ?? "";
if (!raw) process.exit(0);
const target = resolve(isAbsolute(raw) ? raw : join(input.cwd || ROOT, raw));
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
const hit = inProject(target);
if (!hit || hit.inner === "") process.exit(0); // not inside a project (or a file directly in repos/)
gate(hit.project, hit.inner, raw);
process.exit(0);
