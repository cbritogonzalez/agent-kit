import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionMessage } from 'claude-code'

import type { Pin } from '../types'

const PANE = 'pins'
const PANE_TITLE = 'Pins'
const TOOL = 'pin'
const TOOL_CALLED_AS = 'mcp__pins__pin'
const ROWS_SEARCHED = 1000

// Change the tag when Pin's fields change: it declines what an earlier version stored.
const pins = atom({ plugin: 'pins', key: 'pins' } as const, [], { shape: 'pins-1' })

const TOOL_DESCRIPTION = `Pin a summary of an idea from this conversation to the user's Pins side pane, so they can glance back at it later and jump to where it was discussed.

Call this whenever the user says "pin that", "pin this", "pin it" or similar, or runs /pin. "That" is the most recent idea, proposal or plan under discussion, together with the back-and-forth that refined it; when the user names a topic ("pin the caching plan"), pin that topic instead. Don't call it unasked.

- title: what the idea is, in at most 8 words.
- summary: markdown, at most about 8 short bullets. Give the idea as it stands now, then the decisions and changes made while iterating on it, then any open questions. Name concrete files, commands and values. Write it to make sense on its own, weeks later.
- anchor: a verbatim snippet of 5 to 15 consecutive words copied from YOUR OWN earlier message where the idea was first proposed. The pane's Jump button scrolls to that message. Copy plain words; skip markdown symbols.`

const INPUT_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'At most 8 words.' },
    summary: { type: 'string', description: 'Markdown bullets: the idea, what changed while iterating, open questions.' },
    anchor: {
      type: 'string',
      description: 'A verbatim 5–15 word snippet from your message that first proposed the idea.',
    },
  },
  required: ['title', 'summary', 'anchor'],
}

