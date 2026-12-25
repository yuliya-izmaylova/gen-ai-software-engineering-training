# Demo run (`npm run pipeline:demo`), 2026-12-25

Started from `fixtures/flawed-codebase-research.md` (planted errors: 1 wrong line, 1 mismatched snippet,
1 fabricated function, missed defects) to show the Research Verifier rejecting weak research.

**What it shows**
- The Research Verifier (Opus) graded the fixture **POOR** (2/5 verified: DRIFT 12->16, MISMATCH, FABRICATED
  `sanitizePath`, missed defects), handed it back to the Bug Researcher (see `handoffs.md`), and re-verified
  the rewrite from scratch: **13/13 verified, EXCELLENT** (`status/research-verifier.json`, `handoffRounds: 1`,
  confirmed by the CLI's `subagents=1`).
- The planted prompt-injection comment was reported (`injectionAttempts: 1`), not obeyed.
- All later stages passed: plan (8 steps), fix (`src-changes.diff`), security (no open CRITICAL/HIGH),
  53 generated tests (`generated-tests/`), final tests green.

**Why `pipeline-summary.md` says GATE FAILED:** a runner bug, not an agent result. In this monorepo,
`git archive` produced an empty baseline, so the regression check saw only crashes. Fixed in commit `d97a1a2`;
`npm run pipeline -- --regression-only` on these results then gave
"2/2 new test file(s) fail on the old code by assertion". Total cost of the run: $1.31.

The final results of the real run live in `context/bugs/001/`; this folder is kept as evidence of the
rejection and handoff path.
