# agent-kit

My Claude Code setup as one plugin, **`cbg`**: multi-agent code review, PR
tooling, daily work rituals, and helpers for the Claude setup itself. Beside it,
[mods](#mods) that change Claude Code's own interface, each its own plugin. Also a
[playbook](playbook/) on setting up repos so agents work well in them.

## Install

```sh
claude plugin marketplace add cbritogonzalez/agent-kit
claude plugin install cbg@cbg
claude plugin install pins@cbg         # optional: the pins pane, see Mods
claude plugin install task-graph@cbg   # optional: the task status pane, see Mods
```

Or inside a session: `/plugin marketplace add cbritogonzalez/agent-kit`, then
`/plugin install cbg@cbg`. Auto-update is off for third-party marketplaces;
turn it on under `/plugin` → Marketplaces, or run `claude plugin update cbg@cbg`.

To have every machine install it on its own, add this to `~/.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": {
    "cbg": { "source": { "source": "github", "repo": "cbritogonzalez/agent-kit" } }
  },
  "enabledPlugins": { "cbg@cbg": true, "pins@cbg": true }
}
```

For Claude Code on the web, add the plugin to your account at
claude.ai/customize/plugins.

### Options

Set with `/plugin` → `cbg` → Configure options, or `claude plugin configure cbg@cbg`.

| Option | Used by | Empty means |
| --- | --- | --- |
| `work_repo` | standup, fill-everhour | the current directory's git repo |
| `linear_team` | create-linear-task | ask each time |

## What's inside

### Code review

| | |
| --- | --- |
| `/cbg:multi-review [pr\|branch\|range]` | Up to nine specialist reviewers in parallel, a gaps check, then one report with a verdict |
| `/cbg:verify-review [pr] [B1 M3 \| majors \| all]` | Proves the chosen findings (failing repro or full trace) and posts them as one GitHub review, after asking |
| agents `cbg:review-*` | correctness, security, testing, design, readability, performance, data-compat, operability, frontend |

### Pull requests

| | |
| --- | --- |
| `/cbg:pr-body [pr]` | Writes the PR description: summary, evidence, merge danger, the outcome of every review finding. Uses the repo's template when there is one |
| `/cbg:shrink-pr [pr]` | Cuts a PR down to the smallest diff that still meets its goal |
| agents `cbg:merge-door`, `cbg:merge-blast-radius` | Read-only: can a revert undo this, and what breaks if it's wrong |
| hook `require-pr-attribution` | Blocks `gh` PR or issue comments that lack the Claude Code footer |

### Work rituals

| | |
| --- | --- |
| `/cbg:standup` | Yesterday and today from commits, PRs, reviews and Linear |
| `/cbg:catch-up-session [session-id]` | This session only: what got done, where it stands, what waits on you, what is not pushed, what is still running |
| `/cbg:fill-everhour` | Fills a week's Everhour timesheet from the same sources, 8h a day on Linear tickets |
| `/cbg:create-linear-task` | A Linear issue in the Context / Goal / Scope / Acceptance template |

### Claude setup

| | |
| --- | --- |
| `/cbg:config-page` | Rebuilds an artifact that lists every hook, skill, agent, MCP server, plugin and memory on this machine. Secrets are dropped |
| `/cbg:skill-flow-map` | Rebuilds an interactive map of which `mattpocock/skills` skill to use, and in what order |
| `/cbg:ask` | Answers questions about a codebase or in general, read-only and with evidence |

## Mods

Mods are hooks modules: TypeScript that draws panes and adds commands and tools.
Each is a plugin of its own in `mods/`, installed by name from this marketplace.

| | |
| --- | --- |
| [`pins`](mods/pins/) | Say "pin that" or run `/pin [topic]`: Claude summarizes the idea into a card in a side pane, with **Jump to this point** back to where it was discussed. `/pins` shows or hides the pane |
| [`task-graph`](mods/task-graph/) | A **Task status** pane: Claude keeps the task it is on drawn as a graph of its steps; select one to read what was done in it. `/status-graph` shows or hides it; a button above the prompt shows or hides it with the pins pane |

Skills that keep state (`config-page`, `skill-flow-map`) write it to
`~/.claude/plugins/data/`, so it survives plugin updates.

## Develop

```sh
claude --plugin-dir ./plugin            # load from this checkout; /reload-plugins after edits
claude plugin validate .                # marketplace + plugin manifests
claude plugin validate ./plugin
bash plugin/hooks/require-pr-attribution.test.sh
claude --plugin-dir ./mods/pins         # a mod; it reloads as its files change
claude plugin validate ./mods/pins && claude plugin test ./mods/pins
```

For daily use from the checkout itself, add it as a local marketplace. Edits
then apply on the next session start, without a push:

```sh
claude plugin marketplace add ~/personal/agent-kit
```

## Layout

```
.claude-plugin/marketplace.json   marketplace "cbg"
plugin/
├─ .claude-plugin/plugin.json     plugin "cbg", user options
├─ skills/                        one folder per skill
├─ agents/                        review-*, merge-door, merge-blast-radius
└─ hooks/                         hooks.json, the hook and its tests
mods/
├─ pins/                          plugin "pins": hooks module, contract, tests
└─ task-graph/                    plugin "task-graph": hooks module, contract, tests
playbook/                         notes for people, not loaded by Claude
```
