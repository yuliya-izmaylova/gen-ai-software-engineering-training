---
status: Draft
owner: "Yuliya Izmaylova"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-12-11"
feature_size: "L"
---

# Spec — virtual-card-controls

> **Glossary:** [CONTEXT](./CONTEXT.md)
> **Inputs used:** [idea brief](../../idea-brief.md), [architecture map](../../architecture-map.md), [roadmap](../../roadmap.md), `homework-3/TASKS.md`, Stripe Issuing documentation on [authorizations](https://docs.stripe.com/issuing/purchases/authorizations), [transactions](https://docs.stripe.com/issuing/purchases/transactions) and [event delivery](https://docs.stripe.com/webhooks) (read 2026-12-11).

## 1. Context

Cardholders who pay with virtual cards need to decide what a card is allowed to do: create it, stop it, cap it, end it and see what happened. Compliance officers need to stop a Cardholder's activity and reconstruct it afterwards. This specification covers both in a regulated EU setting with amounts in euro.

The trigger is a coursework assignment (idea brief §4). No incident, contract or market deadline is established.

The system answers each of the card processor's authorization requests from the current card state and spending limits, and declines when it cannot check them. The processor is required to decline when no answer arrives in time, with stand-in approval turned off. Limits and history are kept current from processor notices.

Controls apply to approvals only. Some charges reach a card without an approval or above the approved amount, and the processor documentation states these cannot be blocked. Earlier approvals can still be charged after a freeze or close.

## 2. Goals

- A cardholder's change to a card applies to the next authorization.
- No authorization is approved against a freeze, a closed card or a spending limit.
- Compliance officers can stop and trace a Cardholder's activity, and no single person can lift that stop.

## 3. Non-goals

- Card issuing, because it happens outside this system.
- Money movement, settlement and disputes, because only the processor's reports are recorded.
- Business and employee cards or card replacement, because they add roles and flows that would dilute the depth.
- Guaranteeing that final charges never exceed a limit, because the system cannot block charges made without or above an approval.

## 4. User stories

### US-01: Create a virtual card

**As a** Cardholder
**I want** to create a virtual card
**So that** I can pay without sharing another card's details

### US-02: Freeze and unfreeze a card

**As a** Cardholder
**I want** to freeze and later unfreeze a card
**So that** I can stop payments immediately without losing the card

### US-03: Set spending limits

**As a** Cardholder
**I want** to set spending limits on a card
**So that** I control how much can be approved on it

### US-04: Close a card

**As a** Cardholder
**I want** to close a card
**So that** it can never be used for a new payment

### US-05: View cards and transactions

**As a** Cardholder
**I want** to see my cards' status, limits and transactions
**So that** I can check what was approved, declined and finally charged

### US-06: Get a payment decision

**As a** Card processor
**I want** a prompt approve or decline answer for each payment
**So that** card controls are enforced at the moment of purchase

### US-07: Report what happened after approval

**As a** Card processor
**I want** to report captures, reversals, expiries and refunds
**So that** history and available limits stay accurate

### US-08: Investigate a Cardholder

**As a** Compliance officer
**I want** to view a Cardholder's masked card data, history and audit trail
**So that** I can investigate activity

### US-09: Freeze a Cardholder

**As a** Compliance officer
**I want** to freeze a Cardholder and have any lift approved by a second officer
**So that** no single person can restore a stopped Cardholder

## 5. Acceptance criteria

### AC-01 (US-01) — happy

**Given** a Cardholder with no compliance freeze and fewer than 5 open cards
**When** they create a virtual card
**Then** it is shown masked and active, it has no spending limit until one is set, and the creation is recorded

### AC-02 (US-01) — domain invariant

**Given** a Cardholder who has 5 open cards
**When** they create another
**Then** it is refused, and they are told that 5 open cards is the maximum

### AC-03 (US-02) — happy

**Given** an open card
**When** its Cardholder freezes it, and later unfreezes it
**Then** payments are declined while the card freeze is on and can be approved after it is unfrozen, and both changes are recorded

### AC-04 (US-02) — domain invariant

**Given** a payment on a card is being decided
**When** the Cardholder places a card freeze on it
**Then** no approval is saved after the freeze is saved, and the freeze is confirmed to the Cardholder only once saved; an approval saved before it stands and is shown to the Cardholder

### AC-05 (US-03) — happy

**Given** an open card
**When** its Cardholder sets a per-payment, daily or monthly limit
**Then** the limit applies from the next payment, every limit that is set must be satisfied, each limit is checked on its own so any combination is allowed, daily and monthly amounts count in the day and month of the original approval, and the change is recorded

### AC-06 (US-03) — error

**Given** an open card
**When** its Cardholder enters a limit that is zero, negative, has more than two decimals or is above 10,000 euro (the ceiling applies to each of the three limits)
**Then** the change is refused, the reason is shown, and the previous limit stays

### AC-07 (US-03) — domain invariant

**Given** 80 euro already counted today on a card
**When** its Cardholder sets the daily limit to 50 euro
**Then** the limit is saved, the available limit shows zero, and further payments are declined until the day resets

### AC-08 (US-05) — authorization

**Given** a Cardholder who does not own a card
**When** they try to view or change it
**Then** the system behaves as if the card does not exist and records the attempt

### AC-09 (US-04) — happy

**Given** an open card with no compliance freeze on its Cardholder
**When** the Cardholder closes it
**Then** every later payment is declined, the card cannot be changed or reopened, and its history stays visible

### AC-10 (US-05) — happy

**Given** a Cardholder with card activity
**When** they open a card
**Then** they see its status, limits, available limit (the lower of what remains today and this month, never below zero, or "no limit" when neither is set), the per-payment cap shown separately, and transactions newest first, with decline reasons, final amounts and refunds, 50 at a time

### AC-11 (US-05) — cross-context

**Given** a Cardholder under a compliance freeze
**When** they view their cards
**Then** they can see their history and are told that their cards are restricted and to contact support, without the reason

### AC-12 (US-06) — happy

**Given** an open, unfrozen card and an amount no greater than every available limit
**When** the Card processor asks for a decision
**Then** the payment is approved and the amount is counted against the limits

### AC-13 (US-06) — error

**Given** a card that is frozen, closed, under a compliance freeze, or without enough available limit
**When** the Card processor asks for a decision
**Then** the payment is declined, the reason is recorded, and nothing is counted; a request in a currency other than euro is declined in the same way

### AC-14 (US-06) — domain invariant

**Given** 60 euro of available limit
**When** two payments of 40 euro are decided at the same moment
**Then** exactly one is approved and the other is declined

### AC-15 (US-06) — error

**Given** a request with a processor authorization ID that has been received before
**When** the Card processor sends it again, even while the first is still being decided
**Then** it receives the same answer as the first, including a decline caused by an outage, and the payment is counted once

### AC-16 (US-06) — error

**Given** the system cannot check the card, cannot record the decision, or has not saved a decision within 1 second
**When** the Card processor asks for a decision
**Then** the answer is never an approval; the payment is declined

### AC-17 (US-07) — cross-context

**Given** an approval of 50 euro
**When** the Card processor reports final charges that total 65 euro
**Then** history shows 65 euro, the limits count 65 euro in the day and month of the original approval even beyond a daily or monthly limit, the available limit showing zero until refunds or a new period bring the counted amount below it, and the Cardholder sees that the charge exceeded the approval

### AC-18 (US-07) — cross-context

**Given** an approved amount not yet charged
**When** the Card processor reports that it was reversed or has expired
**Then** that amount becomes available again; without any report, an approval older than 31 days is released and flagged, and a later charge for it still counts

### AC-19 (US-07) — cross-context

**Given** a charge on a card
**When** the Card processor reports a refund
**Then** it appears in history; a refund linked to a charge restores the refunded amount, never more than that charge counted, to each daily or monthly limit whose period holds the original approval (for a charge with no approval, the time it was received) and is still running; an unlinked refund changes no limit and is marked for review

### AC-20 (US-07) — error

**Given** processor notices that arrive twice or in the wrong order
**When** the system receives them
**Then** history and limits end in the same state as if each had arrived once and in order; a notice that arrives before the approval or charge it belongs to is treated as unmatched until that record arrives, then linked and the limits recalculated

### AC-21 (US-07) — cross-context

**Given** a notice that matches no approval
**When** the system receives it
**Then** a charge on a known card is recorded, counted against limits in the day and month it is received, and marked for review; a notice for an unknown card is kept and flagged for a Compliance officer

### AC-22 (US-08) — happy

**Given** a Compliance officer who has given a reason or case reference
**When** they open a Cardholder
**Then** they see masked cards, history and the audit trail (Cardholder actions, decisions, notices, and officer views, freezes and lifts with their reasons), never a full card number, officer entries are never shown to the Cardholder, and the view and its reason are recorded

### AC-23 (US-08) — authorization

**Given** a person who is not a Compliance officer, or an officer who has given no reason
**When** they try to open a Cardholder through the compliance view
**Then** access is refused and the attempt is recorded

### AC-24 (US-09) — cross-context

**Given** a Compliance officer who gives a reason
**When** they place a compliance freeze on a Cardholder
**Then** all the Cardholder's cards decline, no approval is saved after the freeze is saved (an earlier approval stands), the Cardholder cannot create, close, unfreeze or change limits but may still freeze a card, and the action is recorded

### AC-25 (US-09) — authorization

**Given** a lift of a compliance freeze requested with a reason by one Compliance officer
**When** a different officer approves it within 72 hours
**Then** the freeze is lifted, each card keeps its own frozen, unfrozen or closed state, the restriction message is removed, and both officers and the reason are recorded; any officer other than the requester, including the one who placed the freeze, may approve, giving their own reason; the requester cannot approve it; one request can be pending at a time and the requester may withdraw it; an unapproved request lapses 72 hours after it was made while the freeze stays

### AC-26 (US-03) — happy

**Given** a card with a spending limit and no compliance freeze on its Cardholder
**When** the Cardholder removes the limit
**Then** it no longer applies from the next payment, and the removal is recorded

## 6. Non-functional requirements

All targets are assumed, not measured.

| Aspect | Target | Measurement |
|---|---|---|
| Decision latency | p95 ≤ 300 ms, p99 ≤ 800 ms (processor window is as short as 2 s) | Time from request received to answer sent |
| Decision availability | 99.95% per month, takeover by a standby within 60 s | Share of requests answered within 1 second |
| Cardholder and officer changes | p95 ≤ 500 ms | Server request time |
| Lists and history | p95 ≤ 800 ms, 50 items per page | Server request time |
| Notice freshness | p95 ≤ 60 s from receipt to visible | Receipt and applied times |
| Throughput | ≥ 50 decisions per second at peak | Load test before release |
| Consistency | 0 approvals saved after a saved freeze, closure or limit change that forbids them | Daily reconciliation of decisions against card state history |
| Auditability | Every change, decision and staff view has an audit record; if it cannot be written, the change fails | Daily count comparison |
| Durability | 0 lost recorded decisions or audit records; service restored within 15 min | Recovery drill each quarter |
| Retention | Transactions and audit records kept 5 years | Retention job report |
| Abuse limits | 10 card creations per day and 30 changes per minute per Cardholder | Rejected-request counts |

## 6.1 Security / privacy

- **Data classification:** regulated, because it holds payment activity and compliance actions of identifiable people.
- **Personal data touched:** Cardholder identifier; masked card number (confidential); transaction merchant, amount and time (confidential); compliance freeze and view reasons (restricted to officers). Full card numbers and security codes are never held or logged.
- **AuthZ/AuthN impact:** Cardholders reach only their own cards. Officer actions need the officer role and, for views and freezes, a reason. Lifting needs a second officer. Only the Card processor can request decisions or send notices, and it must be authenticated.
- **Abuse cases:**
  - Another Cardholder's card: its existence is hidden and the attempt recorded.
  - Forged processor request or notice: rejected without any effect, and flagged.
  - Officer browsing without cause: a reason is required, every view is recorded and views are reviewable.
  - One officer restoring a stopped Cardholder: blocked by the second-officer rule.
  - Mass card creation: capped at 5 open cards and 10 creations per day.
  - Text in reasons or merchant names: shown as plain text, never executed.
- **Security review:** Required, because of a new authorization boundary and new personal data.

## 7. Metrics / KPIs

- **Approvals against a freeze, closed card or spending limit** — baseline: 0 (new system), target: 0 in the first 90 days.
- **Decisions within the latency target** — baseline: 0 (new system), target: at least 99% answered within 800 ms in each of the first 3 months.
- **Notices applied within 60 seconds** — baseline: 0 (new system), target: at least 95% in each of the first 3 months.
- **Staff views and freeze changes present in the audit trail** — baseline: 0 (new system), target: 100% at each monthly check for the first 90 days.

## 8. Open questions

- [ ] Which GDPR, PCI DSS and EU payment rules apply, and do they support the 5-year retention and the neutral freeze message? Default now: the stated values, labelled unverified. — owner: Yuliya Izmaylova, due: before specification.md is final
- [ ] Which time zone defines a day and a month for limits? Default now: UTC. — owner: Yuliya Izmaylova, due: before design
- [ ] Do other processors report captures, reversals and expiries as Stripe documents them, and when do approvals expire? Default now: follow Stripe, and release and flag approvals older than 31 days. — owner: Tech Lead, due: before design
- [ ] How are Compliance officers told about notices flagged for review? Default now: a list in the compliance view. — owner: Yuliya Izmaylova, due: before design
