# One `.agents/` folder for every tool

Keep skills, subagents and workflows in a tool-neutral `.agents/` folder, and
let each tool's own folder link to it:

```
.agents/
├─ skills/       one folder per skill, each with SKILL.md
├─ agents/       subagent definitions
├─ workflows/    multi-agent scripts
└─ review/       guides that a review workflow's agents read
.claude/
├─ skills    -> ../.agents/skills
├─ agents    -> ../.agents/agents
├─ workflows -> ../.agents/workflows
├─ hooks/        Claude-specific, so they stay here
└─ settings.json
```

Why:

- Codex, Cursor, Copilot and Claude read the same files, so a fix lands once.
- Reviewers see agent changes in one place in a PR.
- Third-party skills are pinned in a lock file (`skills-lock.json`: source repo
  and content hash) instead of being edited in place, so upgrades stay clean.

Watch out for:

- Symlinks need `core.symlinks=true` on Windows checkouts.
- Keep secrets out of skills. A "how to log in to the test app" skill tempts
  people to paste credentials; point to a password manager or an env file
  instead.
- Use `.worktreeinclude` to copy gitignored env files into new worktrees.
