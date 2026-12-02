---
name: fill-everhour
description: Fill a week's Everhour timesheet (default last week, Mon–Fri) from the work actually done — git commits, PRs authored and PRs reviewed/merged — with every entry on a Linear ticket and each day summing to exactly 8 hours. Use when the user says "fill my hours", "do my Everhour", "log last week", "timesheet for this week", or similar.
argument-hint: "[last week | this week | YYYY-MM-DD inside the week]"
---

# Fill Everhour from the week's work

Rules that always hold:

- **Linear only.** Every entry goes on a Linear task (`li:` id, `number` like `APP-2186`). Never log on Jira (`jr:`) tasks, even when a Jira mirror of the same ticket exists.
- **Every entry has a ticket.** Work without one (Dependabot merges, tooling, dependency bumps) is folded into a ticket worked on the same day.
- **Mon–Fri, exactly 8h (28800 s) per day.** Half-hour steps; quarter hours only when splitting a short review across tickets.
- **`everhour_log_time` adds to an existing entry** for the same task and date. Never re-log a day blindly.

## 1. Pick the week

No argument or "last week" → the Mon–Fri before the current week. "this week" → the current Mon–Fri. A date → the Mon–Fri containing it. State the dates before going on.

## 2. Gather the work

From the work repo: `${user_config.work_repo}` if set, else the current directory's git repo. If neither is a git repo, ask which repo to use. Run all in parallel:

```sh
git fetch -q --all
git log --all --author="$(git config user.name)" --since=<MON> --until=<SAT> \
  --date=format:'%a %F %H:%M' --pretty='%ad|%D|%s'
gh pr list --author @me --state all --search "updated:>=<MON>" \
  --json number,title,headRefName,state,createdAt,mergedAt --limit 100
gh pr list --state all --search "reviewed-by:@me updated:>=<MON> -author:@me" \
  --json number,title,headRefName,author,mergedAt --limit 100
```

`Merge pull request #N` commits authored by the user mean they merged a teammate's PR — count those as review time. Ticket ids come from Linear-style keys (`[a-z]+-\d+`, e.g. `app-2186`) in commit subjects and branch names; uppercase them (`APP-2186`). For a merged teammate PR, look up its branch with `gh pr view N --json headRefName,title`.

## 3. Check what's already logged

`everhour_get_my_timesheet` with any date in the week. Use `dailyTime[].time` per day — never sum `taskTime`. For each day, the time left to fill is `28800 - dailyTime`. A day already at 8h is skipped; tell the user. A day with time off or partial entries only gets the remainder.

## 4. Build the plan

Spread each day's hours over that day's tickets by commit volume and the time span between commits; gaps between commits belong to the ticket worked on either side. Rough weights:

| Work | Typical share |
| --- | --- |
| Main feature/fix commits | bulk of the day |
| Opening a PR, media, merging develop | 0.5–1h |
| Reviewing + merging a teammate's PR | 0.25–0.5h on *their* ticket |
| Dependabot batch, version bumps | fold into a same-day ticket |

A day with no commits at all: ask the user what they did (meeting day, leave, work outside the repo) rather than inventing entries. Today counts only up to now — say so if the week includes today.

Show the plan as one table per day (ticket, short description, hours) plus weekly totals per ticket, and **wait for the user's confirmation** before logging.

## 5. Resolve and log

For each ticket: `everhour_search_tasks` with `APP-xxxx`; take the result whose `number` matches exactly and whose `id` starts with `li:`. If none matches, stop and tell the user — don't substitute a Jira task.

Then `everhour_log_time` for every entry in parallel: `task_id` (the `li:` id), `time` in seconds, `date`, and a short `comment` describing the work.

## 6. Verify

Re-read `everhour_get_my_timesheet` and confirm every Mon–Fri `dailyTime` is exactly 28800. Report the final table. If a day is off, fix it with `everhour_update_time_entry` (which sets, not adds) and re-verify.
