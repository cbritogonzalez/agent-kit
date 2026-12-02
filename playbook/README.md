# Playbook

Notes on how to set up a repo so coding agents work well in it. They come from
running Claude Code daily on a production monorepo: a FastAPI and Dask backend,
a React frontend and AWS CDK infra. Claude doesn't load these files; they are
for people setting up a repo.

| Note | What it covers |
| --- | --- |
| [agents-md.md](agents-md.md) | A root `AGENTS.md` plus one per app, and a glossary |
| [agents-folder.md](agents-folder.md) | One `.agents/` folder that every agent tool reads |
| [review-pipeline.md](review-pipeline.md) | Agent code review that people can trust |
| [merge-danger.md](merge-danger.md) | Door and blast radius as standard PR sections |
| [worktree-stacks.md](worktree-stacks.md) | Running a full stack per git worktree |
| [hooks.md](hooks.md) | Guardrail hooks, and testing them |

[templates/AGENTS.md](templates/AGENTS.md) is a starting point for a root `AGENTS.md`.
