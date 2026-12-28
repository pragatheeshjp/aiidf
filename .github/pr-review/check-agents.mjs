#!/usr/bin/env node
// Checks the PR review agent files against TEMPLATE.md. --fix copies the shared sections into every agent.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(DIR, "..", "..");
const HEADINGS = ["Purpose", "Standards to read", "Responsibilities", "Review rules", "Severity classification", "Expected output"];
const TOOLS = ["Read", "Glob", "Grep", "Bash"];
const MODELS = ["sonnet", "opus", "haiku", "inherit"];
const fix = process.argv.includes("--fix");
const errors = [];
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const sharedPart = (text) => text.slice(text.indexOf("\n# Review rules\n"));
const template = read(join(DIR, "TEMPLATE.md"));
const shared = sharedPart(template);
const hooks = (text) => text.match(/^hooks:\n(?:  .*\n?)+/m)?.[0].trim();

const names = readdirSync(join(DIR, "agents")).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
for (const name of names) {
  const file = join(DIR, "agents", `${name}.md`);
  let text = read(file);
  const err = (m) => errors.push(`agents/${name}.md: ${m}`);
  if (fix && text.includes("\n# Review rules\n") && sharedPart(text) !== shared) {
    text = text.slice(0, text.indexOf("\n# Review rules\n")) + shared;
    writeFileSync(file, text);
  }
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/)?.[1];
  if (!fm) { err("missing frontmatter"); continue; }
  const value = (k) => fm.match(new RegExp(`^${k}: *(.*)$`, "m"))?.[1].trim();
  if (value("name") !== name) err("name must equal the file name");
  if (!value("description")) err("missing description");
  else if (/^[^"'].*(: | #)/.test(value("description"))) err("description has ': ' or ' #', which breaks YAML; reword it");
  if (!MODELS.includes(value("model"))) err(`model must be one of ${MODELS.join(", ")}`);
  const block = fm.match(/^tools:\n((?: +- .+\n?)+)/m)?.[1] ?? "";
  const tools = [...block.matchAll(/^ +- (.+)$/gm)].map((m) => m[1].trim());
  if (!tools.length || tools.some((t) => !TOOLS.includes(t))) err(`tools must be from ${TOOLS.join(", ")}`);
  if (!name.startsWith("org-")) err("name must start with org-");
  if (value("maxTurns") !== "20") err("maxTurns must be 20");
  if (hooks(fm) !== hooks(template)) err("hooks differ from TEMPLATE.md");
  const found = [...text.matchAll(/^# (.+)$/gm)].map((m) => m[1]);
  if (found.join("|") !== HEADINGS.join("|")) err(`headings must be: ${HEADINGS.join(", ")}`);
  else if (sharedPart(text) !== shared) err("shared sections differ from TEMPLATE.md (run with --fix)");
  if (Buffer.byteLength(text) > 5000) err("over 5000 bytes");
  for (const m of text.matchAll(/`\.aiidf\/([^`]+)`/g)) if (!existsSync(join(ROOT, m[1]))) err(`missing standard ${m[1]}`);
}

try {
  const routing = JSON.parse(read(join(DIR, "routing.json")));
  const keys = Object.keys(routing).filter((k) => k !== "note");
  for (const k of keys) if (!names.includes(k)) errors.push(`routing.json: no agent file for ${k}`);
  for (const n of names) if (!keys.includes(n)) errors.push(`routing.json: ${n} is never run`);
} catch (e) {
  errors.push(`routing.json: ${e.message}`);
}

for (const e of errors) console.log(`ERROR  ${e}`);
console.log(`${names.length} agents checked, ${errors.length} error(s)`);
process.exit(errors.length ? 1 : 0);
