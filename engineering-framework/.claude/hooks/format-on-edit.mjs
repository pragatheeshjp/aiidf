#!/usr/bin/env node
// PostToolUse hook (matcher: Edit|Write).
// Runs the nearest project-local Prettier on the edited file. The nearest one is found by walking up from the
// file's own folder, so it works for files in ../repos/<project> even though Claude was launched elsewhere.
// Never blocks: always exits 0.
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, extname, dirname, resolve, isAbsolute } from "node:path";

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}

const launchDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const raw = input.tool_input?.file_path ?? "";
const file = raw && (isAbsolute(raw) ? raw : resolve(launchDir, raw));
const formattable = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".css", ".md", ".yml", ".yaml"]);

if (!file || !formattable.has(extname(file)) || /node_modules|\.next|[\\/]dist[\\/]/.test(file)) {
  process.exit(0);
}

const binName = process.platform === "win32" ? "prettier.cmd" : "prettier";
let dir = dirname(file);
let bin = null;
let projectDir = null;
for (let i = 0; i < 12; i++) {
  const candidate = join(dir, "node_modules", ".bin", binName);
  if (existsSync(candidate)) {
    bin = candidate;
    projectDir = dir;
    break;
  }
  const parent = dirname(dir);
  if (parent === dir) break;
  dir = parent;
}
if (!bin) process.exit(0); // no local Prettier anywhere above the file: do nothing

const result = spawnSync(`"${bin}" --write "${file}"`, { shell: true, cwd: projectDir, encoding: "utf8" });
if (result.status !== 0) {
  process.stderr.write(`format-on-edit: prettier failed for ${file}\n${result.stderr ?? ""}\n`);
}
process.exit(0);
