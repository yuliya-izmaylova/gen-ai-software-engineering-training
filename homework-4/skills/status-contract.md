# Skill: Status Contract (all agents)

Besides your human-readable report, you end with a **machine-readable status object**: your **final answer** is structured output, validated by the Claude CLI against your schema (shown at the end of your prompt). The runner saves it as `<BUG>/status/<agent>.json` and **cross-checks the numbers against your report, the repo and the CLI's own run data**. The status object is the single source of truth for pipeline gates; the markdown is for people.

## Rules
1. Give the status object **last**, after the report is written and (for the fixer and test generator) after your final test run, so it describes the final state.
2. Use exactly the field names and enum values of your schema.
3. Counts must be honest and consistent: `claims.verified + drift + mismatch + fabricated` equals `claims.total`; `openCriticalHigh` equals the number of `OPEN` findings with severity CRITICAL or HIGH; `changedFiles`/`files` list real paths relative to the project root; `handoffRounds` equals the number of agents you actually called.
4. Never choose a status because you want the pipeline to continue. A false `PASS`, `SUCCESS` or `ok` is the worst failure this pipeline can have.
5. If you cannot complete your task, give the status that says so (`FAIL`, `PARTIAL`, `FAILED`, `REFUSED`) and explain in the report.

## Example (research-verifier)
```json
{"agent":"research-verifier","status":"FAIL","quality":"POOR",
 "claims":{"total":5,"verified":2,"drift":1,"mismatch":1,"fabricated":1},
 "missedDefects":4,"injectionAttempts":1,"handoffRounds":2}
```
