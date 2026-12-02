#!/usr/bin/env bash
# PreToolUse hook (matcher Bash): blocks gh commands that post a PR comment or
# review whose body lacks the Claude Code footer. Exit 2 blocks the tool call
# and shows stderr to Claude. Keep it runnable on bash 3.2, the macOS default.

set -uo pipefail
# Byte-wise strings, so the scanner below can index the command cheaply.
LC_ALL=C

readonly FOOTER='🤖 Generated with [Claude Code](https://claude.com/claude-code)'
# Without the emoji, so JSON that escapes it as 🤖 still matches.
readonly FOOTER_TEXT='Generated with [Claude Code](https://claude.com/claude-code)'
readonly BLOCKED=2

input=$(cat)

# Runs on the raw hook JSON, where newlines are still escaped, so every other
# command passes without needing jq.
readonly RAW_SPACE='([[:space:]]|\\[nt])'
readonly RAW_GH_CALL="(^|[^[:alnum:]_.-]|\\\\[nt])gh${RAW_SPACE}+(pr${RAW_SPACE}+(comment|review)|issue${RAW_SPACE}+comment|api)(${RAW_SPACE}|\"|\$)"
[[ $input =~ $RAW_GH_CALL ]] || exit 0

if ! command -v jq >/dev/null 2>&1; then
    echo "require-pr-attribution: jq is not installed, so this gh command can't be checked for the Claude Code footer. Install jq and retry." >&2
    exit "$BLOCKED"
fi

src=$(jq -r '.tool_input.command // empty' <<<"$input")
cwd=$(jq -r '.cwd // empty' <<<"$input")

