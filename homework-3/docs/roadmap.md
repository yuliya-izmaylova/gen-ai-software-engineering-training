---
status: living
updated_at: "2026-12-11"
---

# Roadmap — virtual card controls

> **A decomposition, not a promise.** The order a team would build the specified system in. Homework 3 delivers the specification only. No dates, no scores. Source paths are relative to this folder.

## Destination

A consumer controls their own virtual cards, every payment decision respects those controls, and compliance can stop and trace a customer's activity.

## Steps

| # | Step | Source | Size | Status |
|---|---|---|:---:|---|
| 1 | Project skeleton: the service builds, boots, runs its tests and migrations | architecture-map.md §Stack | S | idea |
| 2 | Card lifecycle with audit: create, freeze, unfreeze, close ([spec](features/virtual-card-controls/spec.md)) | idea-brief.md §3. Users | M | spec'd |
| 3 | Limits and payment decisions, including duplicate requests and timeouts ([spec](features/virtual-card-controls/spec.md)) | idea-brief.md §7. Recommendation | L | spec'd |
| 4 | Processor notices and transaction history ([spec](features/virtual-card-controls/spec.md)) | idea-brief.md §7. Recommendation | L | spec'd |
| 5 | Ops views and customer-wide compliance freeze with second-person removal ([spec](features/virtual-card-controls/spec.md)) | idea-brief.md §3. Users | M | spec'd |

## Not yet specified

None identified.

## Out of scope

- Card issuing — handled outside this system.
- Money movement and settlement — only the processor's notices are recorded.
- Business and employee cards — consumers only.
- Card replacement and disputes — kept out to keep the specification manageable.

## Open decisions

| # | Question | Type | Owner | Blocks |
|---|---|:---:|:---:|:---:|
| D1 | Which notices does a processor send for final amounts, cancellations, expired holds and refunds, and can they arrive late, twice or out of order? | research | agent | 4 |
| D2 | Which GDPR, PCI DSS and EU payment rules apply to the stated requirements? | research | agent | 5 |

## Decisions so far

- Decline when the card cannot be checked; the processor declines on timeout → [`idea-brief.md` §7](idea-brief.md)
- A compliance freeze covers the whole customer → [`idea-brief.md` §7](idea-brief.md)
- Python, FastAPI, PostgreSQL → [ADR 0001](adr/0001-use-python-fastapi-postgresql.md)
- One modular service → [ADR 0002](adr/0002-build-one-modular-service.md)
- One database, no card state cache → [ADR 0003](adr/0003-keep-card-state-in-one-database-without-cache.md)

## Dependency graph

```mermaid
flowchart LR
  s1["1 - Skeleton"] -->|needs a project to build into| s2["2 - Card lifecycle"]
  s2 -->|needs card state and audit| s3["3 - Payment decisions"]
  s3 -->|needs approved authorizations to update| s4["4 - Notices and history"]
  s3 -->|freeze must be enforced on decisions| s5["5 - Compliance"]
```

## Execution path

| Wave | Steps | Zone per step (why parallel-safe) | Unlocks |
|:---:|---|---|---|
| 1 | 1 | repository root (new) | 2 |
| 2 | 2 | src/cards/ (new), src/audit/ (new) | 3 |
| 3 | 3 | src/authorization/ (new) | 4, 5 |
| 4 | 4 ∥ 5 | 4: src/notices/ (new) · 5: src/compliance/ (new) | none |

## Shipped

| Step | Shipped | Link |
|---|---|---|
