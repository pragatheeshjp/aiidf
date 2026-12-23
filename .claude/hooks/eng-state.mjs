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
//   node .claude/hooks/eng-state.mjs close [--jira-posted | --no-jira "<reason>"]   (needs artifacts/<KEY>/jira-draft.md otherwise)
//   node .claude/hooks/eng-state.mjs switch <KEY> | status [KEY] | list
//
// Exit codes: 0 ok, 2 user error (bad input / precondition), 3 system error.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, renameSync, appendFileSync, statSync, unlinkSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { userInfo } from "node:os";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const cfg = JSON.parse(readFileSync(join(ROOT, ".claude", "config", "framework-config.json"), "utf8"));
const gates = JSON.parse(readFileSync(join(ROOT, ".claude", "config", "gates.json"), "utf8"));
const ARTIFACTS = join(ROOT, cfg.directories.artifacts);
const REPOS = join(ROOT, cfg.directories.repos);
const PROJECT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const ACTIVE = join(ARTIFACTS, ".active");
const STAGES = cfg.stages;
const LEVELS = Object.keys(gates.levels);
const KEY_RE = /^([A-Z][A-Z0-9]{1,9}-\d{1,6}|MANUAL-\d{8}-\d{3})$/;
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
  if (!KEY_RE.test(key ?? "")) fail(`invalid ticket key "${key}" (expected PROJ-123 or MANUAL-YYYYMMDD-001)`);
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
function save(state, cmd, from) {
  state.updatedAt = now();
  const f = fileOf(state.key);
  writeFileSync(`${f}.tmp`, JSON.stringify(state, null, 2) + "\n");
  renameSync(`${f}.tmp`, f);
  appendFileSync(join(dirOf(state.key), "audit.log"), JSON.stringify({ ts: state.updatedAt, user: userInfo().username, cmd, key: state.key, from, to: state.stage, mode: state.mode, planApproved: state.planApproved }) + "\n");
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
    if (!["feature", "bugfix", "chore"].includes(type)) fail(`invalid --type "${type}"`);
    if (existsSync(fileOf(key))) fail(`${key} already has state; use "switch ${key}" to continue it`);
    mkdirSync(dirOf(key), { recursive: true });
    save(fresh(key, { type, project }), "init", null);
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
    if (s.mode === "quick") fail(`${s.key} is in quick mode and has no plan to approve`);
    if (s.planApproved) fail(`${s.key}: plan is already approved`);
    if (s.stage !== "planned") fail(`${s.key}: stage is "${s.stage}"; the plan can be approved only at stage "planned"`);
    if (!s.risk) fail(`${s.key}: risk level is not set (set-risk STANDARD|HIGH)`);
    const plan = join(dirOf(s.key), "plan.md");
    if (!existsSync(plan) || statSync(plan).size < 200) fail(`${s.key}: artifacts/${s.key}/plan.md is missing or too short`);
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
    fail("usage: eng-state.mjs <init|quick|request-quick|promote|set-stage|set-risk|approve-plan|confirm-repro|revoke-plan|switch|close|status|list> ...");
}
