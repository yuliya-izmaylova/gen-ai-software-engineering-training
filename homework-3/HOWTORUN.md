# How to Review Homework 3

This homework is a specification package. There is **no application to install or run**, as `TASKS.md` asks for documents only.

## Reading order (about 20 minutes)

1. [`README.md`](README.md): summary, rationale, AI usage and best practices.
2. [`specification.md`](specification.md): the graded specification.
3. [`agents.md`](agents.md): rules for an AI agent.
4. [`.claude/CLAUDE.md`](.claude/CLAUDE.md): Claude Code rules.
5. [`docs/`](docs/): optional background.

## Check traceability

Pick an objective in `specification.md` §3 and follow it:

1. Its acceptance criteria in §4.
2. Its tasks and checks in the §10.2 matrix.
3. Those tasks, with their definition of done, in §9.
4. Related edge cases in §8.

From the `homework-3/` folder, these counts should print 26, 26 and 27:

```bash
grep -oE '^\| AC-[0-9]+' specification.md | sort -u | wc -l   # acceptance criteria
grep -c '^#### T-' specification.md                           # tasks
grep -c '^| EC-' specification.md                             # edge cases
```

## Try the rules with Claude Code (optional)

Start Claude Code inside `homework-3/`, so it loads `.claude/CLAUDE.md`, and ask:

> Implement T-02 from specification.md.

It should name the task and its criteria, use integer cents, and write a failing test first. This creates code, so do it on a throwaway branch. It has not been tried for this submission.
