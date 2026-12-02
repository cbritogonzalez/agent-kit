#!/usr/bin/env python3
"""Build a single-page inventory of this machine's Claude Code configuration.

| Command                 | What it does                                                      |
| ----------------------- | ----------------------------------------------------------------- |
| build                   | Write config-page.html next to this script                        |
| status                  | Say whether the config changed since the last publish             |
| mark-published [URL]    | Record the current config as published (and the artifact URL)     |

Secrets never reach the page: env values, MCP headers/args and URL query strings are dropped.
"""

import hashlib
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

HOME = Path.home()
CLAUDE_DIR = HOME / ".claude"
CLAUDE_JSON = HOME / ".claude.json"
HERE = Path(__file__).resolve().parent
TEMPLATE = HERE / "template.html"
# Output and publish state live outside the plugin, which is replaced on update.
DATA = Path(os.environ.get("CONFIG_PAGE_DATA") or HERE)
OUTPUT = DATA / "config-page.html"
STATE = DATA / "published.json"

DESCRIPTION_MAX_CHARS = 600
INSTRUCTION_FILE_NAMES = {"CLAUDE.md", "AGENTS.md", "CLAUDE.local.md"}
SETTINGS_KEYS_WITH_OWN_TAB = {
    "hooks",
    "enabledPlugins",
    "skillOverrides",
    "permissions",
    "enabledMcpjsonServers",
    "disabledMcpjsonServers",
}
REDACTED = "‹redacted›"


def tilde(path) -> str:
    s = str(path)
    home = str(HOME)
    return "~" + s[len(home) :] if s.startswith(home) else s


