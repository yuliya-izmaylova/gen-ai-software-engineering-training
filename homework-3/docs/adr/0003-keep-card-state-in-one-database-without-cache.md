---
status: Accepted
owner: "Yuliya Izmaylova"
reviewers: []
updated_at: "2026-12-11"
---

# 0003 — Keep card state in one database with no cache

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** Yuliya Izmaylova

## Context

A freeze must apply to the next decision, and two payments must not both pass the same limit.

## Decision drivers

- Freeze takes effect immediately
- Correct limits under concurrency
- Audit saved with each change

## Considered options

1. **One PostgreSQL database, no state cache, row locks, append-only audit table.**
2. **Cache card state for decisions** — faster, but a freeze can be read late.

## Decision outcome

**Chosen:** Option 1, because stale state could approve a payment on a frozen card.

## Consequences

**Positive**
- One consistent source of truth.

**Negative**
- The database is a single point of failure, and its outage declines every payment.

**Neutral**
- A lock wait counts against the response target.

## Links

- Brief: [idea-brief.md](../idea-brief.md)
- Architecture map: [architecture-map.md](../architecture-map.md)
- Related ADR: [0002](0002-build-one-modular-service.md)
