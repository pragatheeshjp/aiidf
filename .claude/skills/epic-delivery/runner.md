# Epic runner (after the plan approval)

The story loop (part B) runs in a chain of fresh headless sessions so no session's context grows past the limits in `framework-config.json` (`context`). This interactive session only starts the runner, relays questions and does the wrap-up; it stays small.

1. **Brief** (optional): standing instructions the developer gave for this epic that the fresh sessions must also follow (for example a test brief's decisions) go in `artifacts/<EPIC>/runner/brief.md`, short, in the developer's words or a pointer to their file. Every runner session reads it first.
2. **Start** it in the background (Bash with `run_in_background`):
   `node .claude/scripts/eng-epic-run.mjs <EPIC>`
   Tell the developer: *"Stories are running in fresh sessions. I'll tell you when it needs you or when every story has passed. Progress: `artifacts/<EPIC>/runner/runner.log`."* Then end your turn; do not poll.
3. **When it ends,** read the last lines of its output (one line per session, then `RUNNER-END <status>: <detail>`) and act on the status:
   - `all-passed`: show the session lines (stories, peak context, cost), then run part C (wrap-up) here.
   - `question`: show `artifacts/<EPIC>/runner/question.md` to the developer with your recommendation and wait. For a story at the round limit they type `retry <STORY>`. Append their answer to `artifacts/<EPIC>/runner/answers.md` (`## <date> <story>`, the question in one line, the answer verbatim), delete `question.md`, and start the runner again (step 2).
   - `approval`: a story plan changed (`story-replan`). Show the change; the developer types **approve**; start the runner again (step 2).
   - `no-progress`, `error`, `session-limit`: show the detail, the last session's result (`artifacts/<EPIC>/runner/session-<n>.json`) and any denied commands, and ask how to proceed. Never change permissions or limits yourself.
   - `busy`: another runner is active for this epic; wait for its end.
4. **Never** run the story loop in this session while a runner is active, and never edit `answers.md` with anything but the developer's own answers.

What a runner session does: it resumes from `eng-state status`, reads `brief.md` and `answers.md`, continues a story in progress from the working tree, parks a blocked story (notes in `parked.md`) and goes on with stories that do not need it, writes `question.md` and stops when nothing can go on without the developer, and ends when the context guard says so (soft limit after a story passed, hard limit anywhere) or when every story has passed. It never does the wrap-up.

**No runner** (the developer asks, or there is no CLI, such as some desktop setups): run part B in this session; `/clear` points as in part B.
