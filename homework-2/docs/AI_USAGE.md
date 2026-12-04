# AI Usage

Everything here was produced with Claude Code, driven by prompts from the student, and checked by running the code.

## Documentation - different models per audience (Task 4)

| Document | Audience | Written by |
|---|---|---|
| `docs/API_REFERENCE.md` | API consumers | Claude Haiku (subagent, model override) |
| `docs/ARCHITECTURE.md` | Technical leads | Claude Opus (subagent, model override) |
| `README.md`, `docs/TESTING_GUIDE.md` | Developers, QA | Claude Sonnet (subagent, model override) |

A first draft of all four docs was written by the main session (Sonnet 5.5). Each subagent then re-read the code and rewrote its own document(s); the main session spot-checked the result against the implementation (for example, the auto-classify example in the API reference reproduces the real classifier output).

## Code and tests

- **Application code, tests, sample data, UI:** Claude Sonnet 5.5 in Claude Code, working from `TASKS.md`. Stack choice (FastAPI + plain JS) came from an analysis of the task requirements and security risks.
- **Reviews:** one automated `/code-review` pass and one pass by the `karpathy-reviewer` agent (`.claude/agents/code-reviewer.md`). Findings were fixed with regression tests: manual-override handling on create, upload size pre-check (`Content-Length`), blocking import endpoint, security headers on 500 responses, XML encoding/duplicate handling, requirements split, and the UI "Auto (classify)" option.
- **Verification:** `pytest --cov=app --cov-branch` (91 tests, 98 % coverage); manual `curl` imports of the sample files; headless-Chrome screenshots (`docs/screenshots/`).

## Not verified by automation

The UI's interactive flows (create/edit form, dialogs, import, auto-classify button) were not exercised by a scripted browser test; use the manual checklist in `TESTING_GUIDE.md`.
