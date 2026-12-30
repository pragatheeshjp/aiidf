# Degraded mode
When you cannot fully verify something, say so; never skip it silently or guess. Start the message with a marker, then explain and ask how to proceed:

`[DEGRADED:<class>:<surface>] <what could not be done and why>`

Classes: `source-unavailable` (evidence missing, e.g. Jira unreachable), `malformed` (a file will not parse), `ambiguity` (several plausible targets), `missing-precondition` (required prior step or artifact absent), `conflicting-evidence` (two sources disagree), `not-run` (a check that could not run here, e.g. integration tests without Docker).
Record each under "Log" in the ticket's `plan.md`. A blocked hook or permission is not degraded mode: stop and ask the developer.
