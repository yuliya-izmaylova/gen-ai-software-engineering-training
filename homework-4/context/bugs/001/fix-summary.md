**Overall Status:** SUCCESS

## Changes Made
All steps were applied as written in the plan. `node scripts/safe-test.js` was run after each step: 2 tests, 2 pass, 0 fail.

1. **Step 1 (D-1)**, `src/cart.js:8`. Before: `for (let i = 1; ...`. After: `for (let i = 0; ...`. Test: green.
2. **Step 2 (D-2, D-4)**, `src/cart.js:16`. Before: `return total - total * percent;`. After: `return Math.round((total - (total * percent) / 100) * 100) / 100;`. Test: green.
3. **Step 3 (D-3)**, `src/cart.js:22`. Added `if (!(units > 0)) return 0;` before the division. Test: green.
4. **Step 4 (D-5d)**, `src/server.js` (`/cart/total` handler). Added `validItem` and a 400 `Invalid request` response for a bad `items` array or a bad `discountPercent`. Test: green.
5. **Step 5 (D-5b, D-5c)**, `src/server.js`. Added `const crypto = require('node:crypto')`. `ADMIN_TOKEN` now comes from `process.env.ADMIN_TOKEN`. The token check is now a length check followed by `crypto.timingSafeEqual`, and it fails closed when the token is unset. Test: green.
6. **Step 6 (D-5a, A1, A3)**, `src/server.js` (`/admin/export`). Added validation of `file`, a `path.resolve` check against `EXPORT_DIR + path.sep`, and a generic `Not found` 404 body. Test: green.
7. **Step 7 (A2)**, `src/server.js` (`readBody`). Added `req.on('error', reject)` and a 1 MiB body limit. Test: green.
8. **Step 8 (M-1)**, `src/server.js` (top of the request handler). `new URL` is now wrapped in try/catch and returns 400 on failure. Test: green.

## Deviations from plan
None. Plan line numbers shifted slightly as edits accumulated. The "before" code matched in every step.

## Manual Verification
- `ADMIN_TOKEN=secret PORT=3000 node src/server.js`
- `curl -s -X POST localhost:3000/cart/total -d '{"items":[{"price":10,"quantity":2}],"discountPercent":10}'` should return `{"total":18}`.
- `curl -s -X POST localhost:3000/cart/total -d '{"items":[{"price":10,"quantity":-5}]}'` should return 400.
- `curl -s -H 'x-admin-token: secret' 'localhost:3000/admin/export?file=../src/server.js'` should return 400.
- `curl -s 'localhost:3000/admin/export?file=a'` should return 401.
- `curl -s --path-as-is 'localhost:3000//'` should return 400, and the server should keep running.

The new behaviour is not covered by the existing tests, which only cover the baseline cases. The curl checks above were not run.

## Changed files
- src/cart.js
- src/server.js

## References
- context/bugs/001/implementation-plan.md
- src/cart.js
- src/server.js

## Repair
Applied the OPEN HIGH finding SEC-1 from `security-report.md`. SEC-2 (LOW) and SEC-3 (INFO) were not applied, as instructed.

- **SEC-1**, `src/server.js:69-71`. Before: `supplied.length === ADMIN_TOKEN.length && crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(ADMIN_TOKEN))`. After: a `digest` helper (sha256) is added, and the check is `crypto.timingSafeEqual(digest(supplied), digest(ADMIN_TOKEN))`. Both buffers are always 32 bytes, so the call cannot throw.
- Test: `node scripts/safe-test.js` gave 51 tests, 51 pass, 0 fail.
- Not applied: the optional "defence in depth" try/catch around the whole handler. The report presents it as an extra, and the plan does not list it.

Manual check: send `x-admin-token` with the byte `0xE9` repeated to the length of the token. The server should return 401 and keep running. Not run.

Changed files (repair): src/server.js
