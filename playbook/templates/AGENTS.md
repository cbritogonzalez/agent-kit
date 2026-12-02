# AGENTS.md

Guidance for agents working in this repository. Each app has its own
`AGENTS.md` with the detail; read it before changing code there.

## What this is

<One paragraph: the product, who uses it, and the core loop in plain words.>

### Legacy names

<Old product or module names that are still identifiers. Say they stay, and
that new user-facing text uses the current name.>

## Repository map

| Path | What it is | Read before touching |
| --- | --- | --- |
| `api/` | <backend, language, package manager> | `api/AGENTS.md` |
| `frontend/` | <SPA, framework, package manager> | `frontend/AGENTS.md` |
| `infra/` | <IaC tool and what it deploys> | `infra/AGENTS.md` |
| `docs/` | Human-facing docs | — |

## Domain vocabulary

<Term: definition, one line each. Link GLOSSARY.md if it's long.>

## Running everything locally

<The few commands to get the stack up, with the URLs to open.>

## Commands that span apps

| Task | Command |
| --- | --- |
| Lint and format | |
| Test | |
| Regenerate the API client | |

## Conventions that apply everywhere

- <Rule, with its reason.>

## What persists

<For the merge-door agent: databases and how migrations run, buckets and
paths, public URLs and APIs, anything a revert can't undo.>

## PR comments

<Footer or format every agent-written comment must carry.>
