# API Reference

Base URL: `http://localhost:8000`. All request and response bodies are JSON unless noted (`/tickets/import` takes multipart form data). Interactive docs: `/docs`.

## Models

### Ticket (response)

| Field | Type | Notes |
|---|---|---|
| `id` | UUID | server-generated |
| `customer_id` | string | 1-200 chars |
| `customer_email` | email | max 254 chars |
| `customer_name` | string | 1-200 chars |
| `subject` | string | 1-200 chars |
| `description` | string | 10-2000 chars |
| `category` | enum | `account_access`, `technical_issue`, `billing_question`, `feature_request`, `bug_report`, `other` (default) |
| `priority` | enum | `urgent`, `high`, `medium` (default), `low` |
| `status` | enum | `new` (default), `in_progress`, `waiting_customer`, `resolved`, `closed` |
| `created_at`, `updated_at` | datetime (UTC) | server-managed |
| `resolved_at` | datetime \| null | set when status becomes `resolved`/`closed`; cleared when status moves to any other value |
| `assigned_to` | string \| null | 1-200 chars |
| `tags` | string[] | max 20 tags, 1-50 chars each |
| `metadata` | object | `source` (`web_form`, `email`, `api`, `chat`, `phone`), `browser` (≤200 chars), `device_type` (`desktop`, `mobile`, `tablet`); all optional |
| `manual_overrides` | string[] | `category` / `priority` that were set by a client (on create or PUT); auto-classify skips them unless forced |
| `classification` | object \| null | last auto-classification: `category`, `priority`, `confidence` (0-1), `reasoning`, `keywords_found`, `classified_at` |

### Create payload (`POST /tickets`, and each record of an import)

- **Required:** `customer_id`, `customer_email`, `customer_name`, `subject`, `description`.
- **Optional:** `category`, `priority`, `status`, `assigned_to`, `tags`, `metadata` (same rules as the Ticket fields above).
- **Omit `category` and `priority`** to let the classifier decide. Any value you send, including the default, is recorded in `manual_overrides`.
- Unknown fields, including `id`, `created_at`, `updated_at` and `resolved_at`, are rejected with `400 validation_error`.

### Update payload (`PUT /tickets/{id}`)

Same fields as the create payload, all optional. At least one field is required. Only `assigned_to` may be `null`.

### Whitespace handling

Leading and trailing whitespace is trimmed at the API boundary, then values are validated strictly.

- **Body fields (JSON, and CSV/XML cells):** all text fields and enum values (`category`, `priority`, `status`, `metadata.source`, `metadata.device_type`) are trimmed first, so `" bug_report "` is accepted. Length limits apply to the trimmed text, and an unknown value is still rejected (enums are case-sensitive).
- **List filters (`category`, `priority`, `status`, `assigned_to`, `tag`, `q`):** trimmed before use. A whitespace-only filter means "no filter".
- **`assigned_to` on update:** `"   "` is rejected with 400; only an explicit `null` un-assigns.

### Error format

```json
{ "error": { "code": "validation_error", "message": "request validation failed",
             "details": [ { "field": "customer_email", "message": "value is not a valid email address: ..." } ] } }
```

`details` is present for validation errors only.

| Status | Code | When |
|---|---|---|
| 400 | `validation_error` | invalid body, query or path (malformed UUID, unknown field, bad enum, PUT with no fields) |
| 400 | `invalid_file` | import file cannot be used: unsupported or undetectable format, not UTF-8, malformed, empty, duplicate or missing CSV columns, XML with DTD/entities, more than 1000 records |
| 400 | `no_valid_records` | import file was read but no record was valid; body also includes `summary` |
| 404 | `not_found` | unknown ticket id or unknown route |
| 405 | `method_not_allowed` | HTTP method not supported on that route |
| 411 | `length_required` | `POST /tickets/import` without a `Content-Length` header (for example a chunked upload) |
| 413 | `file_too_large` | import file larger than 5 MiB |
| 500 | `internal_error` | unexpected error (details are only in the server log) |

---

## POST /tickets

Create a ticket.

Query parameters:
- `auto_classify=true`: classify immediately after creation. Category/priority you sent are kept (they are in `manual_overrides`).
- `force=true`: only has an effect with `auto_classify=true`. Ignores the category/priority sent in the request and classifies everything. The ticket's `manual_overrides` is empty afterwards.

