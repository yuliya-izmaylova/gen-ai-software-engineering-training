# Homework 3: Specification-Driven Design — Virtual Card Controls

**Student:** Yuliya Izmaylova

## Summary

A specification package, with no code, for a regulated EU consumer virtual card feature. Cardholders create, freeze, limit and close cards and view activity; the system approves or declines each payment for an external card processor; compliance officers inspect and freeze Cardholders under a two-person rule.

| Deliverable | File |
|---|---|
| Layered specification | [`specification.md`](specification.md) |
| Agent guidelines | [`agents.md`](agents.md) |
| AI editor rules (Claude Code) | [`.claude/CLAUDE.md`](.claude/CLAUDE.md) |
| This overview | `README.md` |
| How to review the package | [`HOWTORUN.md`](HOWTORUN.md) |

`docs/` holds the working documents behind the specification (idea brief, product spec, glossary, architecture map, decision records, roadmap). They are background; `specification.md` stands alone.

## Rationale

### Why it is written this way

- **Narrow scope, deep treatment.** Issuing, money movement and disputes are excluded so that concurrency, failure and compliance behaviour could be specified precisely.
- **IDs everywhere.** Objectives, criteria, requirements, edge cases, checks and tasks are numbered and linked in `specification.md` §10, so gaps are visible.
- **Business behaviour separate from mechanism.** Acceptance criteria say what an actor observes (§4); how to build it is in §6, so criteria survive a change of design.
- **Rules where a builder would guess.** Decision precedence, counted-amount arithmetic, lock order and idempotency keys are written out.
- **Limits are stated honestly.** The spec does not promise that spending never exceeds a limit, because some charges cannot be blocked.

### How performance targets were chosen

The only external anchor is how long processors wait for a decision (2–6 s in the documentation I checked). A p99 of 800 ms and an internal deadline of 1 s leave margin under the shortest. 99.95% availability follows from failing closed: downtime means declined purchases. The other figures (50 decisions/s, 500 ms writes, 60 s notice freshness, caps and rate limits) are **assumptions** for a modest consumer programme, labelled as such, each with a measurement.

### How verification depth was chosen

Depth follows risk. Money, access and race conditions get property tests, 1,000-iteration concurrency tests, fault injection and daily reconciliation. Compliance behaviour also gets manual review, because a test cannot judge whether a reason is adequate. Every objective maps to at least one check.

## AI usage

### Tools

| Tool | Used for |
|---|---|
| Claude Code (Claude Sonnet 5.5) | Interviewing me, drafting every document, consistency checks |
| SDD (spec-driven development) plugin for Claude Code | A staged workflow: interview, foundation survey, roadmap, specify, clarify |
| Reviewer sub-agents (Claude Opus) | Independent critique, without the conversation history |
| Web search and page fetch | Processor timeout and notice behaviour, regulatory references |

### Workflow and prompts

| Step | Prompt or command | Result |
|---|---|---|
| 1 | "read task, what should we do" | Plan and feature options |
| 2 | `/sdd:interview`, run again at `hard` depth | [Idea brief](docs/idea-brief.md) |
| 3 | `/sdd:survey` | [Architecture map](docs/architecture-map.md) and [decision records](docs/adr/) |
| 4 | `/sdd:roadmap` | [Roadmap](docs/roadmap.md) |
| 5 | `/sdd:specify` | [Product spec](docs/features/virtual-card-controls/spec.md) and glossary |
| 6 | `/sdd:clarify` | 12 ambiguities settled in the product spec |
| 7 | "Write homework-3/specification.md, agents.md, .claude/CLAUDE.md and README.md from the documents in homework-3/docs" | The four deliverables |

### What the reviewers caught

| Review | Examples |
|---|---|
| Stress test of the brief | A compliance freeze on one card could be bypassed by creating a new one; limits counting only approvals would drift; a freeze stops only new approvals |
| Critique of the product spec (8 findings) | Undefined limit period and "available limit"; KPIs stricter than the targets they measured |
| Ambiguity hunt (12 findings) | Whether frozen cards count toward the cap; early or repeated processor messages; no internal decision deadline |

### Who decided what

- **Mine:** the feature, scope and behaviour, chosen by answering the tool's questions, often by accepting its recommendation.
- **Added by the AI while consolidating, not individually approved by me:** decision-reason precedence and the counted-amount formula (`specification.md` §6.4–6.5), the outage fallback record (EC-04, T-14), and smaller defaults such as zero-amount checks and 24-hour idempotency keys.

### Challenges

| Challenge | How it was handled |
|---|---|
| The workflow tool produces its own document format, not the layered one the task asks for | Its output was consolidated into `specification.md` |
| "Decline when unsure" fails if the processor approves on timeout | Checked processor documentation; made processor configuration a precondition |
| Some charges cannot be blocked | The spec promises limits on approvals only |
| Regulatory claims could be wrong | Each reference carries its verification level (§5.5) |

## Industry best practices

| Practice | Where it appears |
|---|---|
| Fail closed on uncertainty | `specification.md` AC-16, §6.4, T-14; `agents.md` §3 |
| Never hold or log full card numbers (tokenisation) | SEC-02, §6.1, T-05, T-06; `agents.md` §4 |
| Append-only audit in the same transaction | AUD-01–04, T-03, T-05 |
| Log retention and searchability | AUD-05, PRV-02, T-25 |
| Segregation of duties (two-person lift) | AC-25a–c, T-22 |
| Reason-gated, recorded staff access | AC-22, AC-23, T-20 |
| Least privilege, deny by default, hide existence | SEC-01, SEC-05, AC-08, T-04 |
| Idempotent writes and duplicate handling | §6.7, AC-15, AC-20a, T-06, T-16 |
| Integer money, no floating point | §6.3, T-02; `.claude/CLAUDE.md` |
| Row locking and fixed lock order | §6.6, AC-04, AC-14, T-13 |
| Signed messages with replay protection | SEC-01, EC-23, T-04 |
| Reconciliation against source records | V-7, T-23 |
| Data minimisation and log redaction | PRV-01, PRV-03, T-06 |
| No "tipping off" to a Cardholder under review | AC-11, §6.4 |
| Measurable service targets and pagination | §5.1 (NFR-01–09) |
| Recovery drills and fault injection | NFR-02, NFR-08, V-6, T-25 |
| Explicit assumptions and open questions | §11 |

### Limits of this work

- Regulatory references (`specification.md` §5.5) were checked only partly, mostly through secondary sources. They are not legal advice.
- Processor behaviour was checked against public documentation, mainly Stripe's; other processors may differ.
- No target has been measured, since nothing is built.
