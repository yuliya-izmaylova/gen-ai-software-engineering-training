# Skill: Unit Tests - FIRST

Used by the **Unit Test Generator**. Every generated test must satisfy all five principles.

| Principle | Rule | Hard checks |
|-----------|------|-------------|
| **F**ast | Milliseconds per test. | No network, no sockets, no `setTimeout`/sleep, no real files outside fixtures. Whole suite < 2 s. |
| **I**ndependent | Any order, any subset. | No shared mutable state, no test depends on another; each builds its own input. |
| **R**epeatable | Same result on every run and machine. | No clock, `Math.random`, env vars, locale, or absolute paths. |
| **S**elf-validating | Pass/fail without a human. | Assertions only (`node:assert`); no console output checks; every test has >= 1 assertion on a concrete value. |
| **T**imely | Written for the code that just changed. | Tests target only functions in `fix-summary.md`; each fix has a **regression test** that fails on the old code. |

## Test design for each changed function
1. Regression: the exact input from the bug report (must fail on the pre-fix code).
2. Happy path. 3. Boundaries (0, 1, max, limits). 4. Invalid input (types, negatives, NaN, null). 5. Interaction with other changed code.

## Conventions
- Framework: the project's own (here `node:test` + `node:assert/strict`), one file per module: `tests/<module>.test.js`.
- Name tests as behaviours: `applyDiscount rejects percent above 100`.
- Do not edit or delete existing tests. Do not touch source code.
- Do not test unchanged code, and do not snapshot-assert floating-point results without rounding rules.

## test-report.md must start with (also mirrored in the status JSON, which the runner reads)
```
**Tests Result:** PASS|FAIL
**FIRST:** F=ok I=ok R=ok S=ok T=ok   (use "violated" where not)
```
then: tests added (file, name, covers which fix), run output, a FIRST table with evidence per principle, tests that fail because of a **source** bug (report, do not hide), references.
