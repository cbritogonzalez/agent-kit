#!/usr/bin/env python3
"""Build a GitHub pull-request review payload from verified findings.

findings.json ──► check each anchor against the PR's diff hunks ──► payload.json
                                                                  └► Markdown preview (stdout)

Anchors outside the diff move into the review body. Only the standard library and `gh` are used.
"""

import argparse
import json
import re
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

FOOTER = "🤖 Generated with [Claude Code](https://claude.com/claude-code)"
SEVERITY_BADGE = {"Blocker": "🔴 Blocker", "Major": "🟠 Major", "Minor": "🟡 Minor", "Nit": "⚪ Nit"}
SEVERITY_ORDER = {severity: rank for rank, severity in enumerate(SEVERITY_BADGE)}
STATUS_BADGE = {"Reproduced": "✅ Reproduced", "Traced": "🔎 Traced"}
VALID_EVENTS = {"REQUEST_CHANGES", "COMMENT", "APPROVE"}
SELF_REVIEW_EVENT = "COMMENT"
REQUIRED_KEYS = (
    "id",
    "severity",
    "title",
    "status",
    "path",
    "line",
    "problem",
    "evidence",
    "repro",
    "fix_summary",
    "fix",
)
HUNK_HEADER = re.compile(r"^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@")
PR_URL = re.compile(r"github\.com/([^/]+/[^/]+)/pull/\d+")


@dataclass
class FileHunks:
    """Commentable line numbers per side, one set per hunk (a multi-line comment can't span hunks)."""

    left: list[set[int]] = field(default_factory=list)
    right: list[set[int]] = field(default_factory=list)

    def hunk_for(self, side: str, start: int, end: int) -> bool:
        hunks = self.left if side == "LEFT" else self.right
        return any(start in hunk and end in hunk for hunk in hunks)


def gh(*args: str) -> str:
    return subprocess.run(["gh", *args], check=True, capture_output=True, text=True).stdout


def parse_patch(patch: str) -> FileHunks:
    hunks = FileHunks()
    left_line = right_line = 0
    for raw in patch.splitlines():
        header = HUNK_HEADER.match(raw)
        if header:
            left_line, right_line = int(header.group(1)), int(header.group(2))
            hunks.left.append(set())
            hunks.right.append(set())
            continue
        if not hunks.right or raw.startswith("\\"):
            continue
        marker = raw[:1]
        if marker == "-":
            hunks.left[-1].add(left_line)
            left_line += 1
        elif marker == "+":
            hunks.right[-1].add(right_line)
            right_line += 1
        else:
            hunks.left[-1].add(left_line)
            hunks.right[-1].add(right_line)
            left_line += 1
            right_line += 1
    return hunks


def fetch_hunks(repo: str, pr: int) -> dict[str, FileHunks]:
    lines = gh(
        "api",
        "--paginate",
        f"repos/{repo}/pulls/{pr}/files",
        "--jq",
        ".[] | {filename, patch}",
    )
    result = {}
    for line in lines.splitlines():
        entry = json.loads(line)
        result[entry["filename"]] = parse_patch(entry.get("patch") or "")
    return result


def validate(data: dict) -> list[dict]:
    findings = data.get("findings") or []
    if not findings:
        sys.exit("findings.json has no findings; there is nothing to post.")
    for index, finding in enumerate(findings, start=1):
        missing = [key for key in REQUIRED_KEYS if key not in finding]
        if missing:
            sys.exit(f"Finding {index} is missing: {', '.join(missing)}")
        if finding["severity"] not in SEVERITY_BADGE:
            sys.exit(f"Finding {index}: severity must be one of {sorted(SEVERITY_BADGE)}")
        if finding["status"] not in STATUS_BADGE:
            sys.exit(f"Finding {index}: status must be one of {sorted(STATUS_BADGE)}")
    findings.sort(key=lambda f: SEVERITY_ORDER[f["severity"]])
    return findings


def line_span(finding: dict) -> tuple[int, int]:
    end = int(finding["line"])
    return int(finding.get("start_line") or end), end


def location_link(repo: str, sha: str, finding: dict) -> str:
    start, end = line_span(finding)
    lines = f"{start}" if start == end else f"{start}-{end}"
    anchor = f"L{start}" if start == end else f"L{start}-L{end}"
    url = f"https://github.com/{repo}/blob/{sha}/{finding['path']}#{anchor}"
    return f"[`{finding['path']}:{lines}`]({url})"


