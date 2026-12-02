---
name: config-page
description: Rebuild the Claude Code Setup page from the local config and republish it to its artifact link.
disable-model-invocation: true
---

Refresh the "Claude Code Setup" artifact, which lists every hook, skill, agent, MCP server, plugin, setting and memory on this machine. The builder never puts secrets on the page: env values, MCP headers and args, and URL query strings are dropped.

Every command below runs with `CONFIG_PAGE_DATA="${CLAUDE_PLUGIN_DATA}/config-page"` set, so output and publish state survive plugin updates.

0. First run only: if `${CLAUDE_PLUGIN_DATA}/config-page/published.json` doesn't exist but `~/.claude/config-page/published.json` does, copy that file over, so the page keeps its URL.
1. Run `python3 "${CLAUDE_SKILL_DIR}/build.py" status`. It prints `url`, `changed` and `publishedAt`.
2. Run `python3 "${CLAUDE_SKILL_DIR}/build.py" build`. It writes `config-page.html` in the data directory and prints its path.
3. Publish that file with the Artifact tool. If step 1 gave a `url`: pass it as `url`, with no `icon`, and read it first with `action: "read"` if this session has not read or published it yet. If there is no `url`: publish with `icon: "settings"`.
4. Run `python3 "${CLAUDE_SKILL_DIR}/build.py" mark-published <url>` with the artifact URL.
5. Tell the user in one line that the page was refreshed, and whether anything had changed since the last publish (`changed` from step 1).

Do not change the page's design or the builder unless the user asks.
