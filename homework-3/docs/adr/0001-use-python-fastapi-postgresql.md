---
status: Accepted
owner: "Yuliya Izmaylova"
reviewers: []
updated_at: "2026-12-11"
---

# 0001 — Use Python, FastAPI and PostgreSQL

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** Yuliya Izmaylova

## Context

The specification needs concrete stack assumptions for agents.md. No code exists.

## Decision drivers

- Familiar stack (homework 2 uses FastAPI)
- Transactions and row locks for freeze and limit correctness

## Considered options

1. **Python 3.12+, FastAPI, PostgreSQL 16+** — familiar and transactional.
2. **Java with Spring Boot** — also mainstream in banking, less familiar here.

## Decision outcome

**Chosen:** Option 1, because it is familiar and meets the transaction needs.

## Consequences

**Positive**
- Less to explain and justify in the specification.

**Negative**
- Latency targets must be proven by load tests, not assumed from the runtime.

**Neutral**
- The specification stays largely stack-independent.

## Links

- Brief: [idea-brief.md](../idea-brief.md)
- Architecture map: [architecture-map.md](../architecture-map.md)
- Related ADR: [0003](0003-keep-card-state-in-one-database-without-cache.md)
