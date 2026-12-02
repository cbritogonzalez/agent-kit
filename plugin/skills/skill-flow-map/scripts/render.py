"""Validate scenarios.json against a skill inventory and render the flow-map page.

Usage:
  python3 -I render.py check <inventory.json> <scenarios.json> [<previous-inventory.json>]
  python3 -I render.py build <inventory.json> <scenarios.json> <template.html> <out.html>

`check` prints what changed upstream since the previous inventory and every problem
in scenarios.json; it exits 1 when scenarios.json references something that no
longer exists. `build` runs the same validation, then writes the page.
"""

import json
import sys
from pathlib import Path

NODE_KINDS = {"skill", "decision", "step", "end"}
EDGE_STYLES = {"solid", "dashed"}
DATA_PLACEHOLDER = "/*__FLOW_MAP_DATA__*/null"


def load(path: str) -> dict:
    return json.loads(Path(path).read_text())


def upstream_changes(old: dict, new: dict) -> list[str]:
    before = {s["name"]: s for s in old["skills"]}
    after = {s["name"]: s for s in new["skills"]}
    lines = [f"upstream {old['commit']} -> {new['commit']}"]
    for name in sorted(after.keys() - before.keys()):
        lines.append(f"  added    {name} ({after[name]['bucket']}, {after[name]['invocation']})")
    for name in sorted(before.keys() - after.keys()):
        lines.append(f"  removed  {name}")
    for name in sorted(before.keys() & after.keys()):
        a, b = before[name], after[name]
        changed = [k for k in ("bucket", "invocation", "shipped", "description") if a[k] != b[k]]
        if a["hash"] != b["hash"] and not changed:
            changed.append("content")
        if a["mentions"] != b["mentions"]:
            changed.append("mentions")
        if changed:
            lines.append(f"  changed  {name}: {', '.join(changed)}")
    if len(lines) == 1:
        lines.append("  no skill changes")
    return lines


def problems(inventory: dict, data: dict) -> tuple[list[str], list[str]]:
    known = {s["name"]: s for s in inventory["skills"]}
    errors, warnings = [], []
    used = set()
    scenario_ids = set()
    for sc in data["scenarios"]:
        sid = sc["id"]
        if sid in scenario_ids:
            errors.append(f"duplicate scenario id {sid}")
        scenario_ids.add(sid)
        node_ids = set()
        for node in sc["nodes"]:
            where = f"{sid}/{node['id']}"
            if node["id"] in node_ids:
                errors.append(f"{where}: duplicate node id")
            node_ids.add(node["id"])
            if node["kind"] not in NODE_KINDS:
                errors.append(f"{where}: unknown kind {node['kind']}")
            if node["kind"] == "skill":
                if node.get("skill") not in known:
                    errors.append(f"{where}: skill {node.get('skill')!r} is not in the inventory")
                else:
                    used.add(node["skill"])
            elif not node.get("label"):
                errors.append(f"{where}: {node['kind']} node needs a label")
        for edge in sc["edges"]:
            for end in (edge["from"], edge["to"]):
                if end not in node_ids:
                    errors.append(f"{sid}: edge {edge['from']}->{edge['to']} has unknown end {end}")
            if edge.get("style", "solid") not in EDGE_STYLES:
                errors.append(f"{sid}: edge {edge['from']}->{edge['to']} has unknown style")
        for name in sc.get("sources", []):
            if name not in known:
                errors.append(f"{sid}: source {name!r} is not in the inventory")
    for name, skill in sorted(known.items()):
        if skill["shipped"] and name not in used:
            warnings.append(f"shipped skill {name} appears in no scenario")
    return errors, warnings


def report(errors: list[str], warnings: list[str]) -> None:
    for line in errors:
        print(f"ERROR   {line}")
    for line in warnings:
        print(f"WARN    {line}")
    if not errors and not warnings:
        print("scenarios.json is consistent with the inventory")


def check(inventory_path: str, scenarios_path: str, previous_path: str | None = None) -> int:
    inventory = load(inventory_path)
    if previous_path and Path(previous_path).exists():
        print("\n".join(upstream_changes(load(previous_path), inventory)))
    errors, warnings = problems(inventory, load(scenarios_path))
    report(errors, warnings)
    return 1 if errors else 0


def build(inventory_path: str, scenarios_path: str, template_path: str, out_path: str) -> int:
    inventory, data = load(inventory_path), load(scenarios_path)
    errors, warnings = problems(inventory, data)
    report(errors, warnings)
    if errors:
        return 1
    template = Path(template_path).read_text()
    if DATA_PLACEHOLDER not in template:
        print(f"ERROR   template has no {DATA_PLACEHOLDER} placeholder")
        return 1
    payload = json.dumps({"inventory": inventory, **data}).replace("</", "<\\/")
    Path(out_path).write_text(template.replace(DATA_PLACEHOLDER, payload))
    print(f"wrote {out_path}")
    return 0


if __name__ == "__main__":
    command, *args = sys.argv[1:]
    sys.exit({"check": check, "build": build}[command](*args))
