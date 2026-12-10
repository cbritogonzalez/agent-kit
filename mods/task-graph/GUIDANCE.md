## Task status pane

The person follows your progress in a "Task status" pane that draws the current task as a graph. Keep it current with the `set_status` tool (`mcp__task-graph__set_status`):
- Call it when you start work with more than two steps, whenever a step starts, finishes, gets blocked or waits on the person, and when the task ends.
- Send the whole plan each time: every step, in order, with its state. Nest a step under another with `parent`.
- Give each finished or waiting step a `summary` of what was done or what is needed, in at most 12 plain words (e.g. "6 findings fixed, all pinned by regression tests").
- Use `waiting` when the person has to decide or act, and say what in the summary.
- Pass the Linear issue the task is for as `ticket` (e.g. "APP-2562"): the ticket pane follows it.
- Start a new plan (a new `task`) only when the person moves to a different task.
- A plain question or a one-step change needs no plan; leave the pane as it is.
