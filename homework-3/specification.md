# Virtual Card Controls — Specification

> Ingest this file, implement the Low-Level Tasks (§9) in order, and produce a system that satisfies the High-Level (§1) and Mid-Level (§3) Objectives. Follow [`agents.md`](agents.md). Where this file is silent, stop and ask; do not guess.

**Status:** draft for coursework. No code exists. All numeric targets are **assumed**, not measured.

**ID scheme:** `MO` mid-level objective · `AC` acceptance criterion · `NFR` non-functional requirement · `EC` edge case · `V` verification activity · `T` low-level task. §10 traces them together.

**Supporting documents** (background, not required to implement): [idea brief](docs/idea-brief.md) · [product spec](docs/features/virtual-card-controls/spec.md) · [architecture map](docs/architecture-map.md) · [decision records](docs/adr/) · [roadmap](docs/roadmap.md). If they differ from this file, this file wins.

---

## 1. High-Level Objective

Let consumers control what their virtual cards may spend, enforce those controls on every payment decision, and let compliance officers stop and reconstruct a Cardholder's activity.

**Scope boundary:** the system decides approve or decline and keeps the record; it does not issue cards, move money, or handle disputes.

### 1.1 Non-goals

| Excluded | Reason |
|---|---|
| Card issuing, card numbers, security codes | Done by the issuer or processor; keeps this system from holding them |
| Money movement, settlement, disputes | Only the processor's reports are recorded |
| Business and employee cards, card replacement | Extra roles and flows |
| Currency conversion | EUR only |
| Guaranteeing final charges stay within a limit | Some charges arrive without, or above, an approval and cannot be blocked |
| User interface and authentication | Screens are out; identity comes from an existing identity provider |

### 1.2 Stakeholders and actors

| Actor | Needs | May do |
|---|---|---|
| Cardholder (consumer) | Control and visibility | Manage own cards, view own history |
| Compliance officer | Stop and investigate | View masked data with a reason, place and lift compliance freezes |
| Card processor (system) | A timely answer | Request decisions, send notices |
| Operations (internal) | Keep it running | Monitor, run reconciliation; no access to card actions |
| Auditor (internal or external) | Evidence | Reads exported audit records through a compliance officer |

## 2. Glossary

| Term | Meaning |
|---|---|
| Virtual card | A card with no physical form, controlled by its Cardholder. The system never holds its full number. |
| Open card | Any card that is not closed, frozen or not. |
| Card freeze | The Cardholder's reversible stop on one card. |
| Compliance freeze | An officer's stop on all of a Cardholder's cards, lifted only with a second officer. |
| Closed card | Permanently ended. Approves nothing again. |
| Authorization | One payment request and its approve or decline decision. Not the final charge. |
| Processor notice | A later report of a capture, reversal, expiry or refund. |
| Spending limit | A cap on what may be approved: per payment, per day, per month. |
| Open hold | Approved money not yet charged or released. |
| Counted amount | Captured charges plus open holds, minus refunds that restore a limit. |
| Available limit | The lower of (daily limit − counted today) and (monthly limit − counted this month), never below zero. |

## 3. Mid-Level Objectives

Each objective is stated as an observable change in the world.

| ID | Objective: when this succeeds… | Acceptance criteria | Verified by |
|---|---|---|---|
| **MO-1** | a Cardholder can create, freeze, unfreeze and close their own cards, and the change governs the next decision | AC-01–04, 08, 09 | V-1, V-2, V-4 |
| **MO-2** | a Cardholder's limits bound every approval, including simultaneous ones | AC-05–07, 14, 26 | V-1, V-2, V-4 |
| **MO-3** | the processor gets one correct, final answer per authorization, in time, and never an approval the system cannot justify | AC-12, 13, 15, 16 | V-2, V-3, V-5, V-6 |
| **MO-4** | history and counted amounts match what the processor reports, whatever order reports arrive in | AC-10, 17–21 | V-1, V-3, V-7 |
| **MO-5** | an officer can see and stop a Cardholder, and no single officer can restore them | AC-11, 22–25 | V-2, V-8 |
| **MO-6** | every change, decision and staff view can be reconstructed, without exposing card secrets | AC-08, 22, 23 | V-7, V-8, V-9 |
| **MO-7** | the service stays fast and available enough that controls do not block legitimate use | AC-16; NFR-01–08 | V-5, V-6 |

## 4. Acceptance Criteria

### 4.1 Cards and limits (Cardholder)

