# How to run

**Requirements:** Node.js 20+, git, the `claude` CLI logged in. No `npm install` (zero dependencies).

## The app
```bash
npm start                      # http://localhost:3000
npm test                       # node:test
curl -s -X POST localhost:3000/cart/total -H 'content-type: application/json' \
  -d '{"items":[{"price":10,"quantity":2}],"discountPercent":10}'
```
Before the pipeline: total is wrong (BUG). After: `{"total":18}`.

## The pipeline
```bash
git add -A && git commit -m "before"   # the committed src/tests are the baseline
npm run pipeline:check                 # dry run: agents, models, write scopes
npm run pipeline                       # the real run (live model calls, costs money)
npm run pipeline:demo                  # starts from intentionally flawed research: shows rejection + handoff
npm run pipeline -- --budget 2 --total-budget 15   # cap spend per agent / per run in USD
```
Flags: `--bug <id>`, `--root <path>`, `--no-regression-check`, `--demo-flawed-research`, `--budget`, `--total-budget`, `--dry-run`.
Exit codes: `0` ok, `1` stage failed, `2` quality gate failed. Logs: `.pipeline/logs/`. Result: `context/bugs/<id>/pipeline-summary.md`.

The runner refuses to start if `src/` or `tests/` have uncommitted changes or the baseline tests fail, and deletes the previous run's outputs.

## Use on another project
1. In that repo: `context/bugs/<id>/bug-context.md` (symptoms only; see `context/bugs/_template`). Commit everything.
2. Optional `pipeline.config.json`: `srcDirs`, `testDirs`, `testCommand`, `testFileCommand` (runs one test file, `{file}` placeholder), `assertionPattern`, `bugsDir`, `maxSecurityRounds`, `maxRepairRounds`, `requireGreenBaseline`, `regressionCheck`, `maxTotalUsd`, `testSandbox` (`auto` | `os` | `copy` | `off`; `os` = macOS sandbox-exec, the default where available).

**Test sandbox:** on macOS, tests (including the ones agents write) run in a temp copy with writes outside the copy and network denied. On Linux/Windows the runner falls back to copy-only and warns; for full isolation run the pipeline inside a container. Tests that need network or write outside their folder will fail by design.

Run the sandboxed tests yourself: `node scripts/safe-test.js` (suite) or `node scripts/safe-test.js tests/cart.baseline.test.js` (one file).
3. `npm run pipeline -- --root /path/to/project --bug <id>`.

## Screenshots to take
1. Before the run: `npm test` and the wrong curl output.
2. During: the console while the two parallel agents run.
3. After: `git diff src/`, `security-report.md`, final test + regression-check lines.
