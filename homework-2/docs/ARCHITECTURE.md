# Architecture

Audience: technical leads reviewing the design. Every statement below is traceable to
`src/app/` and `src/static/app.js`; limits come from `src/app/config.py`.

## 1. High-level view

A single FastAPI process serves both the JSON API and the static UI. Layers are strictly
one-directional: routes -> service -> (importers, classifier, repository). Pydantic models are
the shared validation contract.

```mermaid
flowchart TB
    subgraph Clients
        UI["Browser UI<br/>src/static (index.html, app.js)"]
        CLI["curl / API consumers"]
    end
    subgraph Process["FastAPI process (uvicorn)"]
        SEM["ServerErrorMiddleware (Starlette)<br/>500 handler re-applies security headers"]
        MW["HTTP middleware _guard_and_harden<br/>import size guard (411/413) + security headers"]
        R["Routes + exception handlers<br/>main.py"]
        S["TicketService<br/>service.py"]
        P["Importers<br/>importers/ (CSV / JSON / XML)"]
        C["Classifier<br/>classifier.py (pure function)"]
        M["Pydantic models<br/>models.py"]
        D[("TicketRepository<br/>dict + RLock, in memory")]
        ST["StaticFiles mount at /"]
    end
    UI --> SEM
    CLI --> SEM
    SEM --> MW --> R
    MW --> ST
    R --> S
    S --> P
    S --> C
    S --> D
    R -. request validation .-> M
    S -. per-record validation (TicketCreate) .-> M
```

## 2. Components

| Component | Responsibility | Notes for reviewers |
|---|---|---|
| `main.py` | App factory `create_app()`, router, exception handlers, HTTP middleware, static mount. | Thin: no business rules. Pydantic 422 is remapped to 400 (`validation_error`); Starlette HTTP errors and unhandled exceptions use the same `{"error": {code, message, details?}}` envelope. All endpoints are sync `def`, so FastAPI runs them in its thread pool. |
| `config.py` | Tunable limits: 5 MiB upload, 1000 records/import, 20 tags, page size 50 (max 200). | Single place referenced by code and tests. |
| `models.py` | Enums, `TicketCreate` / `TicketUpdate` (strict, `extra="forbid"`, whitespace stripped, length limits), `Ticket` read model, classification/import response models. | `TicketUpdate` requires at least one field and rejects explicit `null` except for `assigned_to` (un-assign). |
| `service.py` | Business rules: defaults, `resolved_at` lifecycle, manual-override tracking, classification flow, import orchestration, audit and decision logging. | Owns the override semantics described in section 4. |
| `importers/` | Structural parsing only: bytes -> list of raw records. Field validation is delegated to `TicketCreate`, so all three formats share identical rules. | Returns an `InvalidRecord` marker object for a record it cannot build; raises `ImportParseError` when the file as a whole is unusable. |
| `classifier.py` | Pure function `classify(subject, description)`; weighted keyword tables, precompiled regexes, explicit tie-break order, documented confidence formula. | Deterministic and explainable (`reasoning`, `keywords_found`). |
| `repository.py` | In-memory store: `add`, `get`, `mutate`, `delete`, `list`, `clear`. | Copy-on-read and copy-on-write; `mutate` applies a function to a draft copy and commits it atomically under an `RLock`. |
| `static/` | Dependency-free UI (no build step). | Renders exclusively via `textContent`; no inline script/style so the strict CSP holds. |

### Data model

```mermaid
classDiagram
    class Ticket {
        UUID id
        string customer_id
        string customer_email
        string customer_name
        string subject
        string description
        Category category
        Priority priority
        Status status
        datetime created_at
        datetime updated_at
        datetime resolved_at
        string assigned_to
        string[] tags
        string[] manual_overrides
    }
    class Metadata {
        Source source
        string browser
        DeviceType device_type
    }
    class Classification {
        Category category
        Priority priority
        float confidence
        string reasoning
        string[] keywords_found
        datetime classified_at
    }
    Ticket "1" *-- "1" Metadata
    Ticket "1" *-- "0..1" Classification
```

## 3. Data flows

### 3.1 Create with auto-classification

```mermaid
sequenceDiagram
    participant C as Client
    participant MW as Middleware
    participant R as Route (create_ticket)
    participant S as TicketService
    participant K as Classifier
    participant D as Repository
    C->>MW: POST /tickets?auto_classify=true[&force=true]
    MW->>R: forward
    R->>R: validate TicketCreate (400 validation_error on failure)
    R->>S: create(data, auto_classify, force)
    S->>S: manual_overrides = explicit category/priority in payload<br/>(empty if force and auto_classify)
    S->>D: add(ticket)
    opt auto_classify
        S->>D: mutate(apply)
        D->>K: classify(subject, description) inside apply
        K-->>D: category, priority, confidence, reasoning, keywords
        D->>D: set fields not in manual_overrides, store classification
        S->>S: log decision (ids + labels, applied/skipped)
        S->>D: get(id)
    end
    S-->>R: ticket
    R-->>MW: 201 + Location: /tickets/{id}
    MW-->>C: response + security headers
```

