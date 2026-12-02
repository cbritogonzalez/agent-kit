# Guardrail hooks

A `PreToolUse` hook on `Bash` can block a command before it runs. Exit code 2
blocks it and shows stderr to Claude, which then fixes the command itself.

This kit ships one: `plugin/hooks/require-pr-attribution.sh`. It blocks `gh`
commands that post a PR comment, review or issue comment whose body lacks the
Claude Code footer, so everything an agent posts is labelled as agent-written.

Lessons from writing it:

- **Match cheaply first.** Run a regex over the raw hook JSON and exit 0 for
  everything that isn't a `gh` call. Most commands pass in milliseconds.
- **Fail closed, with a fix.** If `jq` is missing, block and say "install
  jq", rather than silently letting everything through.
- **Read bodies from files too.** `--body-file`, `-F field=@file` and
  `--input` point at files. Expand `~` and `$VAR`, and resolve relative paths
  against the session's working directory, before reading them.
- **Stay on bash 3.2** (the macOS default): no associative arrays, no `${x,,}`.
- **Test it.** `require-pr-attribution.test.sh` pipes about 70 hook payloads
  through the script and checks allowed or blocked. Run it after every edit.