| AC | Given | When | Then |
|---|---|---|---|
| AC-01 | No compliance freeze, fewer than 5 open cards | Creates a card | Card is shown masked and active with no limits; creation is recorded |
| AC-02 | 5 open cards | Creates another | Refused; told 5 open cards is the maximum |
| AC-03 | An open card | Freezes, later unfreezes | Declines while frozen, can approve afterwards; both changes recorded |
| AC-04 | A payment is being decided | Card is frozen | No approval is saved after the freeze is saved; freeze is confirmed only once saved; an earlier approval stands and is shown |
| AC-05 | An open card | Sets a per-payment, daily or monthly limit | Applies from the next payment; every set limit must pass; any combination is allowed; recorded |
| AC-06 | An open card | Enters zero, negative, more than 2 decimals, or above 10,000 EUR (each limit type) | Refused with the reason; previous limit stays |
| AC-07 | 80 EUR counted today | Sets daily limit to 50 EUR | Saved; available shows 0; declines until the day resets |
| AC-08 | A card owned by someone else | Tries to view or change it | Behaves as if it does not exist; attempt recorded |
| AC-09 | An open card, no compliance freeze | Closes it | All later payments declined; no change or reopening possible; history stays visible |
| AC-26 | A card with a limit, no compliance freeze | Removes the limit | No longer applies from the next payment; recorded |

### 4.2 Viewing (Cardholder)

| AC | Given | When | Then |
|---|---|---|---|
| AC-10 | A card with activity | Opens it | Sees status, limits, available limit (or "no limit"), per-payment cap separately, transactions newest first with decline reasons, final amounts and refunds, 50 per page |
| AC-11 | Under a compliance freeze | Views cards | Sees history and "your cards are restricted, contact support"; no reason given |

### 4.3 Decisions (Card processor)

| AC | Given | When | Then |
|---|---|---|---|
| AC-12 | Open, unfrozen card; amount ≤ every available limit | Requests a decision | Approved; amount counted |
| AC-13 | Frozen, closed, compliance-frozen, over limit, or non-EUR | Requests a decision | Declined; reason recorded; nothing counted |
| AC-14 | 60 EUR available | Two 40 EUR payments decided at once | Exactly one approved |
| AC-15 | An authorization ID seen before | Sent again, even while the first is in progress | Same answer as the first (including an outage decline); counted once |
| AC-16 | The card cannot be checked, the decision cannot be recorded, or no decision is saved within 1 s | Requests a decision | Declined. Never approved |

### 4.4 Notices (Card processor)

| AC | Given | When | Then |
|---|---|---|---|
| AC-17 | A 50 EUR approval | Captures totalling 65 EUR are reported | History shows 65; 65 counts in the approval's day and month, even past the limit; excess is flagged to the Cardholder |
| AC-18a | An open hold | Reversal or expiry is reported | The held amount becomes available |
| AC-18b | An open hold older than 31 days with no report | The daily job runs | Released and flagged; a later capture still counts |
| AC-19a | A linked charge | A refund is reported | Restores the refunded amount, at most what that charge counted, to each still-running period containing the approval time (receipt time if no approval) |
| AC-19b | No charge can be linked | A refund is reported | Recorded and marked for review; no limit changes |
| AC-20a | Notices arrive twice | Received | Same end state as once |
| AC-20b | A notice precedes its approval or charge | Received, then the missing record arrives | Held as unmatched, then linked and recalculated; same end state as in-order |
| AC-21 | A notice matches no approval | Received | Known card: charge recorded, counted at receipt time, marked for review. Unknown card: kept and flagged to compliance |

### 4.5 Compliance (Compliance officer)

| AC | Given | When | Then |
|---|---|---|---|
| AC-22 | Officer has given a reason or case reference | Opens a Cardholder | Sees masked cards, history, full audit trail incl. officer actions and reasons; the view is recorded; Cardholders never see officer entries |
| AC-23 | Not an officer, or no reason | Tries to open a Cardholder | Refused; attempt recorded |
| AC-24 | Officer gives a reason | Places a compliance freeze | All cards decline; no approval saved after the freeze is saved; Cardholder cannot create, close, unfreeze or change limits, but may still freeze a card; recorded |
| AC-25a | A lift requested with a reason | A different officer approves with their own reason within 72 h | Freeze lifted; each card keeps its own state; restriction message removed; both officers and reasons recorded |
| AC-25b | A lift requested | The requester tries to approve | Refused; recorded |
| AC-25c | A pending request | 72 h pass, or the requester withdraws | Request ends; freeze stays. Only one request may be pending |

## 5. Non-Functional and Policy Requirements

### 5.1 Performance and reliability (assumed targets)

