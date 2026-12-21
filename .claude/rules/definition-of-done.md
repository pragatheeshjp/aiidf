# Definition of done
- Done means every acceptance criterion is met **and** you show evidence: quote the exact test, lint, typecheck and build commands you ran with their real results.
- Never write "all tests pass", "complete" or a coverage figure you did not just measure. If a check cannot run, it is DEGRADED (see `degraded-mode.md`), not passed.
- Compare against the ticket's risk level in `.claude/config/gates.json` and list each gate as met, unmet or not yet run.
- Do not weaken, skip or delete a test to get green. Fix the cause or ask.
- AI review and AI-written tests do not replace CI or the human reviewers the risk level requires.