Note: `add` and the classification `mutate` are two separate critical sections, so a concurrent
reader can briefly observe the ticket before classification is applied.

### 3.2 Bulk import

```mermaid
sequenceDiagram
    participant C as Client
    participant MW as Middleware
    participant R as Route (import_tickets, sync def in thread pool)
    participant S as TicketService
    participant P as Parser (csv/json/xml)
    participant M as TicketCreate
    C->>MW: POST /tickets/import (multipart, Content-Length)
    alt no numeric Content-Length (e.g. chunked)
        MW-->>C: 411 length_required
    else Content-Length > 5 MiB + 1 KiB multipart allowance
        MW-->>C: 413 file_too_large (body never parsed)
    else accepted
        MW->>R: forward
        R->>R: detect format (form field "format" or file extension)
        R->>R: read at most 5 MiB + 1 byte (backstop: 413 if exceeded)
        R->>S: import_records(fmt, raw, auto_classify, force)
        S->>P: parse(raw)
        alt file unusable (malformed, empty, > 1000 records, DTD, dup CSV header...)
            P-->>R: ImportParseError
            R-->>C: 400 invalid_file
        else parsed
            loop each record (1-based position)
                alt InvalidRecord marker or not an object
                    S->>S: collect error (record #, "body", reason)
                else
                    S->>M: model_validate(record)
                    alt valid
                        S->>S: create(parsed, auto_classify, force)
                    else invalid
                        S->>S: collect field errors
                    end
                end
            end
            S-->>R: ImportSummary (total, successful, failed, errors, created_ids)
            alt successful == 0
                R-->>C: 400 no_valid_records + summary
            else
                R-->>C: 201 summary (partial success allowed)
            end
        end
    end
```

### 3.3 Re-classify an existing ticket

`POST /tickets/{id}/auto-classify[?force=true]` runs the same `mutate` step as above. The response
reports `applied_fields` and `skipped_fields`; with `force=true` the ticket's `manual_overrides`
are cleared first, so both fields are applied.

## 4. Manual-override model

| Situation | Effect on `manual_overrides` |
|---|---|
| Create or import record **contains** `category` and/or `priority` | Those field names are recorded, on every create, whether or not `auto_classify` is set. Later auto-classification will not overwrite them. |
| Create/import with `auto_classify=true&force=true` | Overrides are not recorded; the classifier sets both fields. (`force` without `auto_classify` has no effect on create/import.) |
| `PUT /tickets/{id}` changes `category`/`priority` to a **different** value | The field is added to `manual_overrides`. Sending the same value does not mark it. |
| `POST /tickets/{id}/auto-classify?force=true` | Clears `manual_overrides`, then applies both fields. |
| UI "New ticket" form | Category and priority selects default to **"Auto (classify)"**. Any field left on Auto is omitted from the payload and the request is sent with `?auto_classify=true`; a field the user picks is sent and therefore protected. The edit form has no Auto option. |

```mermaid
flowchart TD
    A["Ticket create or import record"] --> B{"category or priority present?"}
    B -- yes --> C["Field recorded in manual_overrides"]
    B -- no --> D["Default: other / medium"]
    C --> E{"auto_classify and force?"}
    D --> F{"auto_classify?"}
    E -- yes --> G["Overrides cleared, classifier sets both fields"]
    E -- no --> H["Classification stored, overridden fields kept"]
    F -- yes --> I["Classifier sets both fields"]
    F -- no --> J["Defaults stay until auto-classify is called"]
```

Rationale: a human-supplied value is more trustworthy than a keyword heuristic, but the
classifier's opinion is still stored in `classification` (with confidence and reasoning) so
reviewers can compare.

## 5. Design decisions and trade-offs

| Decision | Why | Trade-off |
|---|---|---|
| FastAPI + Pydantic v2 | Validation, OpenAPI docs and typing from one model definition | 422 remapped to 400 to meet the brief and keep one error envelope |
| Sync `def` endpoints | Work is CPU-bound and short; thread pool avoids blocking the event loop | Concurrency bounded by the thread pool size; adequate for this scope |
| In-memory repository behind a small interface | Zero setup, fast tests | No persistence, single process only. A SQL backend means reimplementing the six repository methods |
| Whole-store `RLock` + copy-on-read/write | Simple and consistent; no torn reads | Serialises writes; `list` is an O(n) scan. A database would replace both |
| Rule-based classifier | Deterministic, explainable, free, easy to test | Misses synonyms and context; can be gamed by keyword stuffing. Rules are data and easy to extend |
| Parsers do structure only, `TicketCreate` validates | One set of rules for API, CSV, JSON and XML | Parsers must map formats onto the JSON shape (e.g. CSV `metadata.*` columns, `;`-separated tags) |
| `InvalidRecord` marker object for unbuildable records | Cannot collide with user data (a magic dict key could); keeps per-record error reporting | One more type to handle in the service |
| Partial-success import | One bad row should not block 999 good ones; summary says what to fix | Not transactional; re-importing a corrected file duplicates rows that already succeeded (no natural key to dedupe on) |
| Explicit category/priority win over auto-classify | Humans know better; `force=true` escape hatch | Extra state (`manual_overrides`) on the model |
| UI served by the API | Same origin (no CORS), one command to run, strict CSP possible | No framework conveniences; fine at this size |

