---
status: Accepted
owner: "Yuliya Izmaylova"
reviewers: []
updated_at: "2026-12-11"
---

# 0002 — Build one service split into modules

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** Yuliya Izmaylova

## Context

Cards, decisions, notices, compliance and audit change related data and must stay consistent.

## Decision drivers

- Freeze, limit and audit changes must be atomic
- Low decision latency
- Small scope

## Considered options

1. **One modular service** — in-process calls, one transaction.
2. **Separate services** — independent scaling, distributed consistency to handle.

## Decision outcome

**Chosen:** Option 1, because one transaction covers a decision and its audit record.

## Consequences

**Positive**
- No network calls between modules on the decision path.

**Negative**
- All modules deploy and fail together.

**Neutral**
- Module boundaries allow a later split.

## Links

- Brief: [idea-brief.md](../idea-brief.md)
- Architecture map: [architecture-map.md](../architecture-map.md)
- Related ADR: [0003](0003-keep-card-state-in-one-database-without-cache.md)
