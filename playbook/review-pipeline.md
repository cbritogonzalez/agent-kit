# Agent code review people can trust

A single "review this diff" prompt gives a long, confident list in which half
the findings are wrong. What works is a pipeline in which every finding has to
earn its place.

1. **Brief first.** One agent writes down what the change does, the rules it
   introduces, the state and external systems it touches, and how it ships.
   Every reviewer gets that brief, so none of them rediscovers it.
2. **Lenses, chosen per change.** One reviewer per kind of problem
   (correctness, invariants, ordering and concurrency, external systems,
   deploy, security, tests, docs, standards, design). Correctness always runs;
   the rest run only when the change gives them something to look at.
3. **A gaps pass.** After the reviewers, ask what nobody examined: a changed
   file nobody opened, a caller outside the diff, a migration.
4. **Merge.** Drop duplicates, findings already settled in review threads,
   findings with no realistic trigger, and nits a formatter would catch.
5. **Prove or refute.** Every behaviour finding needs a failing test, a
   surviving mutation or an unbroken `file:line` trace from input to failure.
   Otherwise it's dropped.
6. **One outcome each.** Every finding ends fixed in the PR, filed as a
   follow-up issue, or accepted with a reason, and the PR description says
   which.

Later rounds, after fixes, reuse the first brief and run only correctness,
security and invariants over the fix commits. New bugs come from there, and a
full rerun mostly finds nits.

To tune it, edit the lens that should have caught a miss. Keep each lens about
a kind of problem, never about one PR.

In this kit, `/cbg:multi-review` (parallel lenses, gaps check, verification of
blockers and majors) and `/cbg:verify-review` (proof, then a GitHub review)
cover steps 2 to 5, and `/cbg:pr-body` records step 6.
