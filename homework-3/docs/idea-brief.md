---
status: Draft
owner: "Yuliya Izmaylova"
updated_at: "2026-12-11"
depth: "hard"
---

# Idea brief — virtual-card-controls

## 1. Raw idea

> read task, what should we do

## 2. Problem

- **source-verified** (`homework-3/TASKS.md` lines 5–7, read 2026-12-11): Homework 3 needs a specification package for a finance application, with no implementation. The specification is graded on decomposition, traceability from goals to tasks, and coverage of failure modes, verification and non-functional expectations.
- **owner-reported** (decision): the specified feature is virtual card controls.
- Desired outcome (accepted direction): someone building from the specification does not have to guess; each objective traces to tasks and a verification method, and each listed edge case has an expected behavior.

## 3. Users

- **owner-reported** (decision): individual consumers who create, freeze/unfreeze, limit and close their own virtual cards and view their transactions.
- **owner-reported** (decision): ops/compliance staff who see masked card details, history and the audit trail, and can place a compliance freeze the cardholder cannot lift. A second staff member is needed to remove it. They never change limits or see the full card number.
- **owner-reported** (decision): a compliance freeze covers the whole customer. None of their cards approve payments, and they can view history and freeze a card, but cannot create, close, unfreeze or change limits.
- **source-verified** (`homework-3/TASKS.md` line 30): both groups are the assignment's minimum.
- An external card processor calls the system for approve/decline decisions and sends notices of final amounts, cancellations, expired holds and refunds (a system actor).

## 4. Why now

The homework is the trigger. No deadline established.

## 5. Out of scope

- **source-verified** (`homework-3/TASKS.md` line 32): code, APIs and UI as deliverables.
- **owner-reported** (decisions): card issuing, money movement and settlement, business/employee cards, card replacement and disputes. Recording the processor's notices is in scope; moving money is not.
- **owner-reported** (decision): EU jurisdiction and a single currency (EUR); no currency conversion.

## 6. Risks

- Weakest assumption: this scope can be specified in depth, not just broadly. It covers a cardholder flow, a real-time decision flow and a compliance flow.
- Performance and availability numbers will be hypothetical. Because the system declines when it cannot check a card, an outage refuses legitimate purchases, so the availability target matters.
- Behavior to define in the specification: a freeze or limit change arriving during an authorization, duplicate processor requests, late, duplicate or out-of-order processor notices, and no second staff member being available to lift a compliance freeze.
- Freeze and close stop only new approvals. Charges approved earlier can still complete and refunds can still arrive, so staff must not read a freeze as "funds stopped".
- A whole-customer freeze is blunt when only one card is suspect (accepted).
- Foreign purchases are assumed to arrive already converted to EUR.
- Regulatory references (for example PCI DSS, GDPR) are not yet checked and could be misstated.
- Reversibility: high, since the deliverables are documents.

| Claim / question | Class | Source | Finding / limit |
|---|---|---|---|
| Four documents are required, no code | source-verified | `homework-3/TASKS.md` lines 5, 32, 67–89 | Confirmed |
| Virtual card controls is an accepted domain | source-verified | `homework-3/TASKS.md` line 29 | Named as an example |
| Scope and behavior choices | owner-reported | interview, 2026-12-11 | Decisions, not factual evidence |
| Performance targets are reasonable | assumption | none | To be justified in the specification |
| Regulatory requirements | unknown | none | Not researched |
| Processors wait a limited time for a decision | source-verified | [Stripe](https://docs.stripe.com/issuing/controls/real-time-authorizations), [Lithic](https://docs.lithic.com/docs/auth-stream-access-asa), [Marqeta](https://www.marqeta.com/docs/developer-guides/managing-timeouts), read 2026-12-11 | Stripe 2s, Marqeta 3s (Gateway JIT), Lithic 6s |
| What happens on timeout differs | source-verified | same pages | Stripe follows a configured approve/decline setting and has a preview Autopilot that can approve; Lithic declines; Marqeta declines, with a Commando Mode that can approve |
| Requests can be delivered twice | source-verified | Lithic page above | Stated by Lithic only |
| Final amounts can differ from approved amounts, and refunds arrive later | assumption | independent reviewer, general card-network knowledge | Check processor documentation before stating it as fact |

An independent reviewer (`sdd:devils-advocate`, 2026-12-11) raised three findings: limits seeing only approvals, freeze and close covering only new approvals, and bypass of a compliance freeze through create or close. All three are resolved by the decisions in §7. Processor timeout pages were fetched and summarized by a helper.

## 7. Recommendation

Specify virtual card controls with these owner-accepted decisions:

1. The system answers the external processor's approve/decline requests from card state and limits.
2. It declines when it cannot check.
3. Cardholders are individual consumers.
4. Ops/compliance can view and compliance-freeze, with a second person to unfreeze.
5. Closing a card is included.
6. The specification requires the processor to decline on timeout, with any stand-in approval off, and a response target well under 2 seconds. Accepted cost: an outage refuses every purchase.
7. A compliance freeze covers the whole customer, who can only view history and freeze cards while it is active (corrected during specification, 2026-12-11).
8. Limits and history use processor notices of final amounts, cancellations, expired holds and refunds, as well as approvals.
9. EU jurisdiction, EUR only.
10. Freeze and close stop only new approvals; earlier charges and refunds are still recorded and shown.
11. AI rules go in `homework-3/.claude/CLAUDE.md`.

Major tradeoff: a richer specification with strict latency, availability and concurrency requirements, at the cost of more breadth to cover, including a second incoming flow for processor notices.

Rejected: dispute intake (depends on unresearched network and legal timelines), spending caps and alerts (less compliance and ops material), processor-side decisions (weaker performance and concurrency requirements), approving small amounts on failure or freeze-aware stand-in approval (weaker guarantees), tracking approvals only (limits drift), and card-only or staff-chosen freeze scope (a workaround, or two rule sets).

Outcome: ready-for-specify

Next action: write `homework-3/specification.md`, then `agents.md`, `.claude/CLAUDE.md` and `README.md`, from this brief.

## 8. Open questions

- Regulatory references (GDPR, PCI DSS and any EU payment rules) are unchecked | risk of wrong claims | nonblocking | check primary sources or label as assumptions | unassigned.
- Performance and availability targets have no evidence beyond processor timeouts | targets may look arbitrary | nonblocking | label as assumed targets and explain each | Yuliya Izmaylova.
- Processor notice behavior is not verified | edge cases may be missed or misstated | nonblocking | check one processor's documentation while writing the specification | unassigned.
