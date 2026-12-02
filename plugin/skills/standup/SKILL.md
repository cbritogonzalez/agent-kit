---
name: standup
description: Prepare the daily standup — what the user did on the previous work day and what they can pick up today — from git commits, PRs authored and reviewed, review requests and Linear issues. Use when the user says "standup", "prep my standup", "what did I do yesterday", "what's on for today", or similar.
argument-hint: "[YYYY-MM-DD of the day to report on]"
---

# Daily standup

## 1. Pick the day

The day to report on is the **previous work day**: Monday reports on Friday, every other day on the day before. A date argument overrides it. State the date before going on.

`<PREV>` is that date, `<NEXT>` the day after it.

## 2. Gather, all in parallel

From the work repo: `${user_config.work_repo}` if set, else the current directory's git repo. If neither is a git repo, ask which repo to use.

```sh
git fetch -q --all
git log --all --author="$(git config user.name)" --since="<PREV> 00:00" --until="<NEXT> 00:00" \
  --date=format:'%H:%M' --pretty='%ad|%D|%s'
git status --short --branch
gh pr list --author @me --state all --search "updated:>=<PREV>" \
  --json number,title,headRefName,state,isDraft,createdAt,mergedAt,reviewDecision,url --limit 50
gh pr list --state all --search "reviewed-by:@me updated:>=<PREV> -author:@me" \
  --json number,title,author,state,mergedAt,url --limit 50
gh pr list --state open --search "review-requested:@me" \
  --json number,title,author,createdAt,url --limit 50
gh pr checks <N>   # for each of the user's open PRs
```

Linear MCP `list_issues`, `assignee: "me"`:

- `updatedAt: "<PREV>"` — tickets touched since then (status changes, comments).
- `state: "started"` — in progress.
- `state: "unstarted"`, `orderBy: "updatedAt"`, `limit: 10` — the Todo queue.

Ask for `fields: ["title", "status", "priority", "url", "gitBranchName"]`.

Ticket ids come from Linear-style keys (`[a-z]+-\d+`, e.g. `app-2186`) in commit subjects and branch names; uppercase them (`APP-2186`). `Merge pull request #N` commits by the user mean they merged a teammate's PR — that's review work.

Every ticket mentioned needs its Linear title. Tickets not in the lists above (teammates' tickets, merged PRs) — fetch with Linear `get_issue`. A PR without a ticket uses its PR title.

## 3. Write it

Group by ticket, not by commit. Each bullet is one sentence the user can say out loud: what changed for the product, not which files. Fold merges of `develop`, review-fix commits and formatting into the bullet of the work they belong to. Plain language — the audience is the team, not the diff.

Never name a ticket or PR by id alone — always `APP-xxxx "<Linear title>"` (PR #N), so the user has context without opening anything.

```markdown
**Yesterday (<weekday> <PREV>)**
- APP-2186 "<title>" (#N) — <what got done; "PR opened" / "merged" when that happened>
- Reviewed APP-xxxx "<title>" (#N, <author>) — <approved / merged / changes requested>

**Today**
- APP-2186 "<title>" (#N) — <next step: address review, fix failing CI, finish X>
- Review APP-xxxx "<title>" (#N, <author>)
- Next up: APP-xxxx "<title>"  (only if current work is nearly done)

**Blockers**
- <PRs waiting on review for more than a day, failing checks not caused by the user, or "None">
```

What goes under **Today**, in order:

1. The user's open PRs that need action: changes requested, failing checks, merge conflicts.
2. Uncommitted work and the current branch's ticket.
3. Review requests waiting on the user.
4. Linear issues in progress without a PR yet.
5. The top of the Todo queue — only when 1–4 are short.

## Rules

- **Facts only.** Every bullet traces to a commit, PR or Linear issue. No commits and no PR activity on `<PREV>`: say so and ask what they did (meetings, leave, work outside the repo) rather than inventing it.
- Keep it short — a standup is about a minute. At most ~4 bullets per section; merge the rest. Titles stay even when bullets get merged.
- Print the result in the terminal only. Don't post it anywhere or change any Linear status unless the user asks.