```bash
curl -i -X POST "localhost:8000/tickets?auto_classify=true" -H 'Content-Type: application/json' -d '{
  "customer_id": "CUST-1", "customer_email": "jane@example.com", "customer_name": "Jane Doe",
  "subject": "Cannot login", "description": "I can'"'"'t access my account, the password is rejected",
  "tags": ["vip"], "metadata": {"source": "web_form", "device_type": "desktop"}
}'
```

`201 Created`, header `Location: /tickets/{id}`, body = Ticket (with `classification` set when `auto_classify=true`). `400` invalid body.

## POST /tickets/import

`multipart/form-data` with:
- `file` (required): a `.csv`, `.json` or `.xml` file.
- `format` (optional form field): `csv`, `json` or `xml`. Case-insensitive and trimmed. Blank or absent means the format is taken from the file extension. An unknown value gives `400 invalid_file`.

Query parameters:
- `auto_classify=true`: classify each created ticket.
- `force=true`: only with `auto_classify=true`. Ignores the category/priority given in the file and classifies everything.

Limits:
- The request must include `Content-Length`. Chunked uploads get `411 length_required`.
- File size is at most 5 MiB, otherwise `413 file_too_large`.
- At most 1000 records, otherwise `400 invalid_file`.

```bash
curl -i -F file=@demo/sample_tickets.csv "localhost:8000/tickets/import?auto_classify=true"
```

Illustrative response (`201`):

```json
{ "format": "csv", "total": 3, "successful": 2, "failed": 1,
  "errors": [ { "record": 2, "errors": [ { "field": "customer_email", "message": "value is not a valid email address: ..." } ] } ],
  "created_ids": ["...", "..."] }
```

- `record` is the 1-based position of the record in the file (CSV data row, JSON array item, XML `<ticket>` element).
- `201` if at least one ticket was created. Valid records are imported even when others fail.
- `400 no_valid_records` if no record was valid. The body is the same summary under `summary`.
- `400 invalid_file` for file-level problems. No summary is returned.

**Formats**

- **CSV**: header row required. Column names are matched after trimming whitespace.
  - Required columns: `customer_id, customer_email, customer_name, subject, description`. A missing one gives `400 invalid_file`. A duplicate column gives `400 invalid_file`.
  - Optional columns: `category, priority, status, assigned_to, tags` (`;`-separated), `metadata.source`, `metadata.browser`, `metadata.device_type`.
  - A blank optional cell means "not provided". A blank required cell fails that record.
  - An unknown column, or a row with more or fewer cells than the header, fails that record.
- **JSON**: a top-level array of ticket objects, or an object with a `tickets` array. Any other top-level shape gives `400 invalid_file`. A non-object item fails that record.
- **XML**: `<tickets>` with `<ticket>` children. A single `<ticket>` as the root is also accepted. Other children of the root are ignored. Each field is a child element, with `<tags><tag>…</tag></tags>` and `<metadata><source>…</source></metadata>`.
  - A DTD or entity declaration gives `400 invalid_file`. Malformed XML gives `400 invalid_file`.
  - These fail only the record they appear in: a duplicate element, a nested element inside a field, a `<tags>` child that is not a text-only `<tag>`, a nested or duplicate element inside `<metadata>`, and an unknown field name.
  - Record-level failures from the XML structure are reported with `"field": "body"`.

The demo files `demo/sample_tickets.{csv,json,xml}` leave `category` and `priority` blank on about half of their rows (for example 25 of 50 CSV rows), so auto-classify fills them in.

### Import outcome

```mermaid
flowchart TD
    A["POST /tickets/import"] --> B{"Content-Length sent?"}
    B -- no --> E411["411 length_required"]
    B -- yes --> C{"Declared size over 5 MiB?"}
    C -- yes --> E413["413 file_too_large"]
    C -- no --> D{"Format known and file parsable?"}
    D -- no --> E400["400 invalid_file"]
    D -- yes --> F["Validate each record"]
    F --> G{"At least one valid record?"}
    G -- no --> H["400 no_valid_records, with summary"]
    G -- yes --> I["201 summary: total, successful, failed, errors"]
```

## GET /tickets

Query (all optional): `category`, `priority`, `status`, `assigned_to` (exact match), `tag`, `q` (case-insensitive substring of subject or description, max 200 chars), `limit` (1-200, default 50), `offset` (≥0). Newest first. Invalid enum values give `400 validation_error`.

