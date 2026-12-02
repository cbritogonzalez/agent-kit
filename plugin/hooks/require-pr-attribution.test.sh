#!/usr/bin/env bash
# Tests for require-pr-attribution.sh. Pipes hook JSON into it; posts nothing.
# Run from anywhere: bash plugin/hooks/require-pr-attribution.test.sh

HOOK="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/require-pr-attribution.sh"
FOOTER='🤖 Generated with [Claude Code](https://claude.com/claude-code)'
WORK_DIR=$(mktemp -d)
trap 'rm -rf "$WORK_DIR"' EXIT

FAILED=0
TEST_COUNT=0
HOOK_PATH=$PATH

# expect <allowed|blocked> <test name> <command> [description]
expect() {
    local want=$1 name=$2 command=$3 description=${4:-} status got
    TEST_COUNT=$((TEST_COUNT + 1))
    jq -n --arg command "$command" --arg description "$description" --arg cwd "$WORK_DIR" \
        '{tool_name: "Bash", tool_input: {command: $command, description: $description}, cwd: $cwd}' |
        PATH=$HOOK_PATH "$BASH" "$HOOK" 2>/dev/null
    status=$?
    case $status in
        0) got=allowed ;;
        2) got=blocked ;;
        *) got="exit $status" ;;
    esac
    if [[ $got != "$want" ]]; then
        echo "FAIL: $name (want $want, got $got)"
        FAILED=$((FAILED + 1))
    fi
}

printf 'hi\n\n%s\n' "$FOOTER" >"$WORK_DIR/tagged.md"
printf 'hi\n' >"$WORK_DIR/untagged.md"
printf '{"body": "hi\\n\\n%s"}\n' "$FOOTER" >"$WORK_DIR/tagged.json"
printf '{"body": "hi"}\n' >"$WORK_DIR/untagged.json"
printf '{"body": "hi\\n\\n\\ud83e\\udd16 %s"}\n' "${FOOTER#* }" >"$WORK_DIR/escaped.json"
printf 'old\n\n%s\n' "$FOOTER" >"$WORK_DIR/stale-tagged.md"
printf 'old\n' >"$WORK_DIR/stale-untagged.md"
mkdir "$WORK_DIR/home"
cp "$WORK_DIR/tagged.md" "$WORK_DIR/untagged.md" "$WORK_DIR/home/"
export HOME=$WORK_DIR/home NOTES=$WORK_DIR/home
unset UNSET_NOTES
NO_JQ_PATH=$WORK_DIR/no-jq-bin
mkdir "$NO_JQ_PATH"
ln -s "$(command -v cat)" "$NO_JQ_PATH/cat"

# Commands that aren't PR comments
expect allowed "Unrelated command" 'ls -la'
expect allowed "gh read" 'gh pr view 1 --json comments,reviews'
expect allowed "gh api read of comments" 'gh api --paginate repos/o/r/pulls/1/comments'
expect allowed "gh api GET with a field" 'gh api -X GET repos/o/r/pulls/1/comments -f per_page=100'
expect allowed "gh pr create" 'gh pr create --base develop --body "hi"'

# gh pr comment
expect blocked "Inline body without footer" 'gh pr comment 1 --body "hi"'
expect allowed "Inline body with footer" "gh pr comment 1 --body \"hi $FOOTER\""
expect blocked "-b without footer" 'gh pr comment 1 -b "hi"'
expect blocked "Chained after another command" 'git push && gh pr comment 1 --body "hi"'
expect allowed "Heredoc body with footer" "gh pr comment 1 --body \"\$(cat <<'EOF'
hi

