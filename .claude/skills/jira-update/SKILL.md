---
name: jira-update
description: Add a comment to a Jira issue or move it to another status through the Atlassian MCP server, only after the developer approves the exact text or transition. Use when a command says to report progress to Jira.
---

# jira-update

Jira is only **read, commented on and moved between statuses**. Never create, edit, link, log work on or delete an issue: `jira-guard.mjs` blocks it on every Atlassian server. A split stays in `artifacts/` (part keys `KEY.1`). Jira writes are never automatic. Always follow this order:
1. **Draft** into `artifacts/<KEY>/jira-draft.md` (the ticket cannot be closed without it; an epic has one draft, `artifacts/<EPIC>/jira-draft.md`, with a section for the epic and one per story, written at the wrap-up): the exact comment text, or the exact transition (current status → target status). A manual check gets the comment: *"Manual test pending: <AC> needs an <end-to-end/integration> test and will be tested manually. Steps: ... Expected: ... Status: pending from the developer."* For a transition, first list the transitions Jira allows for this issue (`listJiraIssueTransitions`) and choose only from that list.
2. **Show** the draft to the developer and ask for approval in chat. Do nothing else until they approve. If they edit it, show it again.
3. **Call** the write tool (`addCommentToJiraIssue` or `addOrEditJiraIssueComment`, `transitionJiraIssue`; or `executeWrite` with that operation name if the server uses discover/execute). The tool call triggers a permission prompt; that is a second, deliberate gate. If it is declined, stop.
4. **Record** what was written (issue key, comment gist or transition, time) under "Log" in `artifacts/<KEY>/plan.md` (quick tickets: in the PR description).

Rules: never move an issue to Done/Closed/Released (humans do that); never edit any field, the description or acceptance criteria; never include secrets, internal URLs or personal data in a comment. If Jira is unavailable, output `[DEGRADED:source-unavailable:skill.jira-update]` and leave the draft in `artifacts/<KEY>/jira-draft.md` for the developer to post.
