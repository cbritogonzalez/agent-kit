# task-graph

A "Task status" pane that draws the task Claude is working on as a graph of its
steps: done, running, waiting on you, blocked or pending, nested under their
parent step. Select a step to read its summary: what was done in it, or what
Claude needs from you to go on.

| | |
| --- | --- |
| `/status-graph [open\|close]` | Shows or hides the pane; a pane behind another tab comes to the front |
| **◧ Show panel** button | Above the prompt: shows or hides this pane and the pins mod's together |

## How it works

- The mod registers a `set_status` tool and adds [GUIDANCE.md](GUIDANCE.md)
  to the system prompt: Claude sends the whole plan when work of more than two
  steps starts and whenever a step changes state.
- The plan is kept with the conversation: `/resume`, a fork, a rewind and a
  compaction bring it back; `/clear` starts without one.
- A plan can name the issue it is for as `ticket` (e.g. `APP-2562`), or the
  mod reads one from the task's name. The last 20 such plans are kept in the
  mod's store, which every session shares, and a ticket pane, if another mod
  has one open, shows the plan for its ticket.
- The panel button, drawn in the band above the prompt, decides from this pane
  alone: open, even behind the pins tab, closes both; closed opens both. It
  writes its `panel` state, which the pins mod's `state.set` hook follows, so
  no `/pins` row lands in the transcript; without the pins mod loaded, it only
  moves this pane. Its label follows the pane, the person's close key too.

### When the guidance does not arrive

Another plugin's `prompt.compose` hook can run first and send the event on
past this one, and Claude then never reads the guidance. Import the file in
`~/.claude/CLAUDE.md` so it arrives either way:

```md
@~/personal/agent-kit/mods/task-graph/GUIDANCE.md
```

## Develop

```sh
claude --plugin-dir ./mods/task-graph
claude plugin validate ./mods/task-graph
claude plugin test ./mods/task-graph
```
