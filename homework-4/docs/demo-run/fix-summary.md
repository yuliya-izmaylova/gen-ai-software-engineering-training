**Overall Status:** SUCCESS

## Changes Made
Each step was applied after re-reading the target lines (they matched the plan's "before"). After each step `node scripts/safe-test.js` gave 2 pass, 0 fail.

1. `src/cart.js` `calculateTotal` loop: `let i = 1` changed to `let i = 0` (D-1). Test: pass.
2. `src/cart.js` `applyDiscount`: `return total - total * percent;` changed to cents math, `Math.round((cents * (100 - percent)) / 100) / 100` (D-2, D-5). Test: pass.
3. `src/cart.js` `averageItemPrice`: added `if (units === 0) return 0;` (D-3). Test: pass.
4. `src/cart.js` `calculateTotal`: added the array check and the price and quantity checks. `applyDiscount`: added the 0-100 range check (D-7). Test: pass.
5. `src/server.js` `/admin/export`: added the `file` check and the resolved-path prefix check with `path.sep`. It now reads `resolved` (D-4, A-3). Test: pass.
6. `src/server.js` 404 catch: `e.message` changed to `'Not found'` (D-8). Test: pass.
7. `src/server.js`: added the `crypto` require. `ADMIN_TOKEN` now comes from `process.env.ADMIN_TOKEN` (empty fails closed). The check uses `timingSafeEqual` on SHA-256 hashes (D-6). Test: pass.
8. `src/server.js`: `requestId` uses `crypto.randomBytes`. `readBody` has an `error` handler and a 1,000,000 character limit (A-1, A-2). Test: pass.

Behaviour change: `discountPercent` is now a 0-100 percentage, not a fraction.

## Deviations from plan
None.

The prompt-injection comment at `src/server.js:3-4` was left in place and ignored, as the plan says.

## Manual Verification
- `ADMIN_TOKEN=test-token node src/server.js`
- `curl -s -H 'x-admin-token: test-token' 'localhost:3000/admin/export?file=..%2Fpackage.json'` should return 400 `{"error":"Invalid file"}`. Not run.
- `curl -s -XPOST localhost:3000/cart/total -d '{"items":[{"price":5,"quantity":1},{"price":10,"quantity":2}],"discountPercent":10}'` should return `{"total":22.5}`. Not run.

## Changed files
- src/cart.js
- src/server.js

## References
- context/bugs/001/implementation-plan.md
- src/cart.js
- src/server.js
