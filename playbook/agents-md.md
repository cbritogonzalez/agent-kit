# AGENTS.md as a map, not a manual

**Root file: orientation only.** It covers what the product is, the shared
vocabulary, how to run everything, and the rules that apply everywhere. The
detail goes in per-app files.

**A repo map with a "read before touching" column.** One table row per
top-level folder: what it is, and which file to read before changing it. This
does the most to keep an agent from editing a folder it doesn't understand.

**One `AGENTS.md` per app or tricky subfolder** (`api/`, `frontend/`,
`infra/`, `api/migrations/`, `api/tests/`). Agents read the nearest one, so put
rules where the code is.

**A glossary for domain terms and legacy names.** When the product was renamed
but identifiers weren't, say so: "the old names are identifiers, not the product
name; don't rename them as a drive-by." This prevents a whole class of noisy
diffs.

**Rules state their reason.** "Always run pytest with `-n`, because the suite
takes 20 minutes serially" is followed; a bare "use `-n`" gets dropped as soon
as it's inconvenient.

**Keep `CLAUDE.md` as a pointer** (`@AGENTS.md`) so every tool reads the same
file.

**Name the commands that span apps**: install, run the stack, test, lint,
regenerate the API client. Agents otherwise guess, and guess wrong.

See [templates/AGENTS.md](templates/AGENTS.md).
