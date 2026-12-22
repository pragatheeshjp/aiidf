---
description: Check this machine and workspace for the AIIDF workflow (tools, hooks, MCP, projects) and say how to fix what is missing.
allowed-tools: Read
disable-model-invocation: true
---

# /eng-doctor

1. Run `node .claude/scripts/doctor.mjs` from the workspace root.
2. Show the result as it is. For each FAIL and WARN give the one fix the script names; do not run installers or change settings yourself.
3. Add what the script cannot check: ask the developer to run `/mcp` (each server connected) and to confirm the workspace was trusted at launch.
4. End with: ready, or the shortest list of fixes before starting `/eng-start`.