def read_json(path: Path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return None


def frontmatter(path: Path) -> dict:
    """Minimal YAML frontmatter reader: top-level scalars, folded blocks, one nested level."""
    try:
        text = path.read_text(errors="replace")
    except OSError:
        return {}
    if not text.startswith("---"):
        return {}
    end = text.find("\n---", 3)
    if end == -1:
        return {}
    out: dict = {}
    key = None
    buf: list[str] = []

    def flush():
        if key is not None and key not in out:
            out[key] = " ".join(s.strip() for s in buf if s.strip())

    for line in text[3:end].splitlines():
        m = re.match(r"^([A-Za-z0-9_-]+):\s*(.*)$", line)
        if m:
            flush()
            key, val = m.group(1), m.group(2).strip()
            buf = []
            if val in (">", "|", ">-", "|-", ""):
                continue
            out[key] = val.strip("\"'")
            key = None
        elif key is not None:
            nested = re.match(r"^\s+([A-Za-z0-9_-]+):\s*(.+)$", line)
            if nested and not buf:
                out[nested.group(1)] = nested.group(2).strip().strip("\"'")
            else:
                buf.append(line)
    flush()
    return out


def clip(text: str | None) -> str:
    text = (text or "").strip()
    return text if len(text) <= DESCRIPTION_MAX_CHARS else text[: DESCRIPTION_MAX_CHARS - 1] + "…"


def safe_url(url: str | None) -> str:
    return (url or "").split("?")[0]


def known_projects(claude_json: dict) -> list[Path]:
    """Projects Claude Code has opened that carry config of their own."""
    found = []
    for p in (claude_json.get("projects") or {}).keys():
        path = Path(p)
        if not path.is_dir():
            continue
        if (path / ".claude").is_dir() or (path / ".mcp.json").exists():
            found.append(path)
    return sorted(found)


def instruction_files(project: Path) -> list[Path]:
    try:
        out = subprocess.run(
            ["git", "-C", str(project), "ls-files"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        files = [project / f for f in out.stdout.splitlines() if Path(f).name in INSTRUCTION_FILE_NAMES]
        files = [f for f in files if "/skills/" not in str(f)]
    except (OSError, subprocess.SubprocessError):
        files = []
    for name in INSTRUCTION_FILE_NAMES:
        for candidate in (project / name, project / ".claude" / name):
            if candidate.exists() and candidate not in files:
                files.append(candidate)
    return sorted(files)


def line_count(path: Path) -> int:
    try:
        return sum(1 for _ in path.open(errors="replace"))
    except OSError:
        return 0


def collect() -> dict:
    claude_json = read_json(CLAUDE_JSON) or {}
    skill_usage = claude_json.get("skillUsage") or {}
    plugin_usage = claude_json.get("pluginUsage") or {}

    layers = [{"id": "user", "label": "User", "scope": "All projects", "path": CLAUDE_DIR / "settings.json"}]
    projects = known_projects(claude_json)
    for proj in projects:
        layers.append({"id": f"project:{proj.name}", "label": "Project", "scope": proj.name, "path": proj / ".claude/settings.json"})
        layers.append({"id": f"local:{proj.name}", "label": "Local", "scope": proj.name, "path": proj / ".claude/settings.local.json"})

    settings_by_layer = {}
    for layer in layers:
        data = read_json(layer["path"])
        layer["exists"] = data is not None
        settings_by_layer[layer["id"]] = data or {}

    data: dict = {
        "layers": [
            {"id": l["id"], "label": l["label"], "scope": l["scope"], "path": tilde(l["path"]), "exists": l["exists"]}
            for l in layers
        ],
        "settings": [],
        "hooks": [],
        "permissions": [],
        "skills": [],
        "agents": [],
        "mcp": [],
        "plugins": [],
        "instructions": [],
        "memory": [],
    }

    # Plain settings, hooks, permissions
    for layer in layers:
        s = settings_by_layer[layer["id"]]
        for key, value in s.items():
            if key in SETTINGS_KEYS_WITH_OWN_TAB:
                continue
            if key == "env" and isinstance(value, dict):
                value = {k: REDACTED for k in value}
            data["settings"].append({"layer": layer["id"], "key": key, "value": json.dumps(value)})
        for event, groups in (s.get("hooks") or {}).items():
            for group in groups or []:
                for h in group.get("hooks") or []:
                    data["hooks"].append(
                        {
                            "layer": layer["id"],
                            "source": tilde(layer["path"]),
                            "event": event,
                            "matcher": group.get("matcher") or "",
                            "type": h.get("type", "command"),
                            "body": h.get("command") or h.get("prompt") or safe_url(h.get("url")) or h.get("tool") or "",
                            "timeout": h.get("timeout"),
                        }
                    )
        perms = s.get("permissions") or {}
        for kind in ("allow", "ask", "deny"):
            for rule in perms.get(kind) or []:
                data["permissions"].append({"layer": layer["id"], "kind": kind, "rule": rule})
        for k in ("defaultMode", "additionalDirectories"):
            if k in perms:
                data["permissions"].append({"layer": layer["id"], "kind": k, "rule": json.dumps(perms[k])})

    # Skill overrides apply per project (user-level overrides apply everywhere)
    overrides = {}
    for layer in layers:
        for name, mode in (settings_by_layer[layer["id"]].get("skillOverrides") or {}).items():
            overrides.setdefault(name, []).append({"layer": layer["id"], "mode": mode})

    def add_skill(name, path: Path, source, kind="skill"):
        fm = frontmatter(path)
        usage = skill_usage.get(name) or {}
        data["skills"].append(
            {
                "name": name,
                "kind": kind,
                "source": source,
                "path": tilde(path),
                "description": clip(fm.get("description")),
                "userOnly": str(fm.get("disable-model-invocation", "")).lower() == "true",
                "overrides": overrides.get(name.split(":")[-1], []),
                "usage": usage.get("usageCount", 0),
            }
        )

    def scan_skill_dir(root: Path, source, prefix=""):
        if not root.is_dir():
            return
        for d in sorted(root.iterdir()):
            md = d / "SKILL.md"
            if md.exists():
                name = frontmatter(md).get("name") or d.name
                add_skill(prefix + name, md, source)

    def scan_commands(root: Path, source, prefix=""):
        if not root.is_dir():
            return
        for f in sorted(root.glob("*.md")):
            add_skill(prefix + f.stem, f, source, kind="command")

    def scan_agents(root: Path, source, prefix=""):
        if not root.is_dir():
            return
        for f in sorted(root.glob("*.md")):
            fm = frontmatter(f)
            data["agents"].append(
                {
                    "name": prefix + (fm.get("name") or f.stem),
                    "source": source,
                    "path": tilde(f),
                    "description": clip(fm.get("description")),
                    "tools": fm.get("tools", ""),
                    "model": fm.get("model", ""),
                }
            )

    # User skills: own, symlinked packs, claude.ai-synced
    user_skills = CLAUDE_DIR / "skills"
    if user_skills.is_dir():
        for d in sorted(user_skills.iterdir()):
            if d.name == "synced":
                for bucket in d.iterdir():
                    if bucket.is_dir():
                        scan_skill_dir(bucket, "claude.ai")
                continue
            md = d / "SKILL.md"
            if md.exists():
                source = "user (linked)" if d.is_symlink() else "user"
                add_skill(frontmatter(md).get("name") or d.name, md, source)
    scan_commands(CLAUDE_DIR / "commands", "user")
    scan_agents(CLAUDE_DIR / "agents", "user")

    for proj in projects:
        src = f"project:{proj.name}"
        scan_skill_dir(proj / ".claude/skills", src)
        scan_commands(proj / ".claude/commands", src)
        scan_agents(proj / ".claude/agents", src)
        instr = [{"scope": proj.name, "path": tilde(f), "rel": str(f.relative_to(proj)), "lines": line_count(f)} for f in instruction_files(proj)]
        data["instructions"].extend(instr)

        mcp_file = read_json(proj / ".mcp.json") or {}
        local = settings_by_layer.get(f"local:{proj.name}", {})
        shared = settings_by_layer.get(f"project:{proj.name}", {})
        enabled = set(local.get("enabledMcpjsonServers") or []) | set(shared.get("enabledMcpjsonServers") or [])
        disabled = set(local.get("disabledMcpjsonServers") or []) | set(shared.get("disabledMcpjsonServers") or [])
        defined = (mcp_file.get("mcpServers") or {})
        for name, cfg in defined.items():
            status = "off" if name in disabled else "on" if name in enabled else "not approved"
            data["mcp"].append(
                {
                    "name": name,
                    "source": f"project:{proj.name}",
                    "file": tilde(proj / ".mcp.json"),
                    "type": cfg.get("type") or ("stdio" if cfg.get("command") else "?"),
                    "endpoint": safe_url(cfg.get("url")) or cfg.get("command", ""),
                    "status": status,
                }
            )
        for name in sorted(enabled - set(defined)):
            data["mcp"].append(
                {"name": name, "source": f"project:{proj.name}", "file": tilde(proj / ".claude/settings.local.json"),
                 "type": "?", "endpoint": "", "status": "approved but not defined"}
            )

    user_md = CLAUDE_DIR / "CLAUDE.md"
    if user_md.exists():
        data["instructions"].insert(0, {"scope": "All projects", "path": tilde(user_md), "rel": tilde(user_md), "lines": line_count(user_md)})

    for name, cfg in (claude_json.get("mcpServers") or {}).items():
        data["mcp"].append({"name": name, "source": "user", "file": "~/.claude.json", "type": cfg.get("type") or "stdio",
                            "endpoint": safe_url(cfg.get("url")) or cfg.get("command", ""), "status": "on"})
    for p, pcfg in (claude_json.get("projects") or {}).items():
        for name, cfg in (pcfg.get("mcpServers") or {}).items():
            data["mcp"].append({"name": name, "source": f"local:{Path(p).name}", "file": "~/.claude.json", "type": cfg.get("type") or "stdio",
                                "endpoint": safe_url(cfg.get("url")) or cfg.get("command", ""), "status": "on"})

    # Plugins: effective enablement follows user < project < local
    installed = (read_json(CLAUDE_DIR / "plugins/installed_plugins.json") or {}).get("plugins") or {}
    for pid, installs in sorted(installed.items()):
        if not installs:
            continue
        install = max(installs, key=lambda i: i.get("lastUpdated", ""))
        root = Path(install.get("installPath", ""))
        manifest = read_json(root / ".claude-plugin/plugin.json") or {}
        short = pid.split("@")[0]
        enabled_by = []
        for layer in layers:
            v = (settings_by_layer[layer["id"]].get("enabledPlugins") or {}).get(pid)
            if v is not None:
                enabled_by.append({"layer": layer["id"], "value": bool(v)})
        effective = {}
        user_val = next((e["value"] for e in enabled_by if e["layer"] == "user"), None)
        effective["All projects"] = user_val
        for proj in projects:
            val = user_val
            for lid in (f"project:{proj.name}", f"local:{proj.name}"):
                hit = next((e["value"] for e in enabled_by if e["layer"] == lid), None)
                if hit is not None:
                    val = hit
            effective[proj.name] = val

        before = (len(data["skills"]), len(data["agents"]), len(data["mcp"]), len(data["hooks"]))
        scan_skill_dir(root / "skills", f"plugin:{short}", prefix=f"{short}:")
        scan_commands(root / "commands", f"plugin:{short}", prefix=f"{short}:")
        scan_agents(root / "agents", f"plugin:{short}", prefix=f"{short}:")
        for name, cfg in ((read_json(root / ".mcp.json") or {}).get("mcpServers") or {}).items():
            data["mcp"].append({"name": name, "source": f"plugin:{short}", "file": tilde(root / ".mcp.json"),
                                "type": cfg.get("type") or "stdio", "endpoint": safe_url(cfg.get("url")) or cfg.get("command", ""),
                                "status": "plugin"})
        hooks_json = read_json(root / "hooks/hooks.json") or {}
        for event, groups in (hooks_json.get("hooks") or {}).items():
            for group in groups or []:
                for h in group.get("hooks") or []:
                    data["hooks"].append({"layer": f"plugin:{short}", "source": tilde(root / "hooks/hooks.json"), "event": event,
                                          "matcher": group.get("matcher") or "", "type": h.get("type", "command"),
                                          "body": h.get("command") or h.get("prompt") or "", "timeout": h.get("timeout")})
        after = (len(data["skills"]), len(data["agents"]), len(data["mcp"]), len(data["hooks"]))
        data["plugins"].append(
            {
                "id": pid,
                "name": short,
                "version": install.get("version", ""),
                "description": clip(manifest.get("description")),
                "scopes": sorted({i.get("scope", "") for i in installs}),
                "enabledBy": enabled_by,
                "effective": effective,
                "counts": dict(zip(("skills", "agents", "mcp", "hooks"), (a - b for a, b in zip(after, before)))),
                "usage": (plugin_usage.get(pid) or {}).get("usageCount", 0),
            }
        )

    # Auto-memory
    projects_dir = CLAUDE_DIR / "projects"
    if projects_dir.is_dir():
        for pdir in sorted(projects_dir.iterdir()):
            mem = pdir / "memory"
            if not mem.is_dir():
                continue
            for f in sorted(mem.glob("*.md")):
                if f.name == "MEMORY.md":
                    continue
                fm = frontmatter(f)
                data["memory"].append(
                    {
                        "project": re.sub(r"^-home-[^-]+-", "", pdir.name),
                        "name": fm.get("name") or f.stem,
                        "description": clip(fm.get("description")),
                        "type": fm.get("type", ""),
                        "path": tilde(f),
                    }
                )
    return data


def fingerprint(data: dict) -> str:
    """Hash of the config itself; usage counters are excluded so they never trigger a republish."""
    stable = json.loads(json.dumps(data))
    for row in stable["skills"] + stable["plugins"]:
        row.pop("usage", None)
    return hashlib.sha256(json.dumps(stable, sort_keys=True).encode()).hexdigest()[:16]


def claude_version() -> str:
    try:
        out = subprocess.run(["claude", "--version"], capture_output=True, text=True, timeout=10)
        return out.stdout.strip().split(" ")[0]
    except (OSError, subprocess.SubprocessError):
        return ""


def build() -> str:
    data = collect()
    fp = fingerprint(data)
    data["meta"] = {
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "fingerprint": fp,
        "claudeVersion": claude_version(),
        "builder": tilde(Path(__file__).resolve()),
    }
    payload = json.dumps(data).replace("</", "<\\/")
    DATA.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(TEMPLATE.read_text().replace("/*__DATA__*/null", payload))
    return fp


def load_state() -> dict:
    return read_json(STATE) or {}


def status() -> int:
    state = load_state()
    current = fingerprint(collect())
    changed = current != state.get("fingerprint")
    print(json.dumps({"url": state.get("url"), "changed": changed, "publishedAt": state.get("publishedAt")}))
    return 0


def mark_published(url: str | None) -> int:
    DATA.mkdir(parents=True, exist_ok=True)
    state = load_state()
    if url:
        state["url"] = url
    state["fingerprint"] = fingerprint(collect())
    state["publishedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    STATE.write_text(json.dumps(state, indent=2) + "\n")
    print(f"marked published: {state['fingerprint']} → {state.get('url')}")
    return 0


def main() -> int:
    cmd = sys.argv[1] if len(sys.argv) > 1 else "build"
    if cmd == "build":
        print(f"wrote {OUTPUT} ({build()})")
        return 0
    if cmd == "status":
        return status()
    if cmd == "mark-published":
        return mark_published(sys.argv[2] if len(sys.argv) > 2 else None)
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main())
