---
name: catch-up-session
description: Catch the user up on the current Claude Code session only — what got done, where it stands now, what waits on their decision, what is not pushed yet, and what is still running or needs cleaning up. Use when the user says "catch me up", "where are we", "what's pending", "status of this session", "what did we do here", or comes back to a session after a break. Not for a day or week across sessions — that is /cbg:standup.
argument-hint: "[session-id — default: this session]"
---

# Catch up on this session

Scope is **this session**: the work done in this conversation and the repos,
branches and worktrees it touched. Nothing else — not other branches, not the
Linear queue, not yesterday.

## 1. Gather, in parallel

**The conversation** is the main source: goal, decisions, questions asked,
findings, what was deferred. If it was compacted, the transcript fills the gaps:

```sh
"${CLAUDE_SKILL_DIR}/session-facts.sh" [session-id]
```

It prints the time span, every user prompt, files written, `cd` targets and
the state-changing commands (commits, pushes, worktrees, PRs, compose, stack).
Read it in full; grep the transcript path it prints for anything else.

**Live state**, for each repo or worktree the session touched (from the
`cd`/`-C` paths and the written files' repos):

```sh
git -C <dir> status --short --branch
git -C <dir> log --oneline @{u}..HEAD 2>/dev/null || git -C <dir> log --oneline origin/develop..HEAD
git -C <dir> stash list
gh pr view --json number,title,state,isDraft,mergeable,reviewDecision,url  # in <dir>
gh pr checks                                                               # if there is a PR
```

Also: `git worktree list` (worktrees this session created), `docker compose ls`
(stacks it started), and the background tasks, agents and monitors it launched
that have not reported back.

If the session's branch names a Linear ticket (e.g. `app-123`), fetch its title
and status with `get_issue`.

## 2. Write it

```markdown
**Session** <start>–<end> (<duration>) · <branch / worktree> · APP-xxxx "<title>"
**Goal** <one line: what the session set out to do>

**Done**
- <outcome, not files; commit sha or PR # where there is one>

**Status**
- <where the work stands right now, one or two bullets>
- Verified: <tests/lint/typecheck that ran after the last edit, and their result> — or what was not run

**Waiting on you**
- <questions asked and not answered, options offered and not picked, review
  findings not triaged — each with the choice in one line>

**Not on the remote**
- <uncommitted files · N commits not pushed · branch without upstream · no PR yet ·
  PR checks failing · openapi spec not regenerated after an API change>

**Loose ends**
- <still running: background agents, monitors, `--watch`es · to clean up:
  worktrees, compose stacks, scratch files · deferred: findings, TODOs, follow-up
  tickets promised but not filed>

**Next step** <the single thing to do next>
```

Leave out any section with nothing in it, except **Not on the remote**: say
"Everything is pushed" so the user knows it was checked.

Then, if the session taught something the memory would want (a gotcha, a
correction the user made, a decision), list it under **Worth remembering** as
one line each — offer, don't write.

## Rules

- **Read-only.** Don't commit, push, open PRs, stop tasks, remove worktrees or
  post anywhere. Name the action; the user decides.
- **Facts only.** Every bullet traces to the conversation, the transcript or
  a command just run. Live state wins over what the conversation remembers —
  say so when they disagree (e.g. "said pushed, but 2 commits ahead").
- Short: at most ~4 bullets a section; it is read in under a minute.
- Never name a ticket or PR by id alone: `APP-xxxx "<title>"` (#N).
- Terminal only.
