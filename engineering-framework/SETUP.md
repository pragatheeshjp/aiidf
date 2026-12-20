# First-time setup

Prerequisites: Claude Code, Node.js (hooks are Node scripts), Git (on Windows, Git Bash: hooks run through it), `gh` optional.

1. **Get the folders.** Clone the AIIDF repo (command in the top README). It contains `engineering-framework/` and `product-knowledge/`; the `repos/` and `source-material/` folders come with the clone, and you add your project repos and raw inputs locally.
2. **Project code.** Clone or create each project under `repos/<project>/`.
3. **GitHub MCP token.** Create a fine-grained, **read-only** personal access token. Set it as `GITHUB_MCP_TOKEN` in your shell environment (Claude Code does not read `.env` files for this).
4. **Launch.** `cd engineering-framework` then `claude`. Accept the trust dialog (until you do, `permissions.allow` rules are ignored). Approve the MCP servers when asked, then `/mcp` → atlassian → log in.
5. **Check it loaded.** `/memory` (CLAUDE.md and rules), `/permissions`, `/hooks`, `/mcp`, `/context all`.
6. **Personal settings.** Copy `.claude/settings.local.json.example` to `.claude/settings.local.json` (git-ignored) and replace `YOUR-PROJECT` with your `repos/` folder name. This pre-approves read-only `git -C ../repos/<project>` commands; without it Claude asks before each git command on a project. Optional `CLAUDE.local.md` (example in `tools/adoption-kit/`).

Smoke test: ask Claude to read a `.env` file and to run `rm -rf dist`; both must be blocked.