```bash
curl "localhost:8000/tickets?category=billing_question&priority=high&limit=10"
```

```json
{ "items": [ { "...": "Ticket" } ], "total": 42, "limit": 10, "offset": 0 }
```

## GET /tickets/{id}

```bash
curl localhost:8000/tickets/0b6f6f2e-5d3a-4d0f-9f77-3a1e6a1c7a11
```

`200` Ticket · `400` malformed id · `404` unknown.

## PUT /tickets/{id}

Updates only the fields you send (at least one). `assigned_to: null` un-assigns. Other fields may not be null. `metadata`, if sent, replaces the whole object. Setting `category` or `priority` to a value different from the current one adds it to `manual_overrides`. Setting `status` to `resolved` or `closed` sets `resolved_at`. Any other status clears it.

```bash
curl -X PUT localhost:8000/tickets/$ID -H 'Content-Type: application/json' \
     -d '{"status": "resolved", "assigned_to": "agent.anna"}'
```

`200` Ticket · `400` invalid or empty body · `404` unknown.

### Status lifecycle and `resolved_at`

Any status can be set at any time (there is no enforced state machine); `resolved_at` follows the status automatically.

```mermaid
stateDiagram-v2
    [*] --> new: POST /tickets
    new --> in_progress
    in_progress --> waiting_customer
    waiting_customer --> in_progress
    in_progress --> resolved: resolved_at = now
    resolved --> closed: resolved_at kept
    resolved --> in_progress: reopen, resolved_at = null
    closed --> in_progress: reopen, resolved_at = null
    closed --> [*]: DELETE
```

## DELETE /tickets/{id}

```bash
curl -i -X DELETE localhost:8000/tickets/$ID
```

`204` no body · `404` unknown (including a second delete).

## POST /tickets/{id}/auto-classify

Classifies from `subject` + `description` and stores the result in `classification`. Fields in `manual_overrides` are skipped. Query: `force=true` also overwrites manual overrides and clears them.

```bash
curl -X POST localhost:8000/tickets/$ID/auto-classify
```

Response for the ticket created in the `POST /tickets` example:

```json
{ "ticket_id": "…", "category": "account_access", "priority": "urgent", "confidence": 0.95,
  "reasoning": "category 'account_access' (score 5 of 5) from keywords: can't access, login, password; priority 'urgent' from keywords: can't access",
  "keywords_found": ["can't access", "login", "password"],
  "applied_fields": ["category", "priority"], "skipped_fields": [] }
```

`skipped_fields` lists fields not changed because a human set them. The suggestion is still returned. `200` ClassificationResponse · `400` malformed id · `404` unknown. Every decision is logged (logger `tickets.classification`, ids and labels only).

### Classification rules

- **Text:** subject and description are combined, lower-cased, and matched as whole words. Each keyword counts once.
- **Priority:** the first level with any match wins, in order urgent (`can't access`, `critical`, `production down`, `security`, `urgent`) → high (`important`, `blocking`, `asap`) → low (`minor`, `cosmetic`, `suggestion`). No match → `medium`.
- **Category:** each keyword has a weight. The category with the highest total score wins. Ties are broken in the order account_access, billing_question, bug_report, technical_issue, feature_request. No match → `other`.
- **Confidence:** the mean of the category confidence and the priority confidence, rounded to 2 decimals.
  - Category confidence: `share × (0.5 + 0.5 × min(1, score/3))`, where `share` is the winner's score divided by the total score. It is 0.2 when nothing matched.
  - Priority confidence: 0.9 on a keyword match, 0.5 for the default.

```mermaid
flowchart TD
    T["subject + description, lower-cased"] --> P{"urgent keywords?"}
    P -- yes --> U["priority = urgent"]
    P -- no --> H{"high keywords?"}
    H -- yes --> PH["priority = high"]
    H -- no --> L{"low keywords?"}
    L -- yes --> PL["priority = low"]
    L -- no --> PM["priority = medium"]
    T --> S["Score every category by keyword weights"]
    S --> M{"Any match?"}
    M -- yes --> W["Highest score wins, ties by fixed order"]
    M -- no --> O["category = other"]
    U & PH & PL & PM & W & O --> R["confidence = mean of category and priority confidence"]
```