$FOOTER
EOF
)\""
expect blocked "Body file without footer" 'gh pr comment 1 --body-file untagged.md'
expect allowed "Body file with footer" 'gh pr comment 1 --body-file tagged.md'
expect allowed "Body file with = and footer" 'gh pr comment 1 --body-file="tagged.md"'
expect blocked "One of two body files without footer" 'gh pr comment 1 --body-file tagged.md -F untagged.md'
expect allowed "Absolute body file with footer" "gh pr comment 1 --body-file '$WORK_DIR/tagged.md'"
expect blocked "-F file without footer" 'gh pr comment 1 -F untagged.md'
expect allowed "-F file with footer" 'gh pr comment 1 -F tagged.md'
expect allowed "Footer in command, file written by it" "printf 'hi $FOOTER' > new.md && gh pr comment 1 --body-file new.md"
expect blocked "Body from stdin without footer" 'echo hi | gh pr comment 1 --body-file -'

# gh pr review
expect allowed "Approve without body" 'gh pr review 1 --approve'
expect blocked "Approve with body without footer" 'gh pr review 1 --approve --body "LGTM"'
expect blocked "Request changes without footer" 'gh pr review 1 --request-changes -b "fix it"'
expect allowed "Review comment with footer" "gh pr review 1 --comment -b \"note $FOOTER\""

# gh issue comment
expect blocked "Issue comment without footer" 'gh issue comment 1 --body "hi"'
expect allowed "Issue comment with footer" "gh issue comment 1 --body \"hi $FOOTER\""

# gh api
expect blocked "api comment without footer" 'gh api repos/o/r/issues/1/comments -f body="hi"'
expect allowed "api comment with footer" "gh api repos/o/r/issues/1/comments -f body=\"hi $FOOTER\""
expect blocked "api review from file without footer" 'gh api repos/o/r/pulls/1/reviews --input untagged.json'
expect allowed "api review from file with footer" 'gh api repos/o/r/pulls/1/reviews --input tagged.json'
expect blocked "api field from file without footer" 'gh api repos/o/r/pulls/1/comments -F body=@untagged.md'
expect allowed "api field from file with footer" 'gh api repos/o/r/pulls/1/comments -F body=@tagged.md'
expect allowed "api review approval without body" 'gh api repos/o/r/pulls/1/reviews -f event=APPROVE'
expect allowed "api reaction on a comment" 'gh api repos/o/r/issues/comments/9/reactions -f content=+1'

# Each gh call in a chain is checked on its own
expect blocked "Tagged body file of an earlier gh pr create" 'gh pr create --body-file tagged.md && gh pr comment 1 --body "untagged"'
expect allowed "Commit message file before a tagged comment" "git commit -F untagged.md && gh pr comment 1 --body \"hi $FOOTER\""
expect blocked "Second of two comments without footer" "gh pr comment 1 -b \"a $FOOTER\" && gh pr comment 2 -b \"b\""
expect allowed "Two comments with footer" "gh pr comment 1 -b \"a $FOOTER\"; gh pr comment 2 -b \"b $FOOTER\""
expect blocked "GET elsewhere in the chain" 'curl -X GET x; gh api repos/o/r/issues/1/comments -f body=hi'
expect allowed "body= inside a jq filter" "gh api repos/o/r/pulls/1/comments --jq '.[] | select(.body==\"x\")'"

# Body files written earlier in the same command
expect blocked "Tagged file overwritten untagged first" "printf 'new untagged' > stale-tagged.md && gh pr comment 1 --body-file stale-tagged.md"
expect allowed "Untagged file overwritten by a tagged heredoc first" "cat > stale-untagged.md <<'EOF'
hi

$FOOTER
EOF
gh pr comment 1 --body-file stale-untagged.md"
expect blocked "Tagged file overwritten by tee first" "printf 'new' | tee stale-tagged.md >/dev/null && gh pr comment 1 -F stale-tagged.md"
expect allowed "Heredoc opened before && belongs to its writer" "cat > stale-untagged.md <<'EOF' && gh pr comment 1 -F stale-untagged.md
$FOOTER
EOF"
expect allowed "Heredoc body with an apostrophe" "gh pr comment 1 --body \"\$(cat <<'EOF'
It's done.

