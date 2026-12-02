# Merge danger: door and blast radius

Two lines in every PR description tell a reviewer how careful to be:

- **Door.** Two-way if `git revert` plus a redeploy undoes everything;
  one-way if something survives: applied migrations, rewritten data, a replaced
  stateful resource, a URL or API a customer already uses.
- **Blast radius.** How far a bug in this change reaches: contained, screen,
  feature, app-wide or infra.

A two-way, contained change can get a quick review. A one-way, app-wide one
needs a rollout plan.

Two read-only agents fill these in (`cbg:merge-door`,
`cbg:merge-blast-radius`). The blast-radius agent has to trace consumers
(LSP first, then grep for anything held in strings) rather than judge from the
diff. That is the difference between "changed one helper" and "changed one
helper that every map screen imports".

Generic agents work across repos, but a repo-specific table of "what persists
here" (which buckets, which migration runner, which URLs are public) makes the
door verdict much sharper. Put that table in the repo's `AGENTS.md`.