| ID | Target | Measurement | Why this number |
|---|---|---|---|
| NFR-01 | Decision latency p95 ≤ 300 ms, p99 ≤ 800 ms; internal deadline 1 s | Request received → answer sent | Processors wait 2–6 s ([Stripe](https://docs.stripe.com/issuing/controls/real-time-authorizations) 2 s, [Marqeta](https://www.marqeta.com/docs/developer-guides/managing-timeouts) 3 s, [Lithic](https://docs.lithic.com/docs/auth-stream-access-asa) 6 s); leaves network margin under the shortest |
| NFR-02 | Decision availability 99.95% / month; standby takeover ≤ 60 s | Share answered within 1 s | ~22 min/month. Each minute down declines every purchase |
| NFR-03 | Cardholder and officer writes p95 ≤ 500 ms | Server time | A freeze is urgent and must feel immediate |
| NFR-04 | Reads p95 ≤ 800 ms; 50 items per page, cursor-based | Server time | Bounded work per request |
| NFR-05 | Notice visible p95 ≤ 60 s after receipt | Receipt vs applied time | Notices are not time-critical like decisions |
| NFR-06 | ≥ 50 decisions/s at peak | Load test | Modest consumer programme |
| NFR-07 | Read-after-write: a saved change is seen by the very next decision and read | Concurrency tests | Required by MO-1 and MO-2 |
| NFR-08 | 0 lost saved decisions or audit records; service restored ≤ 15 min | Quarterly recovery drill | Records are legal evidence |
| NFR-09 | 10 card creations/day and 30 changes/min per Cardholder | Rejection counts | Abuse control |

**KPIs (first 3 months):** 0 approvals against a freeze, closure or limit; ≥ 99% of decisions within 800 ms; ≥ 95% of notices applied within 60 s; 100% of staff views and freeze changes in the audit trail.

### 5.2 Security

- **SEC-01** Every request is authenticated. Cardholders reach only their own data; officer actions require the officer role; only the processor may call decision and notice interfaces, with message-signature verification and a timestamp window against replay.
- **SEC-02** No full card number or security code is accepted, stored or logged. A card is identified by an internal ID, the processor's token and the last four digits. Input containing a likely card number is rejected and redacted.
- **SEC-03** Data is encrypted in transit and at rest. Secrets come from a secret store, never from the repository.
- **SEC-04** Free text (reasons, merchant names) is length-limited and treated as data: never executed, always output-encoded.
- **SEC-05** Another Cardholder's resource is indistinguishable from a missing one.
- **SEC-06** Rejected signatures, repeated access refusals and officer view volume above a threshold raise an alert.

### 5.3 Privacy (EU)

| Data | Class | Who sees it |
|---|---|---|
| Cardholder ID | Personal | Owner, officers |
| Last four digits, processor token | Confidential | Owner, officers (token: system only) |
| Merchant, amount, time | Confidential | Owner, officers |
| Freeze, view and lift reasons | Restricted | Officers only |

- **PRV-01** Collect only the fields in §6.1 (data minimisation).
- **PRV-02** Transactions and audit records are retained 5 years, then deleted or anonymised. An erasure request does not delete records under legal retention.
- **PRV-03** Application logs and traces carry IDs only: no names, merchant strings, amounts tied to a person, or reasons.

### 5.4 Audit

- **AUD-01** Each audit record has: ID, UTC time, actor type and ID, action, target IDs, before and after values (no secrets), reason where required, correlation ID, outcome.
- **AUD-02** Audit records are append-only. The application's database role cannot update or delete them.
- **AUD-03** The record is written in the same transaction as the change or decision. If it cannot be written, the change fails and a payment is declined.
- **AUD-04** Refused access attempts are recorded.
- **AUD-05** At least 12 months of audit history exists, the latest 3 months immediately searchable (within the 5-year retention).

### 5.5 Regulatory references

These inform the requirements; they are **not a legal opinion**. A lawyer must confirm applicability before any real use.

| Reference | Used for | Verification level |
|---|---|---|
| GDPR (Reg. 2016/679): Art. 5 principles, Art. 17(3)(b) legal-obligation exception, Art. 22 automated decisions, Art. 25, 32, 33 (72 h breach notice) | PRV-01–03, SEC-03, decline reasons | Partly checked in secondary sources; article scope not read on EUR-Lex |
| Directive (EU) 2015/849: Art. 40 five-year retention, Art. 39 no disclosure ("tipping off") | PRV-02, AC-11 | Art. 40 read from a [legislation.gov.uk copy](https://www.legislation.gov.uk/eudr/2015/849/article/40/data.html) via search summary; Art. 39 wording not verified. Applies only if the operator is an obliged entity; its replacement by the EU AML Regulation must be checked |
| PCI DSS v4.0: Req. 3 (card number protection), Req. 10.5.1 (log retention) | SEC-02, AUD-05 | Secondary sources only |

## 6. Implementation Notes

### 6.1 Data model (logical)

| Entity | Key fields |
|---|---|
| Cardholder | id, identity_subject, compliance_state (`clear`, `frozen`) |
| Card | id, cardholder_id, processor_token, last4, state (`active`, `frozen`, `closed`), version, created_at |
| CardLimit | card_id, type (`per_payment`, `daily`, `monthly`), amount_cents |
| Authorization | id, processor_auth_id (unique), card_id, amount_cents, currency, merchant, decision, reason, approved_at, open_hold_cents, flags |
| Charge | id, processor_txn_id (unique), card_id, authorization_id?, kind (`capture`, `refund`), amount_cents, received_at, match_state, flags |
| LiftRequest | id, cardholder_id, requested_by, reason, state (`pending`, `approved`, `withdrawn`, `lapsed`), requested_at, approved_by?, approval_reason? |
| AuditRecord | see AUD-01 |
| IdempotencyRecord | actor_id, key, request_hash, response, created_at |

### 6.2 Card state machine

| From → To | Actor | Condition |
|---|---|---|
| (none) → active | Cardholder | No compliance freeze; open cards < 5 |
| active → frozen | Cardholder | Always allowed, also under compliance freeze |
| frozen → active | Cardholder | No compliance freeze |
| active / frozen → closed | Cardholder | No compliance freeze |
| closed → anything | — | Never |

The compliance freeze is a property of the Cardholder, not a card state. Repeating a state change that already holds succeeds without a new effect and is still audited.

### 6.3 Money and time

- Amounts are **integer euro cents**. Never floating point. More than two decimals is rejected, never rounded.
- Timestamps are stored in UTC. A limit day is the UTC calendar day; a month is the UTC calendar month (assumption, §11).
- Amounts count in the period of the **original approval**; unmatched charges, in the period received.

### 6.4 Decision rules

Evaluate in this order; the first failure is the recorded reason:

1. `card_closed` 2. `compliance_restricted` 3. `card_frozen` 4. `unsupported_currency` 5. `invalid_amount` (negative) 6. `over_per_payment_limit` 7. `over_daily_limit` 8. `over_monthly_limit`

An amount exactly equal to what is available passes. A zero amount (card verification) passes rules 6–8 and counts nothing. An unknown card is declined as `unknown_card`. Any failure to evaluate or persist is `unavailable`.

The processor receives only approve or decline plus a generic code; `compliance_restricted` is never sent outward or shown to the Cardholder as such.

The processor **must** be configured to decline on timeout, with stand-in approval off. This is a deployment precondition (T-24).

### 6.5 Counted-amount rules

- On approval: `open_hold = approved`.
- Capture: counted = captured total + `max(0, approved − captured − released)`. A capture marked final releases the rest.
- Reversal, expiry or 31-day release: reduce the open hold; never below zero.
- Refund: subtract at most the counted amount of its charge (AC-19a).
- Counted amounts are **derived** from authorizations and charges, so reapplying a notice cannot change them twice (AC-20).

### 6.6 Concurrency

- A decision takes a shared lock on the Cardholder row, then an exclusive lock on the Card row, evaluates, and writes the authorization and audit record in one transaction.
- A compliance freeze takes an exclusive lock on the Cardholder row. Card changes lock the Card row.
- Lock order is always Cardholder → Card, to prevent deadlocks.
- Lock wait counts against the 1 s deadline. On expiry, roll back, so no approval can be saved after the decline is sent.
- Card creation locks the Cardholder row exclusively, so two requests cannot both create the 5th card.

### 6.7 Idempotency

- Decisions: keyed by `processor_auth_id`. Same ID with a different amount returns the first answer and flags it.
- Notices: keyed by `processor_txn_id` or event ID.
- Cardholder and officer writes: require an idempotency key, kept 24 h. Same key with a different body fails with `idempotency_conflict`.

### 6.8 Errors

One envelope: `code`, safe `message`, `correlation_id`. No stack traces or internal details.

| Code | When |
|---|---|
| `not_found` | Missing, or owned by someone else (SEC-05) |
| `card_limit_reached` · `invalid_limit` · `card_closed` | AC-02 · AC-06 · change to a closed card |
| `account_restricted` | Blocked by compliance freeze (message as AC-11) |
| `reason_required` · `forbidden` | Officer view or action without reason or role |
| `lift_already_pending` · `self_approval_not_allowed` · `lift_not_pending` | AC-25 |
| `rate_limited` · `idempotency_conflict` · `unavailable` | NFR-09 · §6.7 · dependency failure |

Failed writes leave no partial state. Clients may retry writes only with the same idempotency key.

## 7. Context

### Beginning context

- This repository folder holds documents only: this specification, `agents.md`, `.claude/CLAUDE.md`, `README.md`, `docs/`.
- No code, database or service exists.
- Assumed available: an identity provider issuing verifiable tokens; a card processor sandbox that sends signed authorization requests and notices and can create card tokens; PostgreSQL 16+.

### Ending context

```text
pyproject.toml
src/
  shared/          money, ids, clock, errors, auth, idempotency
  cards/           domain, application, infrastructure, api
  authorization/   "
  notices/         "
  compliance/      "
  audit/           "
migrations/        Alembic revisions
tests/             unit/ integration/ contract/ e2e/ load/ fixtures/
docs/runbook.md
```

State: one service (Python 3.12+, FastAPI) and one PostgreSQL database; all AC passing; load and recovery results recorded; runbook and processor configuration checklist signed off.

## 8. Edge Cases and Failure Modes

| EC | Situation | Expected behaviour (user-visible) | Audit / compliance | AC |
|---|---|---|---|---|
| EC-01 | Freeze races an authorization | Whichever saves first wins; never approval after a saved freeze | Both events recorded with order | 04 |
| EC-02 | Two payments compete for the same limit | One approved, one declined | Both decisions recorded | 14 |
| EC-03 | Duplicate or retried authorization | Same answer, counted once | Retry logged, no second record | 15 |
| EC-04 | Database down or slow | Decline; Cardholder sees the decline once recorded | Written to a durable fallback log and back-filled; alert | 16 |
| EC-05 | Approval computed but deadline passed | Roll back; decline | `unavailable` recorded | 16 |
| EC-06 | Audit write fails during a Cardholder change | Change fails with `unavailable`; nothing altered | Alert | AUD-03 |
| EC-07 | Capture above approval | Counted fully; flagged to Cardholder | Flag recorded | 17 |
| EC-08 | Capture on a frozen or closed card | Recorded and shown; cannot be blocked | Recorded; officers can see it | 17, 21 |
| EC-09 | Charge with no approval | Counted; marked for review | Review item | 21 |
| EC-10 | Notice for an unknown card | Not shown to anyone but officers | Compliance review item | 21 |
| EC-11 | Notice before its approval | Held, then linked | Link event recorded | 20b |
| EC-12 | Approval never reported on | Released after 31 days; flagged | Release recorded | 18b |
| EC-13 | Refund unlinked, partial, or larger than counted | Capped or no limit change | Review item if unlinked | 19 |
| EC-14 | Payment at 23:59:59 UTC captured next day | Counts in the approval day | — | 17 |
| EC-15 | Limit lowered below counted amount | Available 0 | Change recorded | 07 |
| EC-16 | Zero, negative, 3-decimal or huge limit | Refused with reason | Not a state change; counted in metrics | 06 |
| EC-17 | Two creations at 4 open cards | One succeeds | Refusal recorded | 02 |
| EC-18 | Someone else's card ID | "Not found" | Attempt recorded; repeated attempts alert | 08 |
| EC-19 | Unfreeze or close under compliance freeze | Refused, neutral message | Attempt recorded | 24 |
| EC-20 | Officer approves own lift | Refused | Attempt recorded | 25b |
| EC-21 | No second officer within 72 h | Request lapses; freeze stays | Lapse recorded | 25c |
| EC-22 | Freeze placed while a lift is pending, or on an already frozen Cardholder | No duplicate freeze; pending request stays | Recorded | 24, 25 |
| EC-23 | Forged, unsigned or stale processor message | Rejected, no effect | Security alert | SEC-01 |
| EC-24 | Burst of small payments or many declines (card testing) | Decisions unchanged | Alert for officer review; no automatic freeze | SEC-06 |
| EC-25 | Cardholder with no cards or no transactions | Empty list, clear empty state, no error | — | 10 |
| EC-26 | Reading a page while new transactions arrive | Cursor paging shows no duplicates or gaps in older items | — | 10 |
| EC-27 | Hotel-style increase of a hold | Treated as a new authorization (assumption) | Recorded normally | 12 |

## 9. Low-Level Tasks

Order follows the dependency waves: skeleton → cards → decisions → notices and compliance → hardening. Every task is done only when its tests pass, no `agents.md` rule is broken, and its Definition of Done (DoD) holds.

### Wave 1 — Foundation

#### T-01 Project skeleton · serves MO-7
- **Prompt:** "Create the service skeleton with the module layout in §7, a health check, test and migration tooling. No business logic."
- **File:** CREATE `pyproject.toml`, `src/main.py`, `migrations/env.py`, `tests/conftest.py`
- **Function:** `create_app()`
- **Details:** Layers per module: domain, application, infrastructure, api; domain imports no framework or database code. Tests run against real PostgreSQL.
- **DoD:** [ ] builds and boots [ ] empty suite runs [ ] a migration applies and reverts [ ] import-boundary check fails on a violation

#### T-02 Money, time and ID primitives · serves MO-2, MO-4
- **Prompt:** "Create immutable Money in integer euro cents, an injectable UTC clock with day and month period helpers, and UUIDv7 IDs."
- **File:** CREATE `src/shared/money.py`, `src/shared/clock.py`, `src/shared/ids.py`
- **Function:** `Money.from_decimal_string()`, `limit_periods(at)`, `new_id()`
- **Details:** Reject floats, 3+ decimals, negatives where not allowed. No rounding. §6.3.
- **DoD:** [ ] property tests for add/subtract [ ] boundaries 23:59:59 / 00:00:00 and month end, leap day

#### T-03 Database schema · serves MO-6 and all
- **Prompt:** "Write migrations for the entities in §6.1 with constraints."
- **File:** CREATE `migrations/versions/0001_core.py`
- **Function:** `upgrade()`, `downgrade()`
- **Details:** Unique `processor_auth_id`, `processor_txn_id`, one pending lift per Cardholder, one limit per (card, type). Separate application role without UPDATE/DELETE on audit records.
- **DoD:** [ ] up and down succeed [ ] constraint tests [ ] audit update by the app role fails

#### T-04 Authentication and authorization · serves MO-5, MO-6
- **Prompt:** "Verify identity-provider tokens and resolve actor type and role; verify processor message signatures with a replay window."
- **File:** CREATE `src/shared/auth.py`
- **Function:** `require_cardholder()`, `require_officer()`, `verify_processor_signature()`
- **Details:** SEC-01, SEC-05. Deny by default.
- **DoD:** [ ] every route has a declared requirement (test enumerates routes) [ ] forged and stale signatures rejected and alerted (EC-23)

#### T-05 Audit writer · serves MO-6
- **Prompt:** "Create an append-only audit writer that joins the caller's transaction."
- **File:** CREATE `src/audit/application/record.py`
- **Function:** `record_audit(tx, event)`
- **Details:** AUD-01–03. Reject events containing card-number-like strings.
- **DoD:** [ ] rollback removes both change and record [ ] forced audit failure fails the change (EC-06)

#### T-06 Errors, logging and idempotency · serves MO-3, MO-6
- **Prompt:** "Add the error envelope in §6.8, structured logging with redaction, and idempotency handling in §6.7."
- **File:** CREATE `src/shared/errors.py`, `src/shared/logging.py`, `src/shared/idempotency.py`
- **Function:** `to_error_response()`, `redact()`, `run_idempotent()`
- **Details:** PRV-03, SEC-02.
- **DoD:** [ ] log-capture test finds no card numbers, reasons or merchant strings [ ] replay returns the stored response [ ] changed body gives `idempotency_conflict`

### Wave 2 — Card lifecycle

#### T-07 Card domain state machine · serves MO-1
- **Prompt:** "Implement the state machine in §6.2 as pure domain code."
- **File:** CREATE `src/cards/domain/card.py`
- **Function:** `Card.freeze()`, `Card.unfreeze()`, `Card.close()`, `ensure_can_create()`
- **Details:** Compliance state is an input. Repeats are no-ops.
- **DoD:** [ ] table test of every state × action × compliance state

#### T-08 Create card · serves MO-1
- **Prompt:** "Implement card creation with processor token, cap and rate limit."
- **File:** CREATE `src/cards/application/create_card.py`
- **Function:** `create_card(actor, idempotency_key)`
- **Details:** AC-01, 02, NFR-09. Get the token before committing; if the commit fails, log the orphan token for cleanup. Store last four digits only.
- **DoD:** [ ] AC-01, 02 [ ] concurrent creation at 4 cards yields one (EC-17) [ ] processor failure leaves no card

#### T-09 Freeze, unfreeze, close · serves MO-1
- **Prompt:** "Implement the three actions with locking and audit."
- **File:** CREATE `src/cards/application/change_state.py`
- **Function:** `freeze_card()`, `unfreeze_card()`, `close_card()`
- **Details:** AC-03, 09, 24 restrictions, §6.6. Respond only after commit (AC-04). NFR-03, 07.
- **DoD:** [ ] AC-03, 09 [ ] EC-19 [ ] foreign card returns `not_found` and is audited (AC-08)

#### T-10 Set and remove limits · serves MO-2
- **Prompt:** "Implement limit set and remove with validation."
- **File:** CREATE `src/cards/application/limits.py`
- **Function:** `set_limit()`, `remove_limit()`
- **Details:** 0.01 to 10,000 EUR per type; any combination allowed.
- **DoD:** [ ] AC-05, 06, 26 [ ] boundary values 0, 0.01, 10,000, 10,000.01 [ ] blocked under compliance freeze

### Wave 3 — Decisions

#### T-11 Counted and available amounts · serves MO-2, MO-4
- **Prompt:** "Implement §6.5 as pure functions over authorizations and charges."
- **File:** CREATE `src/authorization/domain/accounting.py`
- **Function:** `counted_amount(records, period)`, `available_limit(limits, counted)`
- **Details:** Derived, order-independent.
- **DoD:** [ ] AC-07 [ ] property test: any permutation and duplication of notices gives the same total

#### T-12 Decision rules · serves MO-3
- **Prompt:** "Implement the ordered rules of §6.4."
- **File:** CREATE `src/authorization/domain/decide.py`
- **Function:** `decide(card, cardholder, limits, counted, request) -> Decision`
- **Details:** Pure; no I/O; returns reason code.
- **DoD:** [ ] AC-12, 13 [ ] one test per rule and per precedence pair [ ] equal-to-available passes [ ] zero amount

#### T-13 Authorization handler · serves MO-3, MO-7
- **Prompt:** "Handle a processor authorization request in one locked, audited transaction with a 1 s deadline."
- **File:** CREATE `src/authorization/application/handle_authorization.py`, `src/authorization/api/processor.py`
- **Function:** `handle_authorization(request)`
- **Details:** §6.6, §6.7, AC-14–16. Concurrent duplicate waits on the unique ID and returns the first answer. Fail closed on every exception.
- **DoD:** [ ] AC-14, 15 [ ] EC-01, 02, 03 run 1,000 iterations with 0 violations

#### T-14 Fail-closed fallback · serves MO-3, MO-6
- **Prompt:** "When the database is unreachable or the deadline passes, decline, write a durable local record and back-fill it."
- **File:** CREATE `src/authorization/infrastructure/fallback.py`
- **Function:** `decline_unavailable()`, `backfill_fallback_records()`
- **Details:** Back-fill is idempotent and never changes an existing decision.
- **DoD:** [ ] AC-16 [ ] EC-04, 05 with injected database outage and delay [ ] a retry after recovery still declines

#### T-15 Cardholder views · serves MO-4
- **Prompt:** "Implement card list, card detail and cursor-paged transaction history."
- **File:** CREATE `src/cards/application/queries.py`
- **Function:** `list_cards()`, `get_card()`, `list_transactions(cursor)`
- **Details:** AC-10, 11. Neutral restriction message; no officer data.
- **DoD:** [ ] AC-10, 11 [ ] EC-25, 26 [ ] p95 ≤ 800 ms with 10,000 transactions

### Wave 4 — Notices

#### T-16 Notice intake · serves MO-4
- **Prompt:** "Accept signed processor notices, deduplicate, persist, then apply."
- **File:** CREATE `src/notices/api/processor.py`, `src/notices/application/intake.py`
- **Function:** `receive_notice()`
- **Details:** Acknowledge only after durable storage. NFR-05.
- **DoD:** [ ] AC-20a [ ] a crash between store and apply loses nothing [ ] unsigned rejected

#### T-17 Apply captures, reversals, expiries · serves MO-4
- **Prompt:** "Apply notices to authorizations under the card lock."
- **File:** CREATE `src/notices/application/apply.py`
- **Function:** `apply_capture()`, `apply_reversal()`, `apply_expiry()`
- **Details:** §6.5. Flag over-capture.
- **DoD:** [ ] AC-17, 18a [ ] partial, multiple and final captures [ ] EC-07, 08, 14

#### T-18 Refunds and unmatched notices · serves MO-4
- **Prompt:** "Link refunds and early or orphan notices."
- **File:** CREATE `src/notices/application/matching.py`
- **Function:** `apply_refund()`, `relink_unmatched()`
- **DoD:** [ ] AC-19a, 19b, 20b, 21 [ ] EC-09–11, 13

#### T-19 Stale-hold release job · serves MO-4
- **Prompt:** "Daily job releasing holds older than 31 days."
- **File:** CREATE `src/notices/application/release_stale.py`
- **Function:** `release_stale_holds(now)`
- **Details:** Batches of ≤ 500; safe to re-run; audited per release.
- **DoD:** [ ] AC-18b [ ] EC-12 [ ] second run releases nothing

### Wave 4 — Compliance (parallel with notices)

#### T-20 Officer view · serves MO-5, MO-6
- **Prompt:** "Implement the reason-gated masked view of a Cardholder, with review items."
- **File:** CREATE `src/compliance/application/view.py`
- **Function:** `open_cardholder(officer, cardholder_id, reason)`, `list_review_items(cursor)`
- **Details:** Record the view in the same transaction, before returning data. AC-22, 23.
- **DoD:** [ ] AC-22, 23 [ ] no response field holds more than the last four digits

#### T-21 Place compliance freeze · serves MO-5
- **Prompt:** "Implement the Cardholder-wide freeze with exclusive lock."
- **File:** CREATE `src/compliance/application/freeze.py`
- **Function:** `place_compliance_freeze()`
- **DoD:** [ ] AC-24 [ ] concurrent freeze and authorizations: 0 approvals saved after it [ ] EC-22

#### T-22 Two-officer lift · serves MO-5
- **Prompt:** "Implement lift request, approval, withdrawal and 72 h lapse."
- **File:** CREATE `src/compliance/application/lift.py`
- **Function:** `request_lift()`, `approve_lift()`, `withdraw_lift()`, `lapse_expired()`
- **Details:** Identity comparison on the provider subject, not display name. Expiry is checked at approval time even if the job has not run.
- **DoD:** [ ] AC-25a–c [ ] EC-20, 21 [ ] approval at 72 h + 1 s refused

### Wave 5 — Hardening and evidence

#### T-23 Reconciliation and alerts · serves MO-3, MO-6
- **Prompt:** "Daily reconciliation of decisions against card state and audit; alerts for §5.2 signals."
- **File:** CREATE `src/audit/application/reconcile.py`
- **Function:** `reconcile_day(date)`
- **Details:** Checks: no approval saved after a forbidding change; every decision, change and view has one audit record; counted amounts equal a recomputation.
- **DoD:** [ ] seeded violations are all detected [ ] SEC-06, EC-24 alerts fire

#### T-24 Processor configuration check and runbook · serves MO-3, MO-7
- **Prompt:** "Write the runbook: processor settings, outage handling, recovery, breach notification, orphan tokens."
- **File:** CREATE `docs/runbook.md`
- **Function:** n/a
- **Details:** Timeout default = decline, stand-in off, signature keys and rotation.
- **DoD:** [ ] settings verified in sandbox by letting a request time out [ ] reviewed by compliance

#### T-25 Load, failover and retention · serves MO-7, MO-6
- **Prompt:** "Create load and failover tests and the retention job."
- **File:** CREATE `tests/load/`, `src/audit/application/retention.py`
- **Function:** `apply_retention(now)`
- **DoD:** [ ] NFR-01, 03, 06 met at 50 decisions/s for 30 min [ ] failover ≤ 60 s, 0 lost saved records [ ] retention removes only records older than 5 years and is audited

#### T-26 End-to-end acceptance suite · serves all
- **Prompt:** "Write one end-to-end scenario per acceptance criterion against the processor sandbox or a signed fake."
- **File:** CREATE `tests/e2e/`
- **Function:** `test_ac_XX_*`
- **DoD:** [ ] every AC ID appears in a test name [ ] suite is repeatable with an injected clock

## 10. Verification and Traceability

### 10.1 Verification activities

| ID | Activity | Pass condition |
|---|---|---|
| V-1 | Unit tests: state machine, money, rules, accounting (property-based for ordering) | 100% of domain rules and branches |
| V-2 | Integration tests on real PostgreSQL, including concurrency loops | 0 violations in 1,000 iterations per race |
| V-3 | Contract tests for processor requests and notices (signed fixtures) | All message types, duplicates, reorderings |
| V-4 | End-to-end per AC (T-26) | All pass |
| V-5 | Load test | NFR-01, 03, 04, 06 |
| V-6 | Fault injection and recovery drill: database down, slow, failover | Never an approval; NFR-02, 08 |
| V-7 | Daily reconciliation (T-23) | 0 unexplained differences |
| V-8 | Manual compliance review: sample 20 officer views, all lifts, review queue | Each has reason, second officer where required |
| V-9 | Security review: access matrix, log redaction scan, secret scan, dependency audit | No open high findings |

**Fixtures:** Cardholders with 0, 4 and 5 open cards; one compliance-frozen; cards in each state; limits at boundaries; a fixed clock at day, month and leap-day edges; notice sets (partial, over, reversed, expired, duplicated, reordered, orphan, refund); two officers and one non-officer. Synthetic data only.

**Review checkpoints:** after wave 1 (security and schema), wave 3 (concurrency and fail-closed, by a second engineer), before release (compliance sign-off on V-8, V-9 and §5.5).

### 10.2 Traceability matrix

| Objective | Acceptance criteria | Tasks | Verification |
|---|---|---|---|
| MO-1 | 01–04, 08, 09 | T-07, 08, 09 | V-1, 2, 4 |
| MO-2 | 05–07, 14, 26 | T-02, 10, 11, 13 | V-1, 2, 4 |
| MO-3 | 12, 13, 15, 16 | T-06, 12, 13, 14, 24 | V-2, 3, 6 |
| MO-4 | 10, 17–21 | T-11, 15–19 | V-1, 3, 7 |
| MO-5 | 11, 22–25 | T-04, 20, 21, 22 | V-2, 4, 8 |
| MO-6 | 08, 22, 23, AUD-01–05 | T-03, 05, 06, 23, 25 | V-7, 8, 9 |
| MO-7 | 16, NFR-01–09 | T-01, 13, 24, 25 | V-5, 6 |

T-26 (end-to-end suite, V-4) covers every acceptance criterion across all objectives.

## 11. Assumptions and Open Questions

| # | Item | Default used | Owner | Resolve before |
|---|---|---|---|---|
| 1 | Applicability of the §5.5 references, retention length, neutral freeze message | As stated, unverified | Product owner with legal | Release |
| 2 | Time zone for limit periods | UTC (a Cardholder in the EU sees the day reset at 01:00 or 02:00 local) | Product owner | Wave 3 |
| 3 | Other processors' notice behaviour and expiry periods | Follows [Stripe's documentation](https://docs.stripe.com/issuing/purchases/transactions); release after 31 days | Tech lead | Wave 4 |
| 4 | How officers learn of review items | A list in the officer view | Product owner | Wave 4 |
| 5 | Incremental authorizations | New authorization | Tech lead | Wave 3 |
| 6 | All numeric targets and caps | Assumed | Product owner | Revisit after 3 months of data |
