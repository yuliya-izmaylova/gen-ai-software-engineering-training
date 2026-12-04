# Testing Guide

## Test pyramid

```mermaid
flowchart TB
    E["Integration / end-to-end - 5 tests<br/>lifecycle, import + classify, concurrency, filtering"]
    A["API + importer tests - 25 + 7 + 6 + 8<br/>HTTP contract, formats, file limits"]
    U["Unit tests - model 15, classifier 20<br/>validation rules, keyword logic"]
    E --- A --- U
    PERF["Performance - 5 benchmark tests (cross-cutting)"]
    style E fill:#ffe0b2
    style A fill:#c8e6c9
    style U fill:#bbdefb
```

## Running

```bash
source .venv/bin/activate
pip install -r requirements-dev.txt      # pytest, pytest-cov, httpx
pytest                                                    # everything (91 tests, ~4 s)
pytest tests/test_categorization.py -v                    # one module
pytest -k "xxe or oversized"                              # by keyword
pytest --cov=app --cov-branch --cov-report=term-missing   # coverage in terminal
pytest --cov=app --cov-branch --cov-report=html           # open htmlcov/index.html
pytest tests/test_performance.py -s                       # show timings
```

Each test gets a fresh in-memory app (`client` fixture), so tests are independent and order-free.

## Test modules

| File | Tests | Covers |
|---|---|---|
| `test_ticket_api.py` | 25 | CRUD, status codes, filters, pagination, UUID validation, upload limits, 500 handling, headers, whitespace normalisation |
| `test_ticket_model.py` | 15 (9 functions, parametrised) | Field validation, enums, lengths, tags, mass-assignment protection |
| `test_import_csv.py` | 7 | Sample file, quoting, tags/metadata mapping, missing columns, ragged rows, BOM/encoding |
| `test_import_json.py` | 6 | Sample file, wrapper object, malformed, partial success, non-object records |
| `test_import_xml.py` | 8 | Sample file, entities, malformed, **XXE / entity bomb**, nesting, declared encoding, duplicate/nested elements |
| `test_categorization.py` | 20 (10 functions, parametrised) | Categories, priority precedence, boundaries, confidence, endpoint, overrides, logging |
| `test_integration.py` | 5 | Lifecycle, import + auto-classify, 20+ concurrent requests, combined filters |
| `test_performance.py` | 5 | Throughput benchmarks (below) |

Coverage: **98 %** line+branch (588 statements, 150 branches; re-run `pytest --cov=app --cov-branch`). Screenshot: `docs/screenshots/test_coverage.png`.

## Sample test data

| Location | Content |
|---|---|
| `demo/sample_tickets.csv` / `.json` / `.xml` | 50 / 20 / 30 valid tickets; about half of each file is intentionally unlabeled (no category/priority) so auto-classify has work to do. Copies live in `tests/fixtures/` |
| `demo/invalid_malformed.json`, `invalid_malformed.xml` | Unparsable files |
| `demo/invalid_missing_columns.csv`, `invalid_empty.csv`, `invalid_not_array.json` | Structural problems |
| `demo/invalid_xxe.xml` | External-entity attack sample (must be rejected) |
| `demo/invalid_records.json` | 10 records, each with a different validation error |
| `demo/mixed_records.json` | 2 valid + 1 invalid record (partial success) |

Regenerate with `python demo/generate_samples.py` (deterministic, fake `example.com` data only).

## Manual testing checklist

- [ ] `uvicorn app.main:app --app-dir src` starts; `/` shows the UI, `/docs` shows the API docs
- [ ] Import `sample_tickets.csv`, `.json`, `.xml` → success toasts, list shows tickets
- [ ] Import `invalid_malformed.json`, `invalid_malformed.xml`, `invalid_xxe.xml`, `invalid_missing_columns.csv`, `invalid_empty.csv`, `invalid_not_array.json`, `invalid_records.json` → clear error message, nothing created
- [ ] Import `mixed_records.json` → "2 of 3", failing record listed
- [ ] Filter by category, priority, status, combined; search text; Clear resets
- [ ] Create ticket with empty/invalid fields → inline errors, no request sent
- [ ] Create a ticket with category and priority left on **Auto (classify)** → created already classified (details show classification)
- [ ] Create a ticket with explicit category/priority → values kept, no classification applied over them
- [ ] Open details → metadata and classification shown
- [ ] Auto-classify → category, priority, confidence bar, reasoning, keywords
- [ ] Edit category manually, click Auto-classify again → "Not applied (set manually)" note with the suggestion shown
- [ ] Click **Apply suggestion anyway** → confirm dialog; accepting overwrites the manual values
- [ ] Import an unlabeled sample with "Auto-classify imported tickets" ticked → tickets get category/priority
- [ ] Set status resolved → "Resolved" date appears; reopen → disappears
- [ ] Delete (with confirm) → ticket gone
- [ ] Stop the server, click a button → friendly "cannot reach the server" error
- [ ] Resize to phone width → single-column layout, no horizontal scroll
- [ ] Ticket with `<script>` / `<img onerror>` text renders as plain text

## Performance benchmarks

Measured on the development laptop (macOS, Python 3.9, in-process `TestClient`; single run, `pytest tests/test_performance.py -s`). The test thresholds are deliberately loose so they are stable.

| Benchmark | Measured | Test limit |
|---|---|---|
| Import 1000 CSV records | 0.14 s | < 5 s |
| 200 sequential creates | 0.27 s | < 5 s |
| 100 concurrent list requests (20 workers) | 0.10 s | < 5 s |
| 1000 classifications | 0.05 s | < 2 s |
| Filtered list over 2000 tickets | 0.012 s | < 1 s |

These measure the application in-process, not network latency; rerun on your machine for your own numbers.