$FOOTER
EOF
)\""
expect blocked "Heredoc body with an apostrophe without footer" "gh pr comment 1 --body \"\$(cat <<'EOF'
It's done.
EOF
)\""

# Other ways to call gh
expect blocked "GraphQL addComment without footer" "gh api graphql -f query='mutation{addComment(input:{subjectId:\"x\",body:\"hi\"}){clientMutationId}}'"
expect allowed "GraphQL addComment with footer" "gh api graphql -f query='mutation(\$body:String!){addComment(input:{subjectId:\"x\",body:\$body}){clientMutationId}}' -f body=\"hi $FOOTER\""
expect blocked "GraphQL addPullRequestReview without footer" "gh api graphql -f query='mutation{addPullRequestReview(input:{pullRequestId:\"x\",body:\"hi\",event:COMMENT}){clientMutationId}}'"
expect allowed "GraphQL read of comments" "gh api graphql -f query='query{repository(owner:\"o\",name:\"r\"){pullRequest(number:1){comments(first:5){nodes{body}}}}}'"
expect blocked "Absolute path to gh" '/usr/bin/gh pr comment 1 --body "hi"'
expect blocked "Relative path to gh" './gh pr comment 1 --body "hi"'
expect blocked "-b with attached value" 'gh pr comment 1 -b"hi"'
expect allowed "-b with attached value and footer" "gh pr comment 1 -b\"hi $FOOTER\""
expect blocked "-F with attached file without footer" 'gh pr comment 1 -Funtagged.md'

# Dependabot commands
expect allowed "Dependabot command" 'gh pr comment 1 --body "@dependabot rebase"'
expect allowed "Dependabot command with arguments" 'gh pr comment 1 --body "@dependabot ignore this major version"'
expect blocked "Prose addressed to Dependabot" 'gh pr comment 1 --body "@dependabot rebase, then I will merge it."'

# Body file paths and bodies read from files
expect allowed "Body file under \$HOME with footer" 'gh pr comment 1 --body-file "$HOME/tagged.md"'
expect blocked "Body file under \$HOME without footer" 'gh pr comment 1 --body-file "$HOME/untagged.md"'
expect allowed "Body file under \${VAR} with footer" 'gh pr comment 1 --body-file "${NOTES}/tagged.md"'
expect allowed "Body file under ~ with footer" 'gh pr comment 1 --body-file ~/tagged.md'
expect blocked "Body file under an unset variable" 'gh pr comment 1 --body-file "$UNSET_NOTES/tagged.md"'
expect allowed "api body from \$(cat file) with footer" 'gh api repos/o/r/issues/1/comments -f body="$(cat tagged.md)"'
expect blocked "api body from \$(cat file) without footer" 'gh api repos/o/r/issues/1/comments -f body="$(cat untagged.md)"'
expect allowed "Body from \$(<file) with footer" 'gh pr comment 1 --body "$(<tagged.md)"'
expect allowed "JSON with an escaped emoji" 'gh api repos/o/r/pulls/1/reviews --input escaped.json'

# Without jq
HOOK_PATH=$NO_JQ_PATH
expect allowed "No jq: reading a GitHub workflow" 'cat .github/workflows/x.yaml' 'Read the GitHub workflow through cat'
expect allowed "No jq: pushing to github.com" 'git push https://github.com/o/r.git HEAD' 'Push the branch to GitHub through HTTPS'
expect blocked "No jq: gh pr comment" 'gh pr comment 1 --body "hi"'
expect allowed "No jq: gh pr view" 'gh pr view 1 --json comments,reviews'
expect allowed "No jq: gh pr checks" 'gh pr checks 1'
HOOK_PATH=$PATH

echo ""
echo "Ran $TEST_COUNT tests"
if [[ $FAILED -eq 0 ]]; then
    echo "All tests passed"
    exit 0
else
    echo "$FAILED test(s) failed"
    exit 1
fi
