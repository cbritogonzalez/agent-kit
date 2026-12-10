# pins

A side pane of pinned summaries. When an idea has been worked out in a session,
pin it: Claude writes a short card with the idea as it stands, what changed while
iterating on it and any open questions. Each card has **Jump to this point**, which
scrolls the chat back to the message where the idea was first proposed, and
**Unpin**.

| | |
| --- | --- |
| "pin that" | Pins the latest idea under discussion |
| `/pin [topic]` | The same as a command; name a topic to pin that instead |
| `/pins [open\|close]` | Shows or hides the pane; a pane behind another tab comes to the front |
| **◧ Show panel** button | Above the prompt: shows or hides this pane and the task-graph mod's together (that mod's button) |

Pins belong to the conversation: `--resume`, `/resume` or a fork brings them
back, a rewind restores the pins of that point, and `/clear` starts empty. The
pane opens by itself on the first pin when the terminal is at least 144 columns
wide; otherwise use `/pins` or the panel button.

## How it works

- Claude calls the mod's `pin` tool with a title, a markdown summary and an
  **anchor**: a verbatim snippet of its own message where the idea started. The
  mod searches the last 1000 messages for it and stores that message's id; with
  no match it falls back to the last reply before the request.
- **Jump** calls `$.ui.scroll` on that message. A scroll of the chat is only
  allowed in answer to the person's own press. A message lost to compaction, or
  a terminal outside fullscreen, can't be scrolled to; a toast says why.
- `/pin` sends its request with `$.clock.after(0, …)`: a prompt submitted inside
  the command's own hook would wait on the turn that hook holds.
- The tool is answered at `tool.call`, so pinning asks no permission: it only
  writes the pane's state. Its result must be text; an object fails the call.

## Develop

```sh
claude --plugin-dir ./mods/pins
claude plugin validate ./mods/pins
claude plugin test ./mods/pins
```
