"""Build an inventory of every skill in a clone of github.com/mattpocock/skills.

Usage: python3 -I extract.py <repo-clone> <out-inventory.json>
"""

import hashlib
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO_URL = "https://github.com/mattpocock/skills"
DOCS_URL = "https://aihero.dev/skills-{name}"
SKIPPED_BUCKETS = {"deprecated"}


def frontmatter(text: str) -> dict[str, str]:
    match = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    if not match:
        return {}
    fields = {}
    for line in match.group(1).splitlines():
        key, sep, value = line.partition(":")
        if sep and not line.startswith(" "):
            fields[key.strip()] = value.strip().strip('"')
    return fields


def git(repo: Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(repo), *args], capture_output=True, text=True, check=True
    ).stdout.strip()


def main(repo: Path, out: Path) -> None:
    plugin = json.loads((repo / ".claude-plugin" / "plugin.json").read_text())
    shipped = {Path(p).name for p in plugin.get("skills", [])}

    skill_dirs = sorted(
        p.parent
        for p in (repo / "skills").glob("*/*/SKILL.md")
        if p.parent.parent.name not in SKIPPED_BUCKETS
    )
    names = {d.name for d in skill_dirs}

    skills = []
    for d in skill_dirs:
        name, bucket = d.name, d.parent.name
        text = (d / "SKILL.md").read_text()
        fm = frontmatter(text)
        own_docs = sorted(d.glob("*.md"))
        corpus = "\n".join(p.read_text() for p in own_docs)
        mentions = sorted(
            other
            for other in names - {name}
            if re.search(rf"(?:/|`|\"){re.escape(other)}\b", corpus)
        )
        docs_page = repo / "docs" / bucket / f"{name}.md"
        skills.append(
            {
                "name": name,
                "bucket": bucket,
                "invocation": "user" if fm.get("disable-model-invocation") == "true" else "model",
                "shipped": name in shipped,
                "description": fm.get("description", ""),
                "mentions": mentions,
                "files": [p.name for p in own_docs],
                "hash": hashlib.sha256(corpus.encode()).hexdigest()[:12],
                "skill_url": f"{REPO_URL}/blob/main/skills/{bucket}/{name}/SKILL.md",
                "docs_url": DOCS_URL.format(name=name) if docs_page.exists() else None,
            }
        )

    inventory = {
        "repo": REPO_URL,
        "commit": git(repo, "rev-parse", "--short", "HEAD"),
        "commit_date": git(repo, "log", "-1", "--format=%cI"),
        "plugin_version": plugin.get("version"),
        "extracted_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "skills": skills,
    }
    out.write_text(json.dumps(inventory, indent=2) + "\n")
    print(f"{len(skills)} skills at {inventory['commit']} -> {out}")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
