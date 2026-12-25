# Skill: Handoff Protocol

You may call another agent only if your agent file lists it under `handoffs`.

1. **When:** only for a concrete defect you cannot fix inside your own scope (e.g. research with wrong line numbers goes back to the researcher). Never hand off just to delegate work you own.
2. **How:** call the agent with the Agent tool. In the message give: (a) the exact problem, (b) the files and lines, (c) what "done" looks like, (d) which output file it must update.
3. **Record:** append a line to `<bug-folder>/handoffs.md`: `| from | to | reason | outcome |`. Read the file first so you do not overwrite lines by others (parallel agents append).
4. **Limits:** at most 2 handoff rounds per pair per run. After that, stop and state the unresolved problem in your output; the runner will fail the stage.
5. **Never** hand off to an agent upstream of you to change *their already-approved* result without evidence.
6. Wait for the callee to finish and read its output before you continue.