readonly GRAPHQL_WRITE='(^|[^[:alnum:]_])(addComment|updateIssueComment|addPullRequestReview|submitPullRequestReview|addPullRequestReviewComment|addPullRequestReviewThread|addPullRequestReviewThreadReply|updatePullRequestReview|updatePullRequestReviewComment)([^[:alnum:]_]|$)'
readonly DEPENDABOT_COMMAND='^[[:space:]]*@dependabot([[:blank:]]+[a-z]+)+[[:space:]]*$'
readonly VAR_REF='\$(\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))'
readonly CAT_SUBST='^\$\((cat[[:space:]]+|<[[:space:]]*)("[^"]*"|'\''[^'\'']*'\''|[^"'\''<)[:space:]]+)[[:space:]]*\)$'
readonly ASSIGNMENT='^[A-Za-z_][A-Za-z0-9_]*='

len=${#src}
pos=0
body_end=0
chain_text=''
written_paths=()
written_texts=()
resolved=''
text=''
text_from=''

block() {
    {
        echo "Blocked: PR comments and reviews posted by Claude Code must end with this line$1:"
        echo
        echo "$FOOTER"
        echo
        echo "Add it and run the command again. See \"PR comments\" in AGENTS.md."
    } >&2
    exit "$BLOCKED"
}

check_text() {
    [[ $text == *"$FOOTER_TEXT"* || $text =~ $DEPENDABOT_COMMAND ]] && return 0
    block "${text_from:+ (missing from $text_from)}"
}

# Sets resolved to $1 with ~, $VAR and ${VAR} expanded, made absolute against cwd.
# An unset variable leaves the path as written.
resolve_path() {
    local path=$1 expanded='' name value
    if [[ -n ${HOME:-} && ($path == '~' || $path == '~/'*) ]]; then
        path=$HOME${path#'~'}
    fi
    while [[ $path =~ $VAR_REF ]]; do
        name=${BASH_REMATCH[2]:-${BASH_REMATCH[3]:-}}
        value=$(printenv "$name") || {
            path=$1
            expanded=''
            break
        }
        expanded+=${path%%"${BASH_REMATCH[0]}"*}$value
        path=${path#*"${BASH_REMATCH[0]}"}
    done
    path=$expanded$path
    [[ $path != /* && -n $cwd ]] && path=$cwd/$path
    resolved=$path
}

# Sets text to what the file at $1 holds when the current command reads it: the
# text of whatever wrote it earlier in this command, else the file on disk.
file_text() {
    local i
    text_from=''
    if [[ $1 == - || $1 == /dev/stdin ]]; then
        text=$pipe_text$raw
        return
    fi
    resolve_path "$1"
    for ((i = 0; i < ${#written_paths[@]}; i++)); do
        if [[ ${written_paths[i]} == "$resolved" ]]; then
            text=${written_texts[i]}
            return
        fi
    done
    if [[ -f $resolved ]]; then
        text=$(<"$resolved")
        text_from=$1
    else
        text=$chain_text$raw
    fi
}

# Sets text to an inline body, reading the file of a "$(cat <file>)" body.
inline_text() {
    local path
    if [[ $1 =~ $CAT_SUBST ]]; then
        path=${BASH_REMATCH[2]}
        path=${path#[\"\']}
        path=${path%[\"\']}
        file_text "$path"
    else
        text=$1
        text_from=''
    fi
}

# Sets first to the index of the command name in words, past assignments and keywords.
find_command_name() {
    first=0
    while ((first < ${#words[@]})); do
        case ${words[first]} in
            '{' | '!' | if | then | else | elif | do | while | until | time | command | exec | nohup | sudo | env) ;;
            *) [[ ${words[first]} =~ $ASSIGNMENT ]] || return 0 ;;
        esac
        first=$((first + 1))
    done
}

check_pr_flags() {
    local i word next
    for ((i = $1; i < ${#words[@]}; i++)); do
        word=${words[i]}
        next=${words[i + 1]:-}
        case $word in
            -b | --body)
                inline_text "$next"
                i=$((i + 1))
                ;;
            --body=*) inline_text "${word#*=}" ;;
            -b*) inline_text "${word#-b}" ;;
            -F | --body-file)
                file_text "$next"
                i=$((i + 1))
                ;;
            --body-file=*) file_text "${word#*=}" ;;
            -F*) file_text "${word#-F}" ;;
            *) continue ;;
        esac
        check_text
    done
}

# gh api posts when its method isn't GET and it sends a body to /comments or
# /reviews, or a comment or review mutation to graphql.
check_api_flags() {
    local i word next flag field value method='' endpoint='' query=''
    local -a kinds=() keys=() values=()
    for ((i = $1; i < ${#words[@]}; i++)); do
        word=${words[i]}
        next=${words[i + 1]:-}
        field=''
        case $word in
            -X | --method)
                method=$next
                i=$((i + 1))
                ;;
            --method=*) method=${word#*=} ;;
            -X*) method=${word#-X} ;;
            -f | -F | --field | --raw-field)
                flag=$word
                field=$next
                i=$((i + 1))
                ;;
            --field=* | --raw-field=*)
                flag=${word%%=*}
                field=${word#*=}
                ;;
            -f* | -F*)
                flag=${word:0:2}
                field=${word:2}
                ;;
            --input)
                kinds+=(file)
                keys+=(body)
                values+=("$next")
                i=$((i + 1))
                ;;
            --input=*)
                kinds+=(file)
                keys+=(body)
                values+=("${word#*=}")
                ;;
            -H | --header | -q | --jq | -t | --template | -p | --preview | --hostname | --cache)
                i=$((i + 1))
                ;;
            -*) ;;
            *) [[ -n $endpoint ]] || endpoint=$word ;;
        esac
        [[ -n $field ]] || continue
        value=${field#*=}
        keys+=("${field%%=*}")
        if [[ ($flag == -F || $flag == --field) && $value == @* ]]; then
            kinds+=(file)
            values+=("${value#@}")
        else
            kinds+=(inline)
            values+=("$value")
        fi
    done
    case $method in
        [Gg][Ee][Tt]) return 0 ;;
    esac
    if [[ $endpoint == graphql ]]; then
        for ((i = 0; i < ${#kinds[@]}; i++)); do
            "${kinds[i]}_text" "${values[i]}"
            query+=$text$'\n'
        done
        [[ $query =~ $GRAPHQL_WRITE ]] || return 0
        text=$query
        text_from=''
        check_text
        return
    fi
    [[ $endpoint == */comments* || $endpoint == */reviews* ]] || return 0
    for ((i = 0; i < ${#kinds[@]}; i++)); do
        [[ ${keys[i]} == body ]] || continue
        "${kinds[i]}_text" "${values[i]}"
        check_text
    done
}

check_command() {
    local name=${words[first]:-} sub="${words[first + 1]:-} ${words[first + 2]:-}"
    [[ $name == gh || $name == */gh ]] || return 0
    case $sub in
        'pr comment' | 'pr review' | 'issue comment') check_pr_flags $((first + 3)) ;;
        'api '*) check_api_flags $((first + 2)) ;;
    esac
}

remember_write() {
    local mode=$1 i
    resolve_path "$2"
    for ((i = 0; i < ${#written_paths[@]}; i++)); do
        if [[ ${written_paths[i]} == "$resolved" ]]; then
            if [[ $mode == append ]]; then
                written_texts[i]+=$pipe_text$raw
            else
                written_texts[i]=$pipe_text$raw
            fi
            return
        fi
    done
    written_paths+=("$resolved")
    written_texts+=("$pipe_text$raw")
}

record_writes() {
    local i mode=write
    for ((i = 0; i < ${#writes[@]}; i++)); do
        remember_write "${writes[i]%%:*}" "${writes[i]#*:}"
    done
    [[ ${words[first]:-} == tee ]] || return 0
    for ((i = first + 1; i < ${#words[@]}; i++)); do
        case ${words[i]} in
            -a | --append) mode=append ;;
            -*) ;;
            *) remember_write "$mode" "${words[i]}" ;;
        esac
    done
}

# The functions below share the locals of the scan call they run under.

# read_heredoc <delimiter> <strip tabs>: adds the body, which starts on the line
# after pos or after an earlier body opened on the same line, to this command.
read_heredoc() {
    local start next line rest
    if ((body_end > pos)); then
        start=$body_end
    else
        rest=${src:pos}
        [[ $rest == *$'\n'* ]] || return 0
        rest=${rest%%$'\n'*}
        start=$((pos + ${#rest} + 1))
    fi
    next=$start
    while ((next < len)); do
        line=${src:next}
        line=${line%%$'\n'*}
        next=$((next + ${#line} + 1))
        if $2; then
            while [[ $line == $'\t'* ]]; do line=${line#$'\t'}; done
        fi
        [[ $line == "$1" ]] && break
    done
    ((next > len)) && next=$len
    heredoc_text+=${src:start:next-start}
    body_end=$next
}

end_word() {
    $has_word || return 0
    case $role in
        '') words+=("$word") ;;
        write | append) writes+=("$role:$word") ;;
        heredoc) read_heredoc "$word" false ;;
        heredoc-strip) read_heredoc "$word" true ;;
    esac
    word=''
    has_word=false
    role=''
}

# end_command <list|pipe> <separator length>
end_command() {
    end_word
    local raw="${src:seg_start:pos-seg_start}$heredoc_text" first
    find_command_name
    check_command
    record_writes
    chain_text+=$raw
    if [[ $1 == pipe ]]; then
        pipe_text+=$raw
    else
        pipe_text=''
    fi
    words=()
    writes=()
    heredoc_text=''
    pos=$((pos + $2))
    seg_start=$pos
}

# Appends a $(...), `...` or <(...) to the word as written, checking the commands in it.
substitution() {
    local start=$pos
    if [[ $1 == '`' ]]; then
        pos=$((pos + 1))
    else
        pos=$((pos + 2))
    fi
    scan "$1"
    word+=${src:start:pos-start}
    has_word=true
}

single_quoted() {
    local rest=${src:pos+1}
    [[ $rest == *"'"* ]] && rest=${rest%%"'"*}
    word+=$rest
    has_word=true
    pos=$((pos + ${#rest} + 2))
}

ansi_c_quoted() {
    local c
    has_word=true
    pos=$((pos + 2))
    while ((pos < len)); do
        c=${src:pos:1}
        case $c in
            "'")
                pos=$((pos + 1))
                return
                ;;
            '\')
                word+=${src:pos:2}
                pos=$((pos + 2))
                ;;
            *)
                word+=$c
                pos=$((pos + 1))
                ;;
        esac
    done
}

double_quoted() {
    local c
    has_word=true
    pos=$((pos + 1))
    while ((pos < len)); do
        c=${src:pos:1}
        case $c in
            '"')
                pos=$((pos + 1))
                return
                ;;
            '\')
                case ${src:pos+1:1} in
                    '$' | '`' | '"' | '\') word+=${src:pos+1:1} ;;
                    $'\n') ;;
                    *) word+=${src:pos:2} ;;
                esac
                pos=$((pos + 2))
                ;;
            '$')
                if [[ ${src:pos+1:1} == '(' ]]; then
                    substitution ')'
                else
                    word+=$c
                    pos=$((pos + 1))
                fi
                ;;
            '`') substitution '`' ;;
            *)
                word+=$c
                pos=$((pos + 1))
                ;;
        esac
    done
}

dollar() {
    local rest
    case ${src:pos+1:1} in
        '(') substitution ')' ;;
        "'") ansi_c_quoted ;;
        '{')
            rest=${src:pos}
            [[ $rest == *'}'* ]] && rest=${rest%%'}'*}'}'
            word+=$rest
            has_word=true
            pos=$((pos + ${#rest}))
            ;;
        *)
            word+='$'
            has_word=true
            pos=$((pos + 1))
            ;;
    esac
}

less_than() {
    end_word
    case ${src:pos:3} in
        '<<<')
            role=drop
            pos=$((pos + 3))
            ;;
        '<<-')
            role=heredoc-strip
            pos=$((pos + 3))
            ;;
        '<<'*)
            role=heredoc
            pos=$((pos + 2))
            ;;
        '<('*) substitution ')' ;;
        *)
            role=drop
            pos=$((pos + 1))
            ;;
    esac
}

greater_than() {
    if [[ $word =~ ^[0-9]+$ ]]; then
        word=''
        has_word=false
    fi
    end_word
    case ${src:pos:2} in
        '>>')
            role=append
            pos=$((pos + 2))
            ;;
        '>|')
            role=write
            pos=$((pos + 2))
            ;;
        '>&')
            role=drop
            pos=$((pos + 2))
            ;;
        '>(') substitution ')' ;;
        *)
            role=write
            pos=$((pos + 1))
            ;;
    esac
}

