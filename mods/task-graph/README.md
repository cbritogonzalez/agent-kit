# task-graph

A "Task status" pane that draws the task Claude is working on as a graph of its
steps: done, running, waiting on you, blocked or pending, nested under their
parent step. Select a step to read its summary: what was done in it, or what
Claude needs from you to go on.

| | |
| --- | --- |
| `/status-graph` | Opens the pane |
| `ctrl+x p` | Opens or closes the side panel: this pane, with the pins mod's beside it as a tab |

## How it works

- The mod registers a `set_status` tool and adds guidance to the system prompt:
  Claude sends the whole plan when work of more than two steps starts and
  whenever a step changes state.
- A plan can name the issue it is for as `ticket` (e.g. `APP-2562`), or the
  mod reads one from the task's name. The last 20 such plans are kept, and a
  ticket pane, if another mod has one open, shows the plan for its ticket.
- `ctrl+x p` is shared with the pins mod. This hook runs above pins', so it
  passes the key on first and flips the `panel` flag after: both decide from
  the flag as it was before the press.

## Develop

```sh
claude --plugin-dir ./mods/task-graph
claude plugin validate ./mods/task-graph
claude plugin test ./mods/task-graph
```
