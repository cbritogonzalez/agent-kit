#!/usr/bin/env bash
# Prints the facts of one Claude Code session from its transcript: time span,
# user prompts, files written, and the git/gh/stack commands that ran.
# Usage: session-facts.sh [session-id]   (default: $CLAUDE_CODE_SESSION_ID)
set -euo pipefail

id="${1:-${CLAUDE_CODE_SESSION_ID:?no session id}}"
f=$(ls ~/.claude/projects/*/"$id".jsonl 2>/dev/null | head -1)
[[ -n "$f" ]] || { echo "No transcript for session $id" >&2; exit 1; }

tools='select(.type=="assistant") | .message.content[]? | select(.type=="tool_use")'

echo "## Transcript"
echo "$f"

echo; echo "## Time span"
jq -r 'select(.timestamp) | .timestamp' "$f" | sort | sed -n '1p;$p'

echo; echo "## User prompts"
jq -r 'select(.type=="user" and (.message.content|type)=="string")
       | .message.content | gsub("\\s+"; " ") | .[0:300]' "$f" \
  | grep -vE '^<(local-command|system-reminder|task-notification)' | awk '{print NR". "$0}'

echo; echo "## Files written (Edit/Write/NotebookEdit)"
jq -r "$tools"' | select(.name|test("^(Edit|Write|NotebookEdit)$"))
       | .input.file_path // .input.notebook_path' "$f" | sort | uniq -c | sort -rn

echo; echo "## Working directories (cd targets and -C paths in Bash)"
jq -r "$tools"' | select(.name=="Bash") | .input.command' "$f" \
  | grep -oE '(^|[;&|(] *)(cd|git -C) +[^ ;&|)]+' | awk '{print $NF}' | sort -u

echo; echo "## State-changing commands"
jq -r "$tools"' | select(.name=="Bash") | .input.command | gsub("\n"; " ⏎ ") | .[0:250]' "$f" \
  | grep -E 'git (commit|push|merge|rebase|reset|stash|checkout -b|switch -c|branch|worktree|cherry-pick|tag)|gh (pr|issue|api|release|workflow)|stack\.sh|docker compose (up|down|run)|alembic|pnpm (generate|add|remove)|uv (add|remove|lock)|pre-commit' \
  || echo "(none)"

echo; echo "## Other tools used"
jq -r "$tools"' | .name' "$f" | grep -vE '^(Bash|Read|Edit|Write|Grep|Glob)$' | sort | uniq -c | sort -rn \
  || echo "(none)"
