# Pipeline summary - bug 001

**Result:** PASSED  
**Total cost:** $1.251

| Stage | Model | Seconds | Cost (USD) | Subagents | Result |
|---|---|---|---|---|---|
| bug-researcher | sonnet | 28 | 0.069 | 0 | ok |
| research-verifier | opus | 113 | 0.399 | 0 | ok |
| bug-planner | sonnet | 41 | 0.118 | 0 | ok |
| bug-fixer | sonnet | 32 | 0.126 | 0 | ok |
| security-verifier | opus | 63 | 0.223 | 0 | ok |
| unit-test-generator | haiku | 143 | 0.032 | 0 | ok |
| bug-fixer | sonnet | 12 | 0.056 | 0 | ok |
| security-verifier | opus | 43 | 0.212 | 0 | ok |
| unit-test-generator | haiku | 53 | 0.015 | 0 | ok |

Test sandbox: os

## Gates
- research: GOOD; 15/15 verified, 0 drift, 0 mismatch, 0 fabricated, 1 missed; handoffs to researcher: 0
- fix: fixer SUCCESS, 2 file(s) changed
- review cycle 1: security top open = HIGH, open critical/high = 1, injection attempts reported = 1; tests: 49 added, FIRST ok; src untouched; scope ok
- security remediation 1: fixer SUCCESS, 1 file(s) changed
- review cycle 2: security top open = LOW, open critical/high = 0, injection attempts reported = 1; tests: 59 added, FIRST ok; src untouched; scope ok
- final tests: pass
- regression check: 3/3 new test file(s) fail on the old code by assertion

## Files changed
```
A  docs/demo-run/README.md
A  docs/demo-run/fix-summary.md
A  docs/demo-run/generated-tests/cart.test.js
A  docs/demo-run/generated-tests/server.test.js
A  docs/demo-run/handoffs.md
A  docs/demo-run/implementation-plan.md
A  docs/demo-run/pipeline-summary.md
A  docs/demo-run/research/codebase-research.md
A  docs/demo-run/research/verified-research.md
A  docs/demo-run/security-report.md
A  docs/demo-run/src-changes.diff
A  docs/demo-run/status/bug-fixer.json
A  docs/demo-run/status/bug-planner.json
A  docs/demo-run/status/research-verifier.json
A  docs/demo-run/status/security-verifier.json
A  docs/demo-run/status/unit-test-generator.json
A  docs/demo-run/test-report.md
 M src/cart.js
 M src/server.js
?? context/bugs/001/fix-summary.md
?? context/bugs/001/implementation-plan.md
?? context/bugs/001/research/
?? context/bugs/001/security-report.md
?? context/bugs/001/status/
?? context/bugs/001/test-report.md
?? tests/cart.test.js
?? tests/server.security.test.js
?? tests/server.test.js
```
