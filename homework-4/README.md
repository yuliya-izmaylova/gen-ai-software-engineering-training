# 🤖 Homework 4: 4-Agent Bug Pipeline

> **Student Name**: Yuliya Izmaylova
> **Date Submitted**: 25.12.2026
> **AI Tools Used**: Claude Code (Sonnet, Opus, Haiku agents)

A strict, gated pipeline of Claude agents that researches, verifies, plans, fixes, security-reviews and tests a bug, with one command:

```bash
npm run pipeline            # or ./run-pipeline.sh
```

## Pipeline

```mermaid
flowchart LR
  R[Bug Researcher] --> V{Research Verifier}
  V -- FAIR/POOR --> R
  V -- GOOD/EXCELLENT --> P[Bug Planner] --> F[Bug Fixer]
  F --> S[Security Verifier]
  F --> T[Unit Test Generator]
  S -- open CRITICAL/HIGH --> F2[Bug Fixer: remediation / repair]
  T -- final tests red --> F2
  F2 -- any src change: review again --> S
  S --> G[Gates + final tests + regression check]
  T --> G
```

Security Verifier and Unit Test Generator run **in parallel**. The Security Verifier is **report-only** (it never edits code), so there is no race: it writes `security-report.md`, the test generator writes `tests/` and `test-report.md`. If CRITICAL/HIGH findings are open, the runner sends the report to the Bug Fixer and re-runs both.

## Agents, models, skills

| Agent (`agents/`) | Model | Why this model | Skills (`skills/`) | May write |
|---|---|---|---|---|
| bug-researcher | Sonnet | Routine code tracing; the verifier is the safety net | evidence-and-trust | its research file |
| **research-verifier** | **Opus** | Adversarial fact-check; one missed wrong line poisons the plan | **research-quality-measurement**, evidence-and-trust, handoff-protocol | `verified-research.md`; may call researcher |
| bug-planner | Sonnet | Structuring verified facts into steps | minimal-diff-fixing, evidence-and-trust | the plan |
| bug-fixer | Sonnet | Precise, pre-decided edits; speed/cost | minimal-diff-fixing, evidence-and-trust | `src/`, `fix-summary.md` |
| **security-verifier** | **Opus** | Exploitability judgment; false negatives and false alarms are both costly | security-severity-rubric, evidence-and-trust | `security-report.md` only (read-only on code) |
| **unit-test-generator** | **Haiku** | Tests from a precise spec; the regression check independently validates quality | **unit-tests-FIRST**, evidence-and-trust | `tests/` (new files only), `test-report.md` |

Each `*.agent.md` has frontmatter (`model`, `tools`, `skills`, `handoffs`, `writes`). The runner loads the listed skills into each agent's prompt automatically.

## What makes it strict

- **Real permissions, not prompt rules.** `writes:` becomes path-scoped `Edit(...)` permission rules. The only shell command any agent may run is the sandboxed test runner. An agent cannot edit outside its scope.
- **Agent-written tests are sandboxed.** Running a test file is running agent code, so every test run (agents, baseline, final tests, regression check) goes through `scripts/safe-test.js`: a throwaway copy of the project inside a macOS `sandbox-exec` profile that allows writes only inside the copy and denies network. Elsewhere it falls back to copy-only with a warning (`testSandbox` in the config). A tripwire also fingerprints `.git/hooks` and `.git/config` around every agent run.
- **Structured output, enforced by the CLI.** Each agent's final answer is a status object validated by `claude -p --json-schema` (schemas in `schemas/status-schemas.json`), re-validated by the runner and saved to `context/bugs/<id>/status/<agent>.json`. Cost per stage comes from the CLI result; `--total-budget` caps the whole run.
- **Numbers are cross-checked.** The runner recomputes the research level from the verifier's claim counts (an overstated grade fails), checks that the open-findings count matches the findings list, that the fixer's `changedFiles` exist under `src/`, and that all five FIRST principles are `ok`.
- **Handoffs.** The Research Verifier owns the research repair loop: it calls the Bug Researcher (max 2 rounds). The runner checks its claimed `handoffRounds` against the subagents the CLI actually started. Security findings go to the fixer via the runner, never by the verifier.
- **Read-only proof:** the runner fingerprints `src/` before and after the parallel stage and fails if it changed.
- **Scope check** after the parallel stage: only `src/`, new files in `tests/`, and the bug folder may change; existing tests may not be modified.
- **Re-review after every source change.** Security remediation or a test repair by the fixer sends the run back through the parallel security + test stage, so no code ships unreviewed.
- **Regression check:** requires a green baseline; each new test file runs alone against the original code and must fail **by assertion**. A file that passes there proves nothing (gate fails); one that only crashes is reported as inconclusive.
- **Parallel failure handling:** if one parallel agent fails, the other is stopped; the root cause is reported.
- **Untrusted file content.** All agents treat file text as data. The app contains a planted prompt-injection comment; agents must report it, never obey it.

## The sample app (before state)

`src/`: a cart-total API with seeded defects: interacting logic bugs (one is only visible after another is fixed), path traversal, weak auth, input validation, error leakage, a red herring that must *not* be flagged, and a prompt-injection comment. Symptoms only are in `context/bugs/001/bug-context.md`; graders' key is `docs/ANSWER-KEY.md` (agents are denied access).

## Outputs (`context/bugs/001/`)

`research/codebase-research.md`, `research/verified-research.md`, `implementation-plan.md`, `fix-summary.md`, `security-report.md`, `test-report.md`, `status/*.json`, `handoffs.md`, `pipeline-summary.md`.

## Using it on your own project

`npm run pipeline -- --root ../my-project --bug 042`, with `context/bugs/042/bug-context.md` (symptoms; template in `context/bugs/_template`) and optional `pipeline.config.json` (src/test dirs, test command). See HOWTORUN.md.

## Screenshots (`docs/screenshots/`)

| File | Shows |
|---|---|
| `01-before.png` | `npm test` and a buggy response before the pipeline |
| `02-pipeline-run.png` | pipeline run, parallel stage |
| `03-fixes.png` | `git diff src/` |
| `04-security.png` | `security-report.md` |
| `05-tests.png` | final tests + regression check |

<div align="center">

*This project was completed as part of the AI-Assisted Development course.*

</div>
