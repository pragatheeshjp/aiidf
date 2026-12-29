#!/usr/bin/env node
// Ticket state machine. The ONLY supported way to change artifacts/<KEY>/state.json and artifacts/.active.
// Claude is blocked (by hooks) from writing those files directly. `approve-plan` and `quick` are the developer's
// decisions: block-destructive.mjs stops Claude running them in any form; approve-prompt.mjs runs them when the
// developer types "approve" (or "approve by <name>") in the chat. They are also "ask" rules as a second layer.
//   node .claude/hooks/eng-state.mjs request-quick <KEY> <project> --reason "..."   (Claude asks; the developer types approve quick <KEY>)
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
//   node .claude/hooks/eng-state.mjs close [--jira-posted | --no-jira "<reason>"]   (needs artifacts/<KEY>/jira-draft.md otherwise)
//   node .claude/hooks/eng-state.mjs switch <KEY> | status [KEY] | list
// Epics (init <EPIC> <project> --type epic): one plan and one approval for all stories, then one story at a time:
//   add-story <STORY> --risk STANDARD|HIGH [--title "..."] [--needs "A,B"|none]   register a story from epic-plan.md
//   story-park <STORY> --reason "..."      set a blocked story aside (its uncommitted work is stashed) and go on with
//   stories that do not need it; story-start brings the work back
//   story-retry <STORY>                    one more set of review rounds (the developer types: retry <STORY>)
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
import { spawnSync } from "node:child_process";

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
const KEY_RE = /^([A-Z][A-Z0-9]{1,9}-\d{1,6}(\.\d{1,2})?|MANUAL-\d{8}-\d{3})$/;
const STORY_RE = KEY_RE;
const AFTER_APPROVAL = new Set(["implementing", "reviewing", "pr-open"]);
// Test files a bugfix may change before its reproduction is confirmed (kept in step with stage-guard.mjs).
const TEST_FILE_RE = /(^|\/)(__tests__|tests?|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$/;

const fail = (msg, code = 2) => {
  process.stderr.write(`eng-state: ${msg}\n`);
  process.exit(code);
};
const now = () => new Date().toISOString();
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
function flag(args, name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}
function current() {
  const key = activeKey();
  if (!key) fail("no active ticket; run init, quick or switch first");
  return load(key);
}
const git = (project, ...a) => spawnSync("git", ["-C", join(REPOS, project), ...a], { encoding: "utf8" });
const gitOk = (project, ...a) => {
  const r = git(project, ...a);
  if (r.status !== 0) fail(`git ${a[0]} failed in repos/${project}: ${(r.stderr || r.error?.message || "").trim()}`);
  return r.stdout.trim();
};
function fresh(key, extra) {
  return { key, type: "feature", mode: "full", stage: "started", status: "open", risk: null, planApproved: false, approvedBy: null, approvedAt: null, createdAt: now(), updatedAt: now(), ...extra };
}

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
    writeFileSync(join(ARTIFACTS, ".pending-quick.json"), JSON.stringify({ key, project, reason, at: now() }) + "\n");
    console.log(`${key}: quick mode requested for project ${project}. The developer grants it within 30 minutes by typing: approve quick ${key}`);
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
      if (changed.some((t) => t.risk === "HIGH") && !approverC) fail(`a changed HIGH story needs approval by "${gates.levels.HIGH.plan_approval}": approve by <name>`);
      for (const t of changed) Object.assign(t, { needsApproval: false, approvedBy: approverC || userInfo().username, approvedAt: now() });
      save(s, "approve-plan", s.stage);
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
    // --needs: the stories this one builds on. Not given = unknown, so it waits for any earlier parked story.
    const given = flag(args, "--needs");
    const needs = given === undefined ? null : given.trim().toLowerCase() === "none" ? [] : given.split(",").map((x) => x.trim()).filter(Boolean);
    const unknown = (needs ?? []).filter((n) => !s.stories.some((t) => t.key === n));
    if (unknown.length) fail(`--needs names stories that are not registered yet: ${unknown.join(", ")} (add stories in delivery order)`);
    s.stories.push({ needs, key, title: (flag(args, "--title") ?? "").trim(), risk, status: "planned", startSha: null, endSha: null, rounds: 0, needsApproval: !!s.planApproved });
    // The epic's level is its highest story's level; HIGH means the tech lead approves the epic plan.
    s.risk = s.stories.some((t) => t.risk === "HIGH") ? "HIGH" : "STANDARD";
    save(s, "add-story", s.stage);
    console.log(`${s.key}: story ${key} (${risk}) added; epic risk ${s.risk}${s.planApproved ? "; it needs the developer's approval before work starts" : ""}`);
    break;
  }
  case "story-start":
  case "story-review":
  case "story-pass":
  case "story-replan":
  case "story-park":
  case "story-retry": {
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
    if (cmd === "story-retry") {
      const max = cfg.epic?.maxReviewRounds ?? 3;
      if (t.status === "passed" || t.rounds - (t.roundBase ?? 0) < max) fail(`${t.key} has not reached its review round limit; nothing to retry`);
      t.roundBase = t.rounds;
      save(s, cmd, from, { story: t.key });
      console.log(`${t.key}: ${max} more review rounds allowed`);
      break;
    }
    if (!s.planApproved) fail(`${s.key}: the epic plan is not approved`);
    if (cmd === "story-park") {
      const reason = (flag(args, "--reason") ?? "").trim();
      if (reason.length < 10) fail('story-park needs --reason "<the question or problem>" (at least 10 characters)');
      if (s.currentStory !== t.key || !["implementing", "reviewing"].includes(t.status)) fail(`${t.key} is not the story in progress`);
      // Save the unfinished work, so it cannot end up in the next story's commit.
      const branch = gitOk(s.project, "branch", "--show-current");
      let stash = null;
      if (gitOk(s.project, "status", "--porcelain")) {
        gitOk(s.project, "stash", "push", "--include-untracked", "-m", `aiidf park ${t.key}`);
        stash = gitOk(s.project, "rev-parse", "stash@{0}");
      }
      if (gitOk(s.project, "status", "--porcelain")) fail(`repos/${s.project} still has uncommitted changes; ${t.key} was not parked`);
      Object.assign(t, { status: "parked", parked: { reason, branch, stash, at: now() } });
      Object.assign(s, { currentStory: null, stage: "implementing" });
      save(s, cmd, from, { story: t.key, stash });
      console.log(`${t.key}: parked${stash ? " (work saved in a stash)" : ""}; start the next story that does not need it`);
      break;
    }
    if (t.needsApproval) fail(`${t.key}: its changed plan is not approved yet; ask the developer to type approve`);
    if (cmd === "story-start") {
      const busy = s.stories.find((x) => x.status === "implementing" || x.status === "reviewing");
      if (busy && busy.key !== t.key) fail(`${busy.key} is still in progress; finish it first (one story at a time)`);
      if (t.status === "passed") fail(`${t.key} has already passed review`);
      if (!/^[0-9a-f]{7,40}$/.test(sha)) fail("story-start needs --sha <the commit the story starts from>");
      const at = s.stories.indexOf(t);
      const waiting = s.stories.filter((x, i) => x.status !== "passed" && x !== t && (t.needs ? t.needs.includes(x.key) : i < at && x.status === "parked"));
      if (waiting.length) fail(`${t.key} needs ${waiting.map((x) => `${x.key} (${x.status})`).join(", ")} to pass first`);
      let note = "";
      const parked = t.parked;
      if (parked?.stash) {
        const branch = gitOk(s.project, "branch", "--show-current");
        if (branch !== parked.branch) fail(`${t.key} was parked on branch ${parked.branch}; switch to it first`);
        if (gitOk(s.project, "status", "--porcelain")) fail(`repos/${s.project} has uncommitted changes; commit them before ${t.key} comes back`);
        const r = git(s.project, "stash", "apply", parked.stash);
        if (r.status !== 0) {
          if (!git(s.project, "diff", "--name-only", "--diff-filter=U").stdout.trim()) fail(`the saved work of ${t.key} could not be restored: ${r.stderr.trim()}`);
          note = "; its saved work conflicts with newer commits: resolve the conflicts first";
        } else note = "; its saved work is restored";
      }
      // A parked story has no commits of its own yet: its diff starts at today's commit, not at the old one.
      Object.assign(t, { status: "implementing", startSha: parked ? sha : (t.startSha ?? sha) });
      delete t.parked;
      Object.assign(s, { currentStory: t.key, stage: "implementing" });
      save(s, cmd, from, { story: t.key, sha });
      console.log(`${t.key}: implementing${note}`);
      break;
    } else if (cmd === "story-review") {
      if (s.currentStory !== t.key) fail(`${t.key} is not the story in progress`);
      const max = cfg.epic?.maxReviewRounds ?? 3;
      if (t.rounds - (t.roundBase ?? 0) >= max) fail(`${t.key}: review round limit (${max}) reached. Ask the developer; for more rounds they type: retry ${t.key}`);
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
      Object.assign(t, { status: "reopened", roundBase: t.rounds });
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
    console.log(`active ticket: ${s.key} (project ${s.project}, ${s.mode}, ${s.stage})`);
    break;
  }
  case "close": {
    const s = current();
    const noJira = (flag(args, "--no-jira") ?? "").trim();
    const jira = args.includes("--jira-posted") ? "posted" : noJira ? `none: ${noJira}` : existsSync(join(dirOf(s.key), "jira-draft.md")) ? "draft" : null;
    if (!jira) fail(`${s.key}: Jira is not updated. Write artifacts/${s.key}/jira-draft.md (jira-update skill), or close with --jira-posted, or --no-jira "<reason>"`);
    if (noJira && noJira.length < 5) fail('--no-jira needs a reason');
    const open = (s.manualChecks ?? []).filter((c) => c.status !== "passed");
    const manualOpen = (flag(args, "--manual-open") ?? "").trim();
    if (open.length && manualOpen.length < 5) fail(`${s.key}: manual checks not passed yet: ${open.map((c) => `${c.id} (${c.status})`).join(", ")}. Ask the developer for the results, or close with --manual-open "<reason>"`);
    if (open.length) s.manualOpenReason = manualOpen;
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
    fail("usage: eng-state.mjs <init|quick|request-quick|add-story|story-start|story-review|story-pass|story-replan|story-park|story-retry|manual-add|manual-result|promote|set-stage|set-risk|approve-plan|confirm-repro|revoke-plan|switch|close|status|list> ...");
}
