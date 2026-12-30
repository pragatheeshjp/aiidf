#!/usr/bin/env node
// Ticket state machine. The ONLY supported way to change artifacts/<KEY>/state.json and artifacts/.active.
// Claude is blocked (by hooks) from writing those files directly. `approve-plan` and `quick` are the developer's
// decisions: block-destructive.mjs stops Claude running them in any form; approve-prompt.mjs runs them when the
// developer types "approve" (or "approve by <name>") in the chat. They are also "ask" rules as a second layer.
//   node .claude/hooks/eng-state.mjs request-quick <KEY> <project> --reason "..."   (Claude asks; the developer types approve)
// init/switch accept --same-session (ignored here): the hook uses it to record that the developer chose to keep
// working on a second ticket in one session.
//
//   node .claude/hooks/eng-state.mjs init <KEY> <project> [--type feature|bugfix|chore]
//   node .claude/hooks/eng-state.mjs quick <KEY> <project> --reason "<why this is a small fix>"
// <project> is a folder under repos/. A ticket belongs to exactly one project.
//   node .claude/hooks/eng-state.mjs set-stage <stage>
//   node .claude/hooks/eng-state.mjs set-risk <STANDARD|HIGH>
//   node .claude/hooks/eng-state.mjs approve-plan [--approver "<name>"]
//   node .claude/hooks/eng-state.mjs confirm-repro --test <path in the project>   (bugfix: failing regression test written and run)
//   node .claude/hooks/eng-state.mjs revoke-plan | promote
//   node .claude/hooks/eng-state.mjs close [--jira-posted | --no-jira "<reason>"] [--abandon "<reason>"]   (from pr-open or quick; an epic once every story passed)   (needs artifacts/<KEY>/jira-draft.md otherwise)
//   node .claude/hooks/eng-state.mjs switch <KEY> | status [KEY] | list
// Epics (init <EPIC> <project> --type epic): one plan and one approval for all stories, then one story at a time:
//   add-story <STORY> --risk STANDARD|HIGH [--title "..."]   register a story from epic-plan.md
//   story-start <STORY> --sha <commit>    begin a story (edits allowed for it); story-review <STORY>  count a review round
//   story-pass <STORY> --sha <commit>     review passed and committed; story-replan <STORY>  the story's plan changed
//   (needs the developer's "approve" again before edits continue)
// Split parts of a story use part keys under the original key: SMD-5.1, SMD-5.2 (never new Jira issues).
// Manual checks (AC that need an end-to-end test, or an integration test that could not run locally; run by the team):
//   manual-add <STORY|KEY> --kind integration|e2e --ac <AC id> --title "..."   record a pending check, prints its id
//   manual-result <CHECK-ID> --pass|--fail --by "<who ran it>" [--note "..."]  record the result the developer reported;
//   a failed check reopens its story. close refuses while checks are open, unless --manual-open "<reason>".
//
// Exit codes: 0 ok, 2 user error (bad input / precondition), 3 system error.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, renameSync, appendFileSync, statSync, unlinkSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { userInfo } from "node:os";
// Timestamps in the machine's own time zone, with its offset (2026-12-29T20:20:33+05:30): readable, and Date.parse still reads them.
const localIso = (d = new Date()) => { const o = -d.getTimezoneOffset(), p = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0"); return new Date(d.getTime() + o * 60000).toISOString().slice(0, 19) + (o >= 0 ? "+" : "-") + p(o / 60) + ":" + p(o % 60); };

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const cfg = JSON.parse(readFileSync(join(ROOT, ".claude", "config", "framework-config.json"), "utf8"));
const gates = JSON.parse(readFileSync(join(ROOT, ".claude", "config", "gates.json"), "utf8"));
const ARTIFACTS = join(ROOT, cfg.directories.artifacts);
const REPOS = join(ROOT, cfg.directories.repos);
const PROJECT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const ACTIVE = join(ARTIFACTS, ".active");
const STAGES = cfg.stages;
const LEVELS = Object.keys(gates.levels);
// A split part keeps the original key plus a part number (PROJ-123.1); Jira keeps the one ticket.
const KEY_RE = /^([A-Z][A-Z0-9]{1,9}-\d{1,6}(\.\d{1,2})?|MANUAL-\d{8}-\d{3}(\.\d{1,2})?)$/;
const STORY_RE = KEY_RE;
const AFTER_APPROVAL = new Set(["implementing", "reviewing", "pr-open"]);
// The stage changes set-stage allows (other commands set their own stages: approve-plan, story-*, quick, promote,
// revoke-plan, set-risk, close). The same stage again is a no-op. Review comes before the PR; after approval there is
// no way back to the planning stages except revoke-plan.
const NEXT_STAGES = {
  started: ["planned"],
  planned: ["started"],
  "plan-approved": ["implementing"],
  implementing: ["reviewing"],
  reviewing: ["implementing", "pr-open"],
  "pr-open": ["implementing", "reviewing"],
  quick: ["implementing", "reviewing", "pr-open"],
};
// Test files a bugfix may change before its reproduction is confirmed (kept in step with stage-guard.mjs).
const TEST_FILE_RE = /(^|\/)(__tests__|tests?|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$/;

const fail = (msg, code = 2) => {
  process.stderr.write(`eng-state: ${msg}\n`);
  process.exit(code);
};
const now = () => localIso();
const dirOf = (key) => join(ARTIFACTS, key);
const fileOf = (key) => join(dirOf(key), "state.json");
const checkProject = (project) => {
  if (!PROJECT_RE.test(project ?? "")) fail(`missing or invalid project name "${project ?? ""}" (a folder under repos/)`);
  const dir = join(REPOS, project);
  if (!(existsSync(dir) && statSync(dir).isDirectory())) fail(`project folder repos/${project} does not exist (clone or create it, then register it with eng-project.mjs add ${project})`);
};
const checkKey = (key) => {
  if (!KEY_RE.test(key ?? "")) fail(`invalid ticket key "${key}" (expected PROJ-123, a split part PROJ-123.1, or MANUAL-YYYYMMDD-001)`);
};

function load(key) {
  checkKey(key);
  const f = fileOf(key);
  if (!existsSync(f)) fail(`no state for ${key}; run init (or quick) first`);
  try {
    return JSON.parse(readFileSync(f, "utf8"));
  } catch {
    fail(`[DEGRADED:malformed:eng-state] ${f} is not valid JSON`, 3);
  }
}
function save(state, cmd, from, extra = {}) {
  state.updatedAt = now();
  const f = fileOf(state.key);
  writeFileSync(`${f}.tmp`, JSON.stringify(state, null, 2) + "\n");
  renameSync(`${f}.tmp`, f);
  appendFileSync(join(dirOf(state.key), "audit.log"), JSON.stringify({ ts: state.updatedAt, user: userInfo().username, cmd, key: state.key, from, to: state.stage, mode: state.mode, planApproved: state.planApproved, ...extra }) + "\n");
}
const activeKey = () => (existsSync(ACTIVE) ? readFileSync(ACTIVE, "utf8").trim() : null);
function setActive(key) {
  mkdirSync(ARTIFACTS, { recursive: true });
  writeFileSync(ACTIVE, key + "\n");
}
// A flag's value is the next argument, unless that is another flag: "close --no-jira --manual-open" has no reason.
function flag(args, name) {
  const i = args.indexOf(name);
  const v = i >= 0 ? args[i + 1] : undefined;
  return v === undefined || v.startsWith("--") ? undefined : v;
}
function current() {
  const key = activeKey();
  if (!key) fail("no active ticket; run init, quick or switch first");
  return load(key);
}
function fresh(key, extra) {
  return { key, type: "feature", mode: "full", stage: "started", status: "open", risk: null, planApproved: false, approvedBy: null, approvedAt: null, createdAt: now(), updatedAt: now(), ...extra };
}

// A pending quick-mode request is valid only for the developer's very next reply (approve-prompt.mjs); any other
// ticket step drops it, so a stale request can never capture a later "approve".
const clearPending = () => { try { unlinkSync(join(ARTIFACTS, ".pending-quick.json")); } catch {} };

const [cmd, ...args] = process.argv.slice(2);

switch (cmd) {
  case "init": {
    const [key, project] = args;
    checkKey(key);
    checkProject(project);
    const type = flag(args, "--type") ?? "feature";
    if (!["feature", "bugfix", "chore", "epic"].includes(type)) fail(`invalid --type "${type}"`);
    if (existsSync(fileOf(key))) fail(`${key} already has state; use "switch ${key}" to continue it`);
    mkdirSync(dirOf(key), { recursive: true });
    save(fresh(key, { type, project, ...(type === "epic" ? { mode: "epic", stories: [], currentStory: null } : {}) }), "init", null);
    setActive(key);
    clearPending();
    console.log(`initialised ${key} (${type}) for project ${project}; active ticket set; edits under repos/${project} are blocked until the plan is approved`);
    break;
  }
  case "quick": {
    const [key, project] = args;
    checkKey(key);
    checkProject(project);
    const reason = (flag(args, "--reason") ?? "").trim();
    if (reason.length < 10) fail('quick mode needs --reason "<why this is a small fix>" (at least 10 characters)');
    if (existsSync(fileOf(key))) fail(`${key} already has state; quick mode is only for new tickets`);
    mkdirSync(dirOf(key), { recursive: true });
    save(fresh(key, { type: "chore", project, mode: "quick", stage: "quick", risk: "STANDARD", quickReason: reason, approvedBy: (flag(args, "--approver") ?? "").trim() || userInfo().username, approvedVia: flag(args, "--via") ?? "command", approvedAt: now() }), "quick", null);
    setActive(key);
    clearPending();
    console.log(`${key}: quick mode granted by ${userInfo().username} for project ${project} (max ${cfg.quick.maxFiles} files; no schema, auth, money or workflow changes)`);
    break;
  }
  case "request-quick": {
    const [key, project] = args;
    checkKey(key);
    checkProject(project);
    const reason = (flag(args, "--reason") ?? "").trim();
    if (reason.length < 10) fail('request-quick needs --reason "<why this is a small fix>" (at least 10 characters)');
    if (existsSync(fileOf(key))) fail(`${key} already has state; quick mode is only for new tickets`);
    mkdirSync(ARTIFACTS, { recursive: true });
    writeFileSync(join(ARTIFACTS, ".pending-quick.json"), JSON.stringify({ key, project, reason, at: now(), session: process.env.CLAUDE_CODE_SESSION_ID || null }) + "\n");
    console.log(`${key}: quick mode requested for project ${project}. The developer grants it by typing: approve`);
    break;
  }
  case "promote": {
    const s = current();
    if (s.mode !== "quick") fail(`${s.key} is not in quick mode`);
    const from = s.stage;
    Object.assign(s, { mode: "full", stage: "started", risk: null, planApproved: false, approvedBy: null, approvedAt: null });
    save(s, "promote", from);
    console.log(`${s.key}: promoted to the full flow; code edits are blocked until a plan is approved (run /eng-start ${s.key})`);
    break;
  }
  case "set-stage": {
    const s = current();
    const to = args[0];
    if (!STAGES.includes(to)) fail(`unknown stage "${to}" (valid: ${STAGES.join(", ")})`);
    if (to === "plan-approved") fail('use "approve-plan" to reach plan-approved');
    if (to === "quick") fail('use "quick" to enter quick mode');
    if (to === "closed") fail('use "close" to close a ticket');
    if (AFTER_APPROVAL.has(to) && !(s.planApproved || s.mode === "quick")) fail(`cannot enter "${to}": plan is not approved`);
    if (s.mode === "quick" && (to === "started" || to === "planned")) fail('a quick ticket has no planning stages; use "promote" for the full flow');
    const from = s.stage;
    if (to !== from && !(NEXT_STAGES[from] ?? []).includes(to)) fail(`${s.key}: cannot go from "${from}" to "${to}" (from "${from}": ${(NEXT_STAGES[from] ?? []).join(", ") || "no set-stage change"}; after approval use revoke-plan to plan again)`);
    s.stage = to;
    save(s, "set-stage", from);
    console.log(`${s.key}: ${from} -> ${to}`);
    break;
  }
  case "set-risk": {
    const s = current();
    const level = args[0];
    if (!LEVELS.includes(level)) fail(`unknown risk level "${level}" (valid: ${LEVELS.join(", ")})`);
    if (s.mode === "quick" && level !== "STANDARD") fail('a HIGH risk change cannot use quick mode; run "promote" and plan it');
    // An epic's level is its highest story's level: it cannot be set below that.
    const highStory = s.mode === "epic" ? (s.stories ?? []).find((t) => t.risk === "HIGH") : null;
    if (highStory && level !== "HIGH") fail(`${s.key}: story ${highStory.key} is HIGH, so the epic stays HIGH (change the story's risk instead)`);
    const from = s.stage;
    const changed = s.risk !== level;
    s.risk = level;
    if (changed && s.planApproved) {
      // A changed assessment invalidates an earlier approval.
      Object.assign(s, { planApproved: false, approvedBy: null, approvedAt: null, stage: "planned" });
    }
    save(s, "set-risk", from);
    console.log(`${s.key}: risk ${level}${from !== s.stage ? "; plan approval revoked" : ""}`);
    break;
  }
  case "approve-plan": {
    const s = current();
    // An approved epic whose story plans changed: approve the changed stories only.
    const changed = s.mode === "epic" && s.planApproved ? (s.stories ?? []).filter((t) => t.needsApproval) : [];
    if (changed.length) {
      const approverC = (flag(args, "--approver") ?? "").trim();
      const namedC = changed.find((t) => (gates.levels[t.risk]?.plan_approval ?? "developer") !== "developer");
      if (namedC && !approverC) fail(`changed story ${namedC.key} needs approval by "${gates.levels[namedC.risk].plan_approval}": approve by <name>`);
      for (const t of changed) Object.assign(t, { needsApproval: false, approvedBy: approverC || userInfo().username, approvedAt: now() });
      save(s, "approve-plan", s.stage);
      clearPending();
      console.log(`${s.key}: changed stories approved (${changed.map((t) => t.key).join(", ")}) by ${approverC || userInfo().username}`);
      break;
    }
    if (s.mode === "epic" && !(s.stories ?? []).length) fail(`${s.key}: the epic has no stories registered (add-story <STORY> --risk ...)`);
    if (s.mode === "quick") fail(`${s.key} is in quick mode and has no plan to approve`);
    if (s.planApproved) fail(`${s.key}: plan is already approved`);
    if (s.stage !== "planned") fail(`${s.key}: stage is "${s.stage}"; the plan can be approved only at stage "planned"`);
    if (!s.risk) fail(`${s.key}: risk level is not set (set-risk STANDARD|HIGH)`);
    const planName = s.mode === "epic" ? "epic-plan.md" : "plan.md";
    const plan = join(dirOf(s.key), planName);
    if (!existsSync(plan) || statSync(plan).size < 200) fail(`${s.key}: artifacts/${s.key}/${planName} is missing or too short`);
    const needs = gates.levels[s.risk].plan_approval;
    const approver = (flag(args, "--approver") ?? "").trim();
    if (needs !== "developer" && !approver) fail(`${s.risk} risk requires plan approval by "${needs}": pass --approver "<name>"`);
    const from = s.stage;
    Object.assign(s, { planApproved: true, approvedBy: approver || userInfo().username, approvedVia: flag(args, "--via") ?? "command", approvedAt: now(), stage: "plan-approved" });
    save(s, "approve-plan", from);
    clearPending();
    console.log(`${s.key}: plan approved by ${s.approvedBy}; edits under repos/${s.project} are now allowed`);
    break;
  }
  case "confirm-repro": {
    const s = current();
    if (s.type !== "bugfix") fail(`${s.key} is a ${s.type}; confirm-repro is only for bugfix tickets`);
    const test = (flag(args, "--test") ?? "").replace(/\\/g, "/").replace(/^\.\//, "");
    if (!test) fail('pass --test <path of the failing regression test, relative to the project>');
    if (!TEST_FILE_RE.test(test)) fail(`"${test}" does not look like a test file (*.test.ts, *.spec.ts, tests/, __tests__/ or e2e/)`);
    if (!existsSync(join(REPOS, s.project, test))) fail(`repos/${s.project}/${test} does not exist`);
    const from = s.stage;
    Object.assign(s, { reproConfirmed: true, reproTest: test, reproAt: now() });
    save(s, "confirm-repro", from);
    console.log(`${s.key}: reproduction recorded (${test}); fix edits are now allowed`);
    break;
  }
  case "add-story": {
    const s = current();
    if (s.mode !== "epic") fail(`${s.key} is not an epic`);
    const [key] = args;
    if (!STORY_RE.test(key ?? "")) fail(`invalid story key "${key}" (PROJ-123, a split part PROJ-123.1, or MANUAL-YYYYMMDD-001)`);
    const risk = flag(args, "--risk") ?? "STANDARD";
    if (!LEVELS.includes(risk)) fail(`unknown risk level "${risk}"`);
    s.stories ??= [];
    if (s.stories.some((t) => t.key === key)) fail(`${key} is already in ${s.key}`);
    s.stories.push({ key, title: (flag(args, "--title") ?? "").trim(), risk, status: "planned", startSha: null, endSha: null, rounds: 0, needsApproval: !!s.planApproved });
    // The epic's level is its highest story's level (HIGH adds design notes and the reviewer's security checklist).
    s.risk = s.stories.some((t) => t.risk === "HIGH") ? "HIGH" : "STANDARD";
    save(s, "add-story", s.stage);
    console.log(`${s.key}: story ${key} (${risk}) added; epic risk ${s.risk}${s.planApproved ? "; it needs the developer's approval before work starts" : ""}`);
    break;
  }
  case "story-start":
  case "story-review":
  case "story-pass":
  case "story-replan": {
    const s = current();
    if (s.mode !== "epic") fail(`${s.key} is not an epic`);
    const t = (s.stories ?? []).find((x) => x.key === args[0]);
    if (!t) fail(`${args[0]} is not a story of ${s.key}`);
    const sha = (flag(args, "--sha") ?? "").trim();
    const from = s.stage;
    if (cmd === "story-replan") {
      t.needsApproval = true;
      save(s, cmd, from, { story: t.key });
      console.log(`${t.key}: plan changed; edits are blocked until the developer types approve`);
      break;
    }
    if (!s.planApproved) fail(`${s.key}: the epic plan is not approved`);
    if (t.needsApproval) fail(`${t.key}: its changed plan is not approved yet; ask the developer to type approve`);
    if (cmd === "story-start") {
      const busy = s.stories.find((x) => x.status === "implementing" || x.status === "reviewing");
      if (busy && busy.key !== t.key) fail(`${busy.key} is still in progress; finish it first (one story at a time)`);
      if (t.status === "passed") fail(`${t.key} has already passed review`);
      if (!/^[0-9a-f]{7,40}$/.test(sha)) fail("story-start needs --sha <the commit the story starts from>");
      Object.assign(t, { status: "implementing", startSha: t.startSha ?? sha });
      Object.assign(s, { currentStory: t.key, stage: "implementing" });
    } else if (cmd === "story-review") {
      if (s.currentStory !== t.key) fail(`${t.key} is not the story in progress`);
      const max = cfg.epic?.maxReviewRounds ?? 3;
      if (t.rounds >= max) fail(`${t.key}: review round limit (${max}) reached. Stop and ask the developer how to proceed.`);
      Object.assign(t, { status: "reviewing", rounds: t.rounds + 1 });
      s.stage = "reviewing";
    } else {
      if (s.currentStory !== t.key || t.status !== "reviewing") fail(`${t.key} must be reviewed (story-review) before it can pass`);
      if (!/^[0-9a-f]{7,40}$/.test(sha)) fail("story-pass needs --sha <the story's last commit>");
      Object.assign(t, { status: "passed", endSha: sha });
      // A fixed story's failed manual checks must be run again by the team.
      for (const c of s.manualChecks ?? []) if (c.story === t.key && c.status === "failed") Object.assign(c, { status: "pending", rerun: true });
      const left = s.stories.filter((x) => x.status !== "passed").length;
      Object.assign(s, { currentStory: null, stage: left ? "implementing" : "reviewing" });
    }
    save(s, cmd, from, { story: t.key, ...(sha ? { sha } : {}) });
    const left = s.stories.filter((x) => x.status !== "passed").map((x) => x.key);
    console.log(`${t.key}: ${t.status}${cmd === "story-review" ? ` (round ${t.rounds})` : ""}; stories left: ${left.length ? left.join(", ") : "none (epic wrap-up next)"}`);
    break;
  }
  case "manual-add": {
    const s = current();
    const owner = args[0];
    const isStory = s.mode === "epic" && (s.stories ?? []).some((t) => t.key === owner);
    if (!(isStory || owner === s.key)) fail(`${owner} is not ${s.key} or one of its stories`);
    const kind = flag(args, "--kind");
    if (!["integration", "e2e"].includes(kind)) fail('--kind must be "integration" or "e2e"');
    const ac = (flag(args, "--ac") ?? "").trim();
    const title = (flag(args, "--title") ?? "").trim();
    if (!ac || title.length < 5) fail('manual-add needs --ac <AC id> and --title "<what is checked>"');
    s.manualChecks ??= [];
    const id = `${owner}-M${s.manualChecks.filter((c) => c.story === owner).length + 1}`;
    s.manualChecks.push({ id, story: owner, ac, kind, title, status: "pending", addedAt: now() });
    save(s, "manual-add", s.stage, { story: owner, check: id });
    console.log(`${id}: manual ${kind} check for ${owner} ${ac} recorded as pending from the developer`);
    break;
  }
  case "manual-result": {
    const s = current();
    const c = (s.manualChecks ?? []).find((x) => x.id === args[0]);
    if (!c) fail(`${args[0]} is not a manual check of ${s.key}`);
    const pass = args.includes("--pass"), failed = args.includes("--fail");
    if (pass === failed) fail("pass exactly one of --pass or --fail");
    const by = (flag(args, "--by") ?? "").trim();
    if (by.length < 2) fail('--by "<who ran the check>" is required (the developer reports the result; never record one yourself)');
    const note = (flag(args, "--note") ?? "").trim();
    if (failed && note.length < 5) fail('a failed check needs --note "<what happened>"');
    Object.assign(c, { status: pass ? "passed" : "failed", by, note: note || undefined, at: now() });
    let reopened = "";
    const t = (s.stories ?? []).find((x) => x.key === c.story);
    if (failed && t && t.status === "passed") {
      Object.assign(t, { status: "reopened" });
      reopened = `; ${t.key} reopened: start it again with story-start to fix it`;
    }
    save(s, "manual-result", s.stage, { story: c.story, check: c.id, result: c.status });
    console.log(`${c.id}: ${c.status} (run by ${by})${reopened}`);
    break;
  }
  case "revoke-plan": {
    const s = current();
    if (s.mode === "quick") fail(`${s.key} is in quick mode; use "promote" or "close"`);
    const from = s.stage;
    Object.assign(s, { planApproved: false, approvedBy: null, approvedAt: null, stage: "planned" });
    save(s, "revoke-plan", from);
    console.log(`${s.key}: plan approval revoked; code edits are blocked again`);
    break;
  }
  case "switch": {
    const s = load(args[0]);
    if (s.status === "closed") fail(`${s.key} is closed`);
    setActive(s.key);
    clearPending();
    console.log(`active ticket: ${s.key} (project ${s.project}, ${s.mode}, ${s.stage})`);
    break;
  }
  case "close": {
    const s = current();
    // A ticket closes after its PR is open (a quick ticket from its quick stage), and an epic once every story has
    // passed. Anything else is closed only as abandoned, with a reason the developer gives.
    const abandoning = args.includes("--abandon");
    const abandon = (flag(args, "--abandon") ?? "").trim();
    if (abandoning && abandon.length < 5) fail('--abandon needs a reason: why the ticket is closed without its PR');
    if (!abandoning) {
      if (!["pr-open", "quick"].includes(s.stage)) fail(`${s.key}: stage is "${s.stage}"; a ticket closes once its PR is open (set-stage pr-open), or as abandoned: close --abandon "<reason>"`);
      const left = s.mode === "epic" ? (s.stories ?? []).filter((t) => t.status !== "passed") : [];
      if (left.length) fail(`${s.key}: stories not passed yet: ${left.map((t) => `${t.key} (${t.status})`).join(", ")}; finish them, or close as abandoned: close --abandon "<reason>"`);
    }
    const noJira = (flag(args, "--no-jira") ?? "").trim();
    const jira = args.includes("--jira-posted") ? "posted" : noJira ? `none: ${noJira}` : existsSync(join(dirOf(s.key), "jira-draft.md")) ? "draft" : null;
    if (!jira) fail(`${s.key}: Jira is not updated. Write artifacts/${s.key}/jira-draft.md (jira-update skill), or close with --jira-posted, or --no-jira "<reason>"`);
    if (noJira && noJira.length < 5) fail('--no-jira needs a reason');
    const open = (s.manualChecks ?? []).filter((c) => c.status !== "passed");
    const manualOpen = (flag(args, "--manual-open") ?? "").trim();
    if (open.length && manualOpen.length < 5) fail(`${s.key}: manual checks not passed yet: ${open.map((c) => `${c.id} (${c.status})`).join(", ")}. Ask the developer for the results, or close with --manual-open "<reason>"`);
    if (open.length) s.manualOpenReason = manualOpen;
    if (abandoning) s.abandonReason = abandon;
    const from = s.stage;
    Object.assign(s, { stage: "closed", status: "closed", planApproved: false, jira });
    save(s, "close", from);
    if (activeKey() === s.key) unlinkSync(ACTIVE);
    console.log(`${s.key}: closed; no active ticket`);
    break;
  }
  case "status": {
    const key = args[0] ?? activeKey();
    if (!key) {
      console.log(JSON.stringify({ active: null }));
      break;
    }
    const s = load(key);
    const qf = join(dirOf(key), "quick-files.json");
    const quickFiles = s.mode === "quick" && existsSync(qf) ? JSON.parse(readFileSync(qf, "utf8")) : undefined;
    console.log(JSON.stringify({ active: activeKey(), ...s, ...(quickFiles ? { quickFiles, quickLimit: cfg.quick.maxFiles } : {}) }, null, 2));
    break;
  }
  case "list": {
    const keys = existsSync(ARTIFACTS) ? readdirSync(ARTIFACTS).filter((k) => existsSync(fileOf(k))) : [];
    for (const k of keys) {
      const s = load(k);
      console.log(`${k === activeKey() ? "*" : " "} ${k}  ${s.project}  ${s.mode}  ${s.stage}  ${s.risk ?? "-"}`);
    }
    break;
  }
  default:
    fail("usage: eng-state.mjs <init|quick|request-quick|add-story|story-start|story-review|story-pass|story-replan|manual-add|manual-result|promote|set-stage|set-risk|approve-plan|confirm-repro|revoke-plan|switch|close|status|list> ...");
}