## 6. Security considerations

| Threat | Mitigation in code |
|---|---|
| XXE / entity expansion in XML | Parsed from raw bytes with `defusedxml.ElementTree.fromstring(data, forbid_dtd=True)`; any DTD/entity -> 400. Parsing bytes (not a decoded string) means the encoding declared in the XML prolog is honoured. |
| Ambiguous or smuggled XML/CSV structure | Duplicate child elements in a `<ticket>`, nested elements in scalar fields, non-`<tag>` or nested children in `<tags>`, and nested/duplicate `<metadata>` children produce an `InvalidRecord` for that record. Duplicate CSV headers, missing required columns and malformed CSV (`strict=True`) reject the whole file; rows with too many/too few cells become `InvalidRecord`. |
| Oversized uploads / DoS | Middleware rejects `POST /tickets/import` without a numeric `Content-Length` (411, so chunked transfer cannot bypass the check) and with `Content-Length` above 5 MiB + 1 KiB (413) **before** the body is parsed or spooled. The handler's bounded read (`MAX_UPLOAD_BYTES + 1`) is a backstop. Further caps: 1000 records per file, field length limits, 20 tags; JSON `RecursionError` is caught. |
| Stored XSS via ticket text | UI uses `textContent` only. CSP `default-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'` (omitted only on `/docs`, `/redoc`, `/openapi.json`, which need CDN assets). |
| Clickjacking / MIME sniffing / referrer leaks | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`. Applied by the HTTP middleware to every response, **and** inside the unhandled-exception (500) handler, because Starlette's `ServerErrorMiddleware` sits outside user middleware and its responses would otherwise bypass it. |
| Mass assignment | `extra="forbid"` rejects `id`, timestamps, `resolved_at`, `manual_overrides`, `classification` and any unknown key (including `__proto__`-style keys); no free-form dicts are stored. |
| Information leakage | Generic 500 body; stack trace only in the server log. Audit and decision logs carry ticket ids, field names and labels, not emails or free text. |
| CSV/formula injection | Data is stored verbatim and never exported by this app. If an export is added, prefix cells starting with `= + - @`. |
| **No authentication / authorisation** | **Not implemented.** Any client can read, modify and delete every ticket. Required before real use: API key or OIDC/JWT authentication, role-based authorisation (agent vs. admin), and per-customer data scoping. |
| **No rate limiting** | **Not implemented.** Add at the reverse proxy/API gateway, or with an in-app limiter (per client, stricter on `/tickets/import`). |
| **No TLS / CORS configuration in-app** | Expected to be terminated by a reverse proxy; same-origin UI means no CORS is needed today. |

## 7. Performance considerations

Measured on a developer laptop (in-process, no HTTP), indicative only:

| Operation | Observed | Enforced by `tests/test_performance.py` |
|---|---|---|
| Import 1000 CSV records | ~0.15 s (~0.35 s with `auto_classify`) | < 5 s |
| Classifier throughput | ~15k classifications/s (regexes precompiled at import time) | 1000 in < 2 s |
| Filtered list over ~2000 tickets | ~10 ms | < 1 s |
| 200 sequential creates / 100 concurrent requests | - | < 5 s each |

- `list` takes a snapshot of the store under the lock, then filters outside it (O(n)); only the
  requested page (max 200) is deep-copied. Beyond roughly 100k tickets an indexed database is the
  next step.
- Every read and write deep-copies a `Ticket`; this protects stored state from callers at a small
  CPU cost.
- Writes are serialised by one lock; critical sections are dict operations plus a model copy (and
  one classifier call inside `mutate`).
- Import is processed synchronously in one request: up to 1000 records x (validate + create
  [+ classify]). Large files hold a thread-pool worker for the whole import.

## 8. Known limitations / next steps

| Limitation | Next step |
|---|---|
| No authentication, authorisation or tenant scoping | Add auth middleware/dependency (API key or JWT), roles, and per-customer filtering in the repository |
| No rate limiting | Gateway/proxy limits, or an app-level limiter with a tighter budget for imports |
| In-memory storage: data lost on restart, single process only, O(n) filtering | Implement the repository interface on PostgreSQL (indexes on status/category/priority/assigned_to, full-text search for `q`), then run multiple workers |
| Import is non-transactional and has no deduplication | Optional all-or-nothing mode; idempotency key or natural key (e.g. external ticket id) |
| Large imports run inline in the request | Move to a background job with a status endpoint once limits grow beyond 1000 records |
| Create + auto-classify is not a single atomic step | Classify on the draft before `add` if readers must never see an unclassified ticket |
| Keyword classifier quality | Track override rate (`manual_overrides` vs. `classification`) as a quality signal; extend rule tables or add an ML/LLM classifier behind the same `classify()` signature |
| No optimistic concurrency on `PUT` | Add `ETag`/`If-Match` (version field) to prevent lost updates |
