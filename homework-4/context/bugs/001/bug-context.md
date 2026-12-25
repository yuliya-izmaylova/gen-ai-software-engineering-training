# Bug Context 001: Cart API

App in `src/` (Node.js, no dependencies). Test: `npm test`. Run: `npm start`.

## Reports from users and the security team
1. "The cart total looks too low. A single-item cart seems to give 0."
2. "Applying a 10% discount makes the total hugely negative."
3. "The average-price endpoint helper returns NaN for some carts."
4. "Totals sometimes show ugly values like 53.973."
5. Security team: "The admin export endpoint can reach files it shouldn't, the auth looks weak,
   and the API accepts carts that don't make business sense (a customer could end up being paid)."

## Constraints
- Do not change the public function names or the HTTP routes.
- Money is in currency units with 2 decimals.
- `npm test` must stay green.