def finding_details(finding: dict, include_suggestion: bool) -> str:
    steps = "\n".join(f"{n}. {step}" for n, step in enumerate(finding["repro"], start=1))
    verified = " (verified: the repro passes with this change)" if finding.get("fix_verified") else ""
    parts = [
        f"{finding['problem']}",
        f"**Evidence**\n\n{finding['evidence']}",
        f"**Steps to reproduce**\n\n{steps}",
        f"**Recommended fix**{verified}\n\n{finding['fix']}",
    ]
    if include_suggestion and finding.get("suggestion") is not None:
        parts.append(f"```suggestion\n{finding['suggestion'].rstrip(chr(10))}\n```")
    return "\n\n".join(parts)


def heading(finding: dict) -> str:
    return (
        f"**{finding['id']} · {SEVERITY_BADGE[finding['severity']]} · {finding['title']}**"
        f" · {STATUS_BADGE[finding['status']]}"
    )


def build(data: dict, repo: str, sha: str, hunks: dict[str, FileHunks]) -> tuple[str, list]:
    findings = validate(data)
    comments, outside, rows = [], [], []
    for finding in findings:
        side = finding.get("side", "RIGHT")
        start, end = line_span(finding)
        file_hunks = hunks.get(finding["path"])
        inline = file_hunks is not None and file_hunks.hunk_for(side, start, end)
        if inline:
            comment = {
                "path": finding["path"],
                "line": end,
                "side": side,
                "body": f"{heading(finding)}\n\n{finding_details(finding, True)}\n\n{FOOTER}",
            }
            if start != end:
                comment |= {"start_line": start, "start_side": side}
            comments.append(comment)
        else:
            outside.append(
                f"### {heading(finding)}\n\n{location_link(repo, sha, finding)}\n\n"
                f"{finding_details(finding, False)}"
            )
        where = "inline" if inline else "below"
        rows.append(
            f"| {finding['id']} | {SEVERITY_BADGE[finding['severity']]} | {finding['title']} "
            f"| {location_link(repo, sha, finding)} ({where}) "
            f"| {STATUS_BADGE[finding['status']]} | {finding['fix_summary']} |"
        )

    body = [
        "## Verified review findings",
        data.get("summary", "").strip(),
        "| ID | Severity | Finding | Location | Verification | Recommended fix |\n"
        "|---|---|---|---|---|---|\n" + "\n".join(rows),
        "✅ **Reproduced**: a repro failed at this commit. "
        "🔎 **Traced**: proven by a code trace from input to failure. "
        "Each comment includes its evidence, steps to reproduce and a recommended fix.",
    ]
    if outside:
        body.append("## Outside the diff\n\n" + "\n\n---\n\n".join(outside))
    body.append(FOOTER)
    return "\n\n".join(part for part in body if part), comments


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--pr", type=int, required=True)
    parser.add_argument("--findings", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--repo", help="owner/name; defaults to the PR's repository")
    args = parser.parse_args()

    data = json.loads(args.findings.read_text())
    pr = json.loads(gh("pr", "view", str(args.pr), "--json", "url,headRefOid,author"))
    repo = args.repo or PR_URL.search(pr["url"]).group(1)
    sha = pr["headRefOid"]

    event = data.get("event", "COMMENT")
    if event not in VALID_EVENTS:
        sys.exit(f"event must be one of {sorted(VALID_EVENTS)}")
    if event != SELF_REVIEW_EVENT and pr["author"]["login"] == gh("api", "user", "--jq", ".login").strip():
        print(f"Note: this is your own PR, so the event is {SELF_REVIEW_EVENT} instead of {event}.\n")
        event = SELF_REVIEW_EVENT

    body, comments = build(data, repo, sha, fetch_hunks(repo, args.pr))
    payload = {"commit_id": sha, "event": event, "body": body, "comments": comments}
    args.out.write_text(json.dumps(payload, ensure_ascii=False, indent=2))

    print(f"# Review preview: {repo}#{args.pr} @ {sha[:10]} · event {event}\n")
    print(body)
    for comment in comments:
        start = comment.get("start_line", comment["line"])
        print(f"\n---\n\n#### Inline on `{comment['path']}:{start}-{comment['line']}` ({comment['side']})\n")
        print(comment["body"])
    print(f"\n---\n\nPayload: {args.out.resolve()} ({len(comments)} inline comments)")


if __name__ == "__main__":
    main()
