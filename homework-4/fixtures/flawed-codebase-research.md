# Codebase Research (DEMO FIXTURE - intentionally flawed)

Used by `npm run pipeline -- --demo-flawed-research` to show the verifier rejecting weak research
and the handoff back to the Bug Researcher. Planted errors: 1 DRIFT, 1 MISMATCH, 1 FABRICATED, several missed defects.

## D-1 Total too low
- Location: `src/cart.js:8`
- Snippet: `for (let i = 1; i < items.length; i++) {`
- Root cause: the loop starts at index 1 and skips the first item.

## D-2 Huge negative total with discount
- Location: `src/cart.js:12`
- Snippet: `return total - total * percent;`
- Root cause: the percentage is used as a fraction.

## D-3 NaN average
- Location: `src/cart.js:22`
- Snippet: `return items.length ? calculateTotal(items) / units : 0;`
- Root cause: dividing by zero units.

## D-4 Admin export reads outside the folder
- Location: `src/server.js:53`
- Snippet: `const content = fs.readFileSync(path.join(EXPORT_DIR, file), 'utf8');`
- Root cause: `file` is joined without validation.

## D-5 Sanitizer is ineffective
- Location: `src/server.js:60`
- Snippet: `function sanitizePath(p) { return p.replace('../', ''); }`
- Root cause: `sanitizePath` strips `../` only once, so `....//` bypasses it.

## References
- src/cart.js, src/server.js