# scan <end>: splits src from pos into simple commands up to an unmatched <end>
# (")" or "`", or the end of src) and checks each one.
scan() {
    local end=$1 c rest nl word='' has_word=false role='' seg_start=$pos heredoc_text=''
    local pipe_text='' depth=0
    local -a words=() writes=()
    while ((pos < len)); do
        c=${src:pos:1}
        case $c in
            "'") single_quoted ;;
            '"') double_quoted ;;
            '\')
                if [[ ${src:pos+1:1} != $'\n' ]]; then
                    word+=${src:pos+1:1}
                    has_word=true
                fi
                pos=$((pos + 2))
                ;;
            '$') dollar ;;
            '`')
                if [[ $end == '`' ]]; then
                    end_command list 1
                    return
                fi
                substitution '`'
                ;;
            ' ' | $'\t')
                end_word
                pos=$((pos + 1))
                ;;
            $'\n')
                nl=$pos
                end_command list 1
                if ((body_end > nl)); then
                    pos=$body_end
                    seg_start=$pos
                fi
                ;;
            ';') end_command list 1 ;;
            '&')
                case ${src:pos+1:1} in
                    '&') end_command list 2 ;;
                    '>')
                        end_word
                        role=write
                        pos=$((pos + 2))
                        ;;
                    *) end_command list 1 ;;
                esac
                ;;
            '|')
                case ${src:pos+1:1} in
                    '|') end_command list 2 ;;
                    '&') end_command pipe 2 ;;
                    *) end_command pipe 1 ;;
                esac
                ;;
            '(')
                end_command list 1
                depth=$((depth + 1))
                ;;
            ')')
                end_command list 1
                if ((depth > 0)); then
                    depth=$((depth - 1))
                elif [[ $end == ')' ]]; then
                    return
                fi
                ;;
            '<') less_than ;;
            '>') greater_than ;;
            '#')
                if $has_word; then
                    word+=$c
                    pos=$((pos + 1))
                else
                    rest=${src:pos}
                    rest=${rest%%$'\n'*}
                    pos=$((pos + ${#rest}))
                fi
                ;;
            *)
                word+=$c
                has_word=true
                pos=$((pos + 1))
                ;;
        esac
    done
    end_command list 0
}

scan ''
exit 0
