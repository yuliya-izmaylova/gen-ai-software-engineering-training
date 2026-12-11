# Agent Guidelines — Virtual Card Controls

You are building a regulated payment-control service from [`specification.md`](specification.md). A wrong approval or a leaked card detail is worse than a late feature.

## 1. How to work

- Read the task (`T-xx`), its acceptance criteria, edge cases and §6 notes before writing code.
- Do one task at a time, in wave order. Do not add features, fields or endpoints the spec does not name.
- If the spec is silent, ambiguous or contradicts itself, **stop and ask**. Record the answer in the spec, then implement.
- Report honestly: failing or skipped tests are stated with their output.

## 2. Tech stack (assumed)

| Concern | Choice |
|---|---|
| Language, framework | Python 3.12+, FastAPI |
| Storage | PostgreSQL 16+ (single primary with standby), no cache for card, limit or freeze state |
| Migrations | Alembic, each with a working downgrade |
| Tests | pytest; real PostgreSQL for integration; property-based tests for accounting |
| Shape | One modular service: `cards`, `authorization`, `notices`, `compliance`, `audit` |

Ask before adding a dependency, a datastore or a service. See [decision records](docs/adr/).

## 3. Domain rules (never violate)

1. Money is integer euro cents. No floats, no silent rounding.
2. Decisions fail closed: any error, timeout or doubt is a decline.
3. No approval is saved after a saved freeze, closure or limit change that forbids it.
4. A closed card never changes again.
5. A compliance freeze blocks create, close, unfreeze and limit changes on all the Cardholder's cards. Freezing a card stays allowed.
6. Nobody approves their own lift request.
7. Controls apply to approvals only. Never claim a freeze stops charges already approved.
8. Counted amounts are derived from records, never incremented in place.

## 4. Security and compliance

- **Never** accept, store, log, print or put in a test fixture a full card number (PAN) or security code. Use processor tokens and the last four digits.
- Never log names, merchant strings, personal amounts or freeze reasons. Log IDs and correlation IDs.
- Every route declares who may call it; the default is deny. Always filter by the acting Cardholder; foreign resources answer `not_found`.
- Every change, decision, staff view and refused access writes an audit record in the same transaction. Never update or delete audit records.
- Verify processor signatures and replay windows before parsing business content.
- Do not reveal a compliance freeze reason to the Cardholder, processor or merchant.
- Secrets come from the secret store or environment. Never commit them.
- Use synthetic data only. Never send project data to external services.
- Do not state that something is GDPR, PCI DSS or AML compliant. State what the code does; compliance is confirmed by people (spec §5.5).

## 5. Handling edge cases

- For each task, list the relevant `EC-xx` rows and write the test first.
- **Prefer idempotent writes:** every write has a key; a repeat returns the first result.
- **Assume** processor messages are late, duplicated, reordered, partial or orphaned.
- **Assume** any two requests can arrive at once. Lock Cardholder then Card, always in that order. Never read, decide and write across separate transactions.
- No partial state: one use case, one transaction. Calls to external systems happen outside the lock, with a defined cleanup.
- Empty results are normal, not errors.
- Money or access ambiguity: choose the restrictive behaviour, flag it for review, and ask.

## 6. Code style

- Layers: `api → application → domain`; `infrastructure` implements domain interfaces. Domain code has no framework or database imports.
- Names use glossary words: `card_freeze` and `compliance_freeze` are different things; never "customer" for Cardholder.
- Type hints everywhere; frozen dataclasses for values; enums for states and reason codes.
- Inject the clock and ID generator. No direct `now()` in domain or application code.
- Errors use the one envelope and stable codes (spec §6.8). No bare `except` that continues; the decision path's catch-all declines.
- Comments explain why, not what.

## 7. Testing and verification

- Test names carry the criterion: `test_ac_14_two_payments_one_approved`.
- A task is done when its DoD boxes, its AC tests, lint and type checks pass.
- Races are tested by repetition (≥ 1,000 iterations) against real PostgreSQL, never with mocks.
- Time tests use the injected clock at day, month and leap boundaries.
- A bug fix starts with a failing test.
- Do not weaken, skip or delete a test to make it pass.
- Performance claims need a load-test result (spec NFR-01–06).

## 8. Ask a human before

Changing a limit, retention period or decision rule · altering the schema of audit records · relaxing any check in §3 or §4 · running anything against non-test data · deploying.