/** What /pin sends Claude: the latest idea, or the topic typed after the command. */
const pinRequest = (topic: string) =>
  topic === ''
    ? 'Pin that: the latest idea we discussed, with what we changed while iterating on it. Call the pin tool, then reply in one line.'
    : `Pin this: ${topic}. Summarize it from our conversation, including what we changed while iterating on it. Call the pin tool, then reply in one line.`

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[*_`#>|~[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/**
 * The row the anchor was copied from, newest first; else the last reply before the
 * user's latest prompt (the "pin that" message), so Jump still lands near the idea.
 */
const findAnchorRow = (rows: readonly SessionMessage[], anchor: string) => {
  const needle = normalize(anchor)
  const replies = rows.filter(row => row.role === 'assistant' && row.text !== '' && row.uuid)
  const match = needle === '' ? undefined : replies.findLast(row => normalize(row.text).includes(needle))

  if (match) return { uuid: match.uuid, isExact: true }

  const promptIndex = rows.findLastIndex(row => row.role === 'user' && row.text !== '' && !row.toolResults?.length)
  const before = rows.slice(0, promptIndex === -1 ? rows.length : promptIndex)
  const fallback = before.findLast(row => row.role === 'assistant' && row.text !== '' && row.uuid)

  return { uuid: fallback?.uuid, isExact: false }
}

const openPane = ($: EngineInterface) => $.ui.open({ id: PANE, title: PANE_TITLE })

/** `/pins` takes `open` or `close`; nothing toggles. */
const wishOf = (args: string) => {
  const word = args.trim().toLowerCase()
  if (word === '') return 'toggle'

  return word === 'open' || word === 'close' ? word : null
}

const jumpTo = async ($: EngineInterface, pin: Pin) => {
  if (!pin.messageUuid) {
    $.ui.toast('This pin has no message to jump to.')

    return
  }
  const moved = await $.ui.scroll({ to: { requestId: pin.messageUuid }, block: 'start' })

  if ('deny' in moved && moved.deny) {
    $.ui.toast(`Can't jump there: ${moved.deny}`)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'pins',
      description: 'Show or hide the pinned summaries of this session',
      argumentHint: '[open|close]',
    })
    await $.command.register({
      name: 'pin',
      description: 'Pin a summary of the latest idea, or of the topic you name, to the Pins pane',
      argumentHint: '[what to pin]',
    })
    await $.tool.register({
      name: TOOL,
      title: 'Pin',
      description: TOOL_DESCRIPTION,
      inputSchema: INPUT_SCHEMA,
      isDeferred: false,
      isConcurrencySafe: true,
    })
    if ((await read($, pins)).length > 0) void openPane($)

    return next(e)
  })

  // A toggle shows the pane unless it is the one in front: one behind a tab comes forward.
  on('command.run', { command: 'pins' }, async ($, e) => {
    const wish = wishOf(e.args ?? '')
    if (wish === null) return { text: 'Usage: /pins [open|close]', isTextDisplayOnly: true }

    const isShown = (await $.ui.panes()).some(pane => pane.id === PANE && pane.isShown)
    // No `text`: the pane opening or closing says enough, and a line would reach the model too.
    if (wish === 'close' || (wish === 'toggle' && isShown)) {
      await $.ui.close({ id: PANE })

      return {}
    }

    // `focus` raises it over the task graph's tab when the person asked for this pane alone.
    await $.ui.open({ id: PANE, title: PANE_TITLE, ...(wish === 'toggle' && { focus: true }) })

    return {}
  })

  // The task-graph mod's panel button: this pane follows each write, never coming to the front.
  on('state.set', { plugin: 'task-graph', key: 'panel' }, async ($, e, next) => {
    const written = await next(e)
    if (e.value === true) await openPane($)
    else await $.ui.close({ id: PANE })

    return written
  })

  on('command.run', { command: 'pin' }, ($, e) => {
    const text = pinRequest((e.args ?? '').trim())
    // A prompt submitted inside this hook would wait on the turn the hook holds: send it once it has returned.
    $.clock.after(0, () => $.prompt.submit({ text, asUser: true }))

    return { text: 'Pinning…', isTextDisplayOnly: true }
  })

  // Answered here, ahead of the permission check: a pin only writes this pane's state.
  on('tool.call', { tool: TOOL_CALLED_AS }, async ($, e) => {
    const input = e as unknown as { title?: unknown; summary?: unknown; anchor?: unknown }
    const title = typeof input.title === 'string' ? input.title.trim() : ''
    const summary = typeof input.summary === 'string' ? input.summary.trim() : ''
    const anchor = typeof input.anchor === 'string' ? input.anchor : ''

    if (title === '' || summary === '') {
      return { deny: 'A pin needs a title and a summary.' }
    }

    const rows = await $.session.messages({ last: ROWS_SEARCHED })
    const found = 'deny' in rows ? { uuid: undefined, isExact: false } : findAnchorRow(rows, anchor)
    const pinnedAt = await $.clock.now()
    const pin: Pin = { id: `${pinnedAt}-${Math.random().toString(36).slice(2, 8)}`, title, summary, messageUuid: found.uuid, pinnedAt }

    // Every write keeps the list with the conversation: one without `lasts` stops it coming back.
    await update($, pins, list => [...list, pin], { lasts: 'transcript' })
    void openPane($)

    // A registered tool's result reaches the model as text.
    const jumpTarget = found.isExact
      ? 'the message the anchor was copied from'
      : 'anchor not found; Jump goes to the last reply before the request instead'

    return { result: `Pinned "${title}". Jump target: ${jumpTarget}.` }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Markdown } = $.ui.resolve(e)
    const list = await read($, pins)

    if (list.length === 0) {
      return (
        <Box flexDirection="column">
          <Text dimColor>No pins yet.</Text>
          <Text dimColor>Say "pin that" after an idea and Claude will summarize it here.</Text>
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        {[...list].reverse().map(pin => (
          <Box flexDirection="column" borderStyle="round" paddingX={1}>
            <Text bold>{pin.title}</Text>
            <Markdown text={pin.summary} />
            <Box flexDirection="row" gap={2}>
              <Button key={`jump-${pin.id}`} label="Jump to this point" onPress={() => jumpTo($, pin)} />
              <Button
                key={`unpin-${pin.id}`}
                label="Unpin"
                dimColor
                onPress={() => update($, pins, all => all.filter(one => one.id !== pin.id), { lasts: 'transcript' })}
              />
            </Box>
          </Box>
        ))}
      </Box>
    )
  })
}
