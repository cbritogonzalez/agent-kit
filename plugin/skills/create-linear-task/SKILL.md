---
name: create-linear-task
description: Create a Linear task (issue) using the user's task template - Context, Goal, Scope, Acceptance criteria, optional Notes and Resources. Use whenever the user says "create a linear task", "make a linear issue", "open a ticket for this", or asks to file work in Linear.
---

# Create a Linear task

Create the issue with the Linear MCP (`save_issue`). Team: the one the user names, else
`${user_config.linear_team}`; if that is empty, ask once (`list_teams` gives the options). Its description follows the template below.

## Template

```markdown
## Context

<Why does this matter? Link to the project, customer request, or related issue.>

## Goal

<One or two sentences on the outcome we want. Not how — what.>

## Scope

**In:**

- 

**Out:**

- 

## Acceptance criteria

- [ ] 
- [ ] 
- [ ] 

## Notes / approach (optional)

<Technical considerations, open questions, design links.>

## Resources (optional)

- Figma / docs / chat thread:
```

## Filling it in

- Replace every `<…>` hint with real content; never leave a hint in the issue.
- Draw the content from the conversation and, when it is about this codebase, from the
  code itself: cite files as `path:line`.
- **Goal** is the outcome, not the implementation; the how goes in **Notes / approach**.
- **Acceptance criteria** are checkable statements, as many as the task needs, not
  necessarily three.
- **Scope → Out** lists what someone might reasonably assume is included but is not. If
  nothing fits, write `- Nothing notable`.
- Drop **Notes / approach** and **Resources** entirely when there is nothing real to put
  in them.
- Title: short and imperative, under 70 characters, no issue key.
- If the goal is unclear from the conversation, ask one question before creating it;
  otherwise create it without asking.

After creating it, reply with the issue's ID and link.
