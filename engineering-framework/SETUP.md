# First-time setup

Prerequisites: Claude Code, Node.js (hooks are Node scripts), Git (on Windows, Git Bash: hooks run through it), `gh` optional.

1. **Get the workspace.** `git clone <aiidf-remote-url> AIIDF`. You get `engineering-framework/` plus empty `repos/`, `product-knowledge/` and `source-material/` folders.
2. **Pull product knowledge** into its placeholder folder (it is its own repo; `git clone` refuses a non-empty folder, so initialise in place):
   ```
   cd AIIDF/product-knowledge
   git init -b main
   git remote add origin <knowledge-remote-url>
   git pull origin main
   git branch --set-upstream-to=origin/main main
   ```
   Also ignore the placeholder in this nested repo (Git Bash: `echo .gitkeep >> .git/info/exclude`; PowerShell: `Add-Content .git/info/exclude .gitkeep`). The AIIDF repo ignores everything in this folder, so nothing you pull shows up there.
   First product with no knowledge repo yet? Seed one from `tools/product-knowledge-starter/` (copy it, `git init`, commit, push to a new remote).
3. **Project code.** For each project: `git clone <project-remote-url> AIIDF/repos/<project>`. Each project stays its own repo and is never committed to AIIDF.
4. **GitHub MCP token.** Create a fine-grained, **read-only** personal access token. Set it as `GITHUB_MCP_TOKEN` in your shell environment (Claude Code does not read `.env` files for this).
5. **Launch.** `cd engineering-framework` then `claude`. Accept the trust dialog (until you do, `permissions.allow` rules are ignored). Approve the MCP servers when asked, then `/mcp` → atlassian → log in.
6. **Check it loaded.** `/memory` (CLAUDE.md and rules), `/permissions`, `/hooks`, `/mcp`, `/context all`.
7. **Personal settings.** Copy `.claude/settings.local.json.example` to `.claude/settings.local.json` (git-ignored) and replace `YOUR-PROJECT` with your `repos/` folder name. This pre-approves read-only `git -C ../repos/<project>` commands; without it Claude asks before each git command on a project. Optional `CLAUDE.local.md` (example in `tools/adoption-kit/`).

Smoke test: ask Claude to read a `.env` file and to run `rm -rf dist`; both must be blocked.
