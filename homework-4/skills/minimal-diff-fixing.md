# Skill: Minimal-Diff Fixing

1. Change only what the plan (or finding) names. No refactors, renames, formatting sweeps, or new dependencies.
2. One logical change at a time; run the test command after each; stop on red and record the failing output.
3. Keep public function names, routes, and exit codes unchanged unless the plan says otherwise.
4. Prefer the standard library. Validate at the boundary (HTTP handler), enforce invariants in the domain function.
5. Before editing, re-read the target lines; if they differ from the plan's "before", **stop** and report a plan/code mismatch instead of improvising.
6. After editing, show the diff you made (before/after) in your report, with `file:line`.
7. Never edit tests to make them pass.
