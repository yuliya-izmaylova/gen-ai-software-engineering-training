# Homework 2: Intelligent Customer Support System

> **Student Name**: Yuliya Izmaylova
> **Date Submitted**: 4.12.2026
> **AI Tools Used**: Claude Code (Claude Sonnet 5.5, Haiku, Opus; subagents and skills - see below), ChatGPT

A support-ticket service: REST API with multi-format bulk import (CSV / JSON / XML), rule-based auto-classification, and a browser UI for agents. Built with **Python 3.9+ / FastAPI**; the UI is plain HTML/CSS/JS served by the same process.

## AI tools used

| Tool / library | Used for |
|---|---|
| **Claude Code** (CLI) | Analysing `TASKS.md`, choosing the stack, writing the API, UI, tests, sample data and docs; running tests and generating screenshots |
| **Claude Sonnet 5.5** | Main session model: application code, tests, `README.md`, `docs/TESTING_GUIDE.md` |
| **Claude Haiku** (subagent, model override) | `docs/API_REFERENCE.md` (API consumers) |
| **Claude Opus** (subagent, model override) | `docs/ARCHITECTURE.md` (technical leads) |
| **`karpathy-reviewer`** (Claude Code subagent, `.claude/agents/code-reviewer.md`) | Independent read-only code review |
| **`/code-review`** (Claude Code skill) | Automated review of the diff; its findings were fixed with regression tests |
| **`update-config`** (Claude Code skill) | Allowing the `mermaid-cli` command for local diagram checks |
| **Mermaid CLI** (`@mermaid-js/mermaid-cli`) | Rendering the docs' Mermaid diagrams to verify syntax and export PNGs |

The application itself does not call any Claude/Anthropic API or SDK; the classifier is deterministic keyword rules. Details and the review history are in [docs/AI_USAGE.md](docs/AI_USAGE.md).

## Features

- Full ticket CRUD with strict validation (email, lengths, enums) and server-managed timestamps
- Bulk import from CSV, JSON and XML with a per-record error report (partial success)
- Auto-classification of category and priority with confidence, reasoning and matched keywords; manual overrides are respected
- Filtering (category, priority, status, assignee, tag, text search) and pagination
- Agent UI: list, filter, create/edit with client-side validation (category/priority default to **Auto**), details, import, classify, and an **Apply suggestion anyway** override for manually set values
- Hardened input handling (XXE-safe XML via defusedxml, 5 MiB / 1000-record import limits, no `innerHTML`, CSP and other security headers)
- 91 tests, **98 % line+branch coverage**

## Architecture

```mermaid
flowchart LR
    Browser["Agent UI<br/>(static HTML/JS)"] -->|REST/JSON| API
    Client["API clients / curl"] -->|REST/JSON| API
    subgraph App["FastAPI process"]
        API["Routes (main.py)"] --> Svc["TicketService"]
        Svc --> Imp["Importers<br/>csv / json / xml"]
        Svc --> Cls["Classifier"]
        Svc --> Repo["TicketRepository<br/>(in-memory, locked)"]
        Imp --> Val["Pydantic models"]
        API --> Val
    end
```

More detail in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Setup and run

```bash
cd homework-2
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt          # runtime only
pip install -r requirements-dev.txt      # + test tooling (needed to run pytest)

uvicorn app.main:app --app-dir src --reload      # http://localhost:8000
```

- **UI:** http://localhost:8000/
- **Interactive API docs (OpenAPI):** http://localhost:8000/docs
- Load sample data: `curl -F file=@demo/sample_tickets.csv "localhost:8000/tickets/import?auto_classify=true"` (or use the **Import** button in the UI). Data lives in memory and is lost on restart.

### Front-end

No build step: files in `src/static/` are served at `/`. Use it by opening the URL above. It calls the API with relative URLs, so there is no CORS setup. Open `/` after starting the server; `/docs` is the Swagger UI. Features: filter by category/priority/status and free-text search, create/edit forms with inline validation, ticket details with classification result and metadata, file import with error summary, and an **Auto-classify** button.

## Tests

```bash
pytest                                                    # all 91 tests
pytest --cov=app --cov-branch --cov-report=term-missing   # coverage
pytest --cov=app --cov-branch --cov-report=html           # htmlcov/index.html
pytest tests/test_performance.py -s                       # print benchmark timings
```

Test dependencies (pytest, pytest-cov, httpx) are only in `requirements-dev.txt`.

## Documentation

- [docs/API_REFERENCE.md](docs/API_REFERENCE.md) - endpoints, parameters, errors
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) - design and security notes
- [docs/TESTING_GUIDE.md](docs/TESTING_GUIDE.md) - test strategy, manual checklist, benchmarks
- [docs/AI_USAGE.md](docs/AI_USAGE.md) - how AI tools were used

## Project structure

```
homework-2/
├── src/
│   ├── app/
│   │   ├── main.py            # app factory, routes, error handlers, security headers
│   │   ├── models.py          # Pydantic models and enums
│   │   ├── service.py         # create/update rules, classification flow, bulk import
│   │   ├── classifier.py      # keyword-based classifier
│   │   ├── repository.py      # thread-safe in-memory store
│   │   ├── config.py          # limits
│   │   └── importers/         # csv_importer, json_importer, xml_importer
│   └── static/                # index.html, app.js, styles.css
├── tests/                     # 8 test modules, conftest.py, fixtures/
├── demo/                      # sample_tickets.{csv,json,xml}, invalid_* files, generator
├── docs/                      # API_REFERENCE, ARCHITECTURE, TESTING_GUIDE, AI_USAGE, screenshots/
├── requirements.txt / requirements-dev.txt
└── pytest.ini
```

## Screenshots

![Agent UI](docs/screenshots/ui.png)

![Test coverage](docs/screenshots/test_coverage.png)

Narrow (mobile) layout, 500 px wide:

<img src="docs/screenshots/ui_mobile.png" alt="Mobile layout" width="300">

Rendered diagrams (also available as Mermaid source in the docs): `architecture.png`, `import_sequence.png`, `classification_flow.png`, `status_lifecycle.png`, `manual_override_flow.png`.

Files: everything above is in `docs/screenshots/` (`ui.png`, `ui_mobile.png`, `test_coverage.png`, and the diagram PNGs).

## Known limitations

- No authentication or rate limiting (out of scope; see ARCHITECTURE.md → Security).
- In-memory storage: single process, data lost on restart.
- Imports are limited to 5 MiB and 1000 records per file; uploads require a `Content-Length` header.
- Classification is keyword-based and can be gamed by crafted text; never use it for security decisions.
