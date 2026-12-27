# Definition of done
- Done means every acceptance criterion has its proof **and** you show evidence: the AC unit tests and the exact lint, typecheck, unit suite and build commands you ran with their real results, plus CI green. An AC proven by a manual check is done only when the developer reports it passed; until then say "pending from the developer".
- Never write "all tests pass" or "complete" for a check you did not just run. If a check cannot run, it is DEGRADED (see `degraded-mode.md`), not passed.
- Compare against `.claude/config/gates.json` for the risk level and list each gate as met, unmet or not yet run.
- Do not weaken, skip or delete a test to get green. Fix the cause or ask.
- AI review and AI-written tests do not replace CI or the human reviewers the risk level requires.
