# Claude Code rules — Virtual Card Controls

Project rules: @../agents.md
Source of truth: `specification.md`. Read the referenced section when a task needs it.

## Defaults for FinTech-sensitive work

| Topic | Do | Avoid |
|---|---|---|
| Money | `Money(cents: int)` | `float`, `round()`, bare `Decimal` in domain signatures |
| Decisions | Return a decline with a reason code on any failure | Default approve, swallowing errors |
| Writes | Idempotency key plus one transaction with audit | Fire-and-forget, audit after commit |
| Concurrency | Row locks in order Cardholder → Card | In-process locks, read-then-write across transactions |
| State | Read from the primary database | Caching card, limit or freeze state |
| Logging | IDs and correlation ID | PAN, CVV, names, merchants, reasons |
| Access | Deny by default, filter by owner | Trusting IDs from the request |
| Test data | Synthetic tokens and `last4` | Real or realistic full card numbers |

## Naming

- Modules and files: `snake_case`; classes: `PascalCase`; reason and error codes: `snake_case` strings from an enum.
- Use cases are verbs: `freeze_card`, `approve_lift`.
- Money fields end in `_cents`; timestamps end in `_at` and are UTC.
- Use glossary terms: Cardholder, card freeze, compliance freeze, authorization, processor notice, open hold.

## Patterns

- Pure domain function decides; application layer loads, locks, calls it, persists and audits.
- Every route has an explicit auth dependency.
- Every migration has a downgrade.

## Working habits

- Name the task ID (`T-xx`) and acceptance criteria you are implementing.
- Write the failing test first.
- Make the smallest change that satisfies the task; no drive-by refactoring.
- Ask before adding dependencies, changing the schema outside the task, or running anything destructive.
- Do not commit or push unless asked.
