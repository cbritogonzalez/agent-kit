---
name: verify-review
disable-model-invocation: true
description: Follow-up to /cbg:multi-review — verify a chosen scope of its findings (default Blockers and Majors) with evidence, repro steps and fixes, then post them as a GitHub PR review with a summary table and inline comments.
argument-hint: "[pr] [scope: B1 M3 | blockers | majors | minors | all]"
---

# Verify and post a review

`$ARGUMENTS`: an optional PR number, then an optional **scope**. With no PR number, use the PR that the `/cbg:multi-review` report in this conversation covered, or else the PR for the current branch.

Input is the `/cbg:multi-review` report already in this conversation. No report in context → stop and tell the user to run `/cbg:multi-review <pr>` first.

## 0. Set the scope

Give every finding in the report an ID by severity, numbered in report order: Blockers `B1, B2…`, Majors `M1…`, Minors `Mi1…`, Nits `N1…`. IDs are case-insensitive.

A scope is any mix of IDs and severity words. Exclude with a leading `-`:

| Scope | Verifies |
|---|---|
| _(none)_ | every Blocker and Major |
| `B1 M3` | exactly those findings |
| `blockers`, `majors`, `minors`, `nits` | every finding of that severity |
| `all` | everything except nits |
| `majors -M2 Mi4` | every Major except M2, plus Mi4 |

If the scope came in `$ARGUMENTS`, list the findings it selects and go on. If it didn't, show every finding as `ID · severity · file:line · issue`. Then ask with `AskUserQuestion` (header "Scope"): **Blockers + Majors (Recommended)**, **Blockers only**, **Blockers + Majors + Minors**. Typing IDs into the free-text answer gives an explicit list.

An ID that isn't in the report → say so and ask again. The selected findings are **in scope**. Everything after this step works on the in-scope findings only.

You prove findings; you do not fix the PR. Nothing you write is committed or pushed to the PR branch.

## 1. Pin the PR

```sh
gh pr view <n> --json number,url,headRefOid,headRefName,author,state
```

- Not open → stop.
- Record `headRefOid`. Every line number you cite and post must match this commit. If the review ran on an older head, check each cited line again against this one.
- Read the existing review threads (`gh api repos/{owner}/{repo}/pulls/<n>/comments`). If a finding is already raised there, link that thread in its evidence and don't open a duplicate inline comment.

## 2. Check out the PR head

Verify in a detached worktree in the scratchpad, never in the user's main checkout:

```sh
git fetch origin pull/<n>/head
git worktree add --detach <scratchpad>/verify-pr-<n> <headRefOid>
```

Follow the repo's `AGENTS.md` / `CLAUDE.md` for running tests. If the test runner is a container that mounts the main checkout, it is not running the worktree's code. Use the repo's documented worktree route, or ask the user before touching the main checkout.

## 3. Verify every in-scope finding

Keep each finding's ID from step 0. Work through them **one at a time**: repros often share a database or container, so parallel runs collide. For each one:

1. **Trace.** Open the cited code at the PR head. Follow callers and callees until you can name the concrete input that reaches the failing line, with every hop as a `file:line`.
2. **Go red.** Build the smallest repro that fails on this bug: a unit test, a script, a request against the local stack. Run it at the PR head. Keep the exact command and the trimmed output that shows the failure. Repro files stay in the worktree or the scratchpad.
3. **Fix.** Write the concrete recommended fix. If the repro is a test and the fix is small, apply the fix in the worktree, show the repro goes green, then revert it. That sets `fix_verified`.
4. **Grade.** Give the finding exactly one outcome:

| Outcome | Meaning | Posted |
|---|---|---|
| **Reproduced** | the repro went red at the PR head | yes |
| **Traced** | running it is impractical (prod-only infra, cost, external service), but the trace is unbroken from input to failure | yes |
| **Downgraded** | it's real, but its actual severity falls below every severity in scope | no; list it for the user |
| **Refuted** | the repro stayed green, or the trace breaks (unreachable, already handled, misread) | no; list it for the user with the reason |

Severity can move in either direction: a Major that loses data becomes a Blocker. A finding re-graded to a severity that is still in scope is posted at its new severity. For example, with `minors` in scope, a Major that turns out Minor is posted as a Minor.

Steps to reproduce are mandatory for both **Reproduced** and **Traced**. Write them as numbered steps a reviewer can follow without you: setup, the action, what to observe.

**Done when** every listed finding has an outcome, and every posted finding has a trace, steps to reproduce and a fix. Reproduced findings also need the repro command and output.

## 4. Build the review

Write `<scratchpad>/verify-pr-<n>.findings.json`:

```json
{
  "summary": "2–3 sentences: what the PR does, what verification found, the main risk.",
  "event": "REQUEST_CHANGES",
  "findings": [
    {
      "id": "B1",
      "severity": "Blocker",
      "category": "correctness",
      "title": "Short claim, under ~70 chars",
      "status": "Reproduced",
      "path": "api/foo/bar.py",
      "line": 42,
      "start_line": 38,
      "side": "RIGHT",
      "problem": "One or two sentences: what goes wrong and who is hit.",
      "evidence": "Markdown: the file:line trace, plus the repro command and trimmed output in fenced blocks.",
      "repro": ["Step one", "Step two", "Observe …"],
      "fix_summary": "One line for the summary table.",
      "fix": "Markdown: the recommended change, with a short snippet if useful.",
      "suggestion": "Optional. Exact replacement text for lines start_line..line, for a GitHub one-click suggestion.",
      "fix_verified": true
    }
  ]
}
```

- `severity`: `Blocker`, `Major`, `Minor` or `Nit`, after re-grading. `id` is the ID from step 0.
- `event`: `REQUEST_CHANGES` if any posted Blocker, otherwise `COMMENT`. The script changes it to `COMMENT` on the user's own PR, because GitHub rejects the other events there.
- `line` / `start_line` anchor the comment on the most damning lines, not the whole function. `side` is `RIGHT` (new code) unless the bug is in a deleted line (`LEFT`). Omit `start_line` for a single line.
- Include `suggestion` only when the fix replaces exactly those lines. It then appears as a one-click suggestion.

Then build the payload. The script fetches the PR's diff hunks and checks every anchor. A finding whose anchor isn't commentable moves into an "Outside the diff" section of the review body, with full details:

```sh
python3 "${CLAUDE_SKILL_DIR}/build_review.py" --pr <n> \
  --findings <scratchpad>/verify-pr-<n>.findings.json \
  --out <scratchpad>/verify-pr-<n>.payload.json
```

It prints a Markdown preview of the review.

## 5. Confirm, then post

Posting is outward-facing. Show the user the preview, plus every Downgraded and Refuted finding with its ID and a one-line reason. Also list the IDs left out of scope, so a skipped finding is never silent. Then ask with `AskUserQuestion`: post as built, post as a plain `COMMENT`, or don't post. Apply any edits they ask for to the findings file and rebuild.

On a yes, post the payload. Use a literal absolute path: PR-attribution hooks can't resolve relative or `$var` paths.

```sh
gh api repos/{owner}/{repo}/pulls/<n>/reviews --input /abs/path/to/verify-pr-<n>.payload.json --jq .html_url
```

A 422 response names the comment it rejected. Fix that anchor in the findings file, rebuild, and post again. Never post the review piece by piece.

## 6. Clean up and report

```sh
git worktree remove --force <scratchpad>/verify-pr-<n>
```

Tell the user the review URL, the counts by outcome (reproduced / traced / downgraded / refuted), and the out-of-scope IDs.
