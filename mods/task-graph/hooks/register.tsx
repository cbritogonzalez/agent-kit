import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Plan, Step, StepState } from '../types'

const PANE = 'task-graph'
const PANE_TITLE = 'Task status'
const TOOL = 'set_status'
const MAX_STEPS = 60
const MAX_SUMMARY_CHARACTERS = 160
// Rows the graph keeps beside its steps: task, counts and the chosen step's summary.
const CHROME_ROWS = 6
// The same, drawn inside another pane: no blank row, a one-line summary and a rule.
const EMBEDDED_CHROME_ROWS = 5
const RULE = '─'
const MAX_KEPT_PLANS = 20
const TICKET_ID = /\bAPP-\d+\b/i
// Opens or closes both side panes: this one and the pins mod's.
const PANEL_COMMAND = 'panel'
const PINS_COMMAND = 'pins'

// Change a tag when its value's fields change: it declines what an earlier version stored.
const plan = atom({ plugin: 'task-graph', key: 'plan' } as const, null, { shape: 'plan-2' })
const plans = atom({ plugin: 'task-graph', key: 'plans' } as const, {}, { shape: 'plans-1' })
const TICKET_VIEW = { plugin: 'linear-ticket', key: 'view' } as const
const TICKET_LINKED = { plugin: 'linear-ticket', key: 'linked' } as const
const selected = atom({ plugin: 'task-graph', key: 'selected' } as const, null, {
  shape: 'selected-1',
})

const STATES: readonly StepState[] = ['done', 'running', 'waiting', 'blocked', 'pending']

const LOOK: Record<StepState, { glyph: string; color: string; label: string }> = {
  done: { glyph: '✓', color: 'success', label: 'done' },
  running: { glyph: '▶', color: 'claude', label: 'running' },
  waiting: { glyph: '?', color: 'permission', label: 'waiting on you' },
  blocked: { glyph: '✗', color: 'error', label: 'blocked' },
  pending: { glyph: '○', color: 'inactive', label: 'pending' },
}

const GUIDANCE = `## Task status pane

The person follows your progress in a "Task status" pane that draws the current task as a graph. Keep it current with the \`${TOOL}\` tool:
- Call it when you start work with more than two steps, whenever a step starts, finishes, gets blocked or waits on the person, and when the task ends.
- Send the whole plan each time: every step, in order, with its state. Nest a step under another with \`parent\`.
- Give each finished or waiting step a \`summary\` of what was done or what is needed, in at most 12 plain words (e.g. "6 findings fixed, all pinned by regression tests").
- Use \`waiting\` when the person has to decide or act, and say what in the summary.
- Pass the Linear issue the task is for as \`ticket\` (e.g. "APP-2562"): the ticket pane follows it.
- Start a new plan (a new \`task\`) only when the person moves to a different task.`

const STEP_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Stable id, e.g. "review-2".' },
    title: { type: 'string', description: 'A few words naming the step.' },
    state: { type: 'string', enum: STATES },
    summary: {
      type: 'string',
      description: 'At most 12 words: what was done, or what is needed to go on.',
    },
    parent: { type: 'string', description: 'The id of the step this one is part of.' },
  },
  required: ['id', 'title', 'state'],
}

/** An explicit ticket, else one named in the task, e.g. "APP-2562: stop /aoi freezing". */
function ticketOf(given: unknown, task: string): string | null {
  const named = (typeof given === 'string' ? given : task).match(TICKET_ID)?.[0]
  return named === undefined ? null : named.toUpperCase()
}

/**
 * The plan to draw beside `ticket`: its own, or the current one when that is tied to no
 * ticket. `elsewhere` names the ticket the current plan is for when it is not drawn.
 */
function planFor(
  ticket: string | null,
  current: Plan | null,
  kept: Record<string, Plan>,
): { shown: Plan | null; elsewhere: string | null } {
  if (ticket === null || current?.ticket === ticket) return { shown: current, elsewhere: null }
  const own = kept[ticket]
  if (own !== undefined) return { shown: own, elsewhere: null }
  if (current === null || current.ticket === null) return { shown: current, elsewhere: null }
  return { shown: null, elsewhere: current.ticket }
}

function keepLatest(kept: Record<string, Plan>, latest: Plan): Record<string, Plan> {
  if (latest.ticket === null) return kept
  const all = { ...kept, [latest.ticket]: latest }
  const newest = Object.values(all)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_KEPT_PLANS)
  return Object.fromEntries(newest.map(each => [each.ticket as string, each]))
}

function toStep(value: unknown): Step | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  if (typeof raw.id !== 'string' || typeof raw.title !== 'string') return null
  const state = STATES.find(each => each === raw.state) ?? 'pending'
  const summary =
    typeof raw.summary === 'string' ? raw.summary.slice(0, MAX_SUMMARY_CHARACTERS) : undefined
  const parent = typeof raw.parent === 'string' ? raw.parent : undefined
  return { id: raw.id, title: raw.title, state, summary, parent }
}

/** Parents first, each followed by its own steps, so the graph reads top to bottom. */
function inGraphOrder(steps: Step[]): { step: Step; depth: number; isLast: boolean }[] {
  const ids = new Set(steps.map(step => step.id))
  const childrenOf = (parent: string | undefined) =>
    steps.filter(step => (step.parent && ids.has(step.parent) ? step.parent : undefined) === parent)
  const out: { step: Step; depth: number; isLast: boolean }[] = []
  const walk = (parent: string | undefined, depth: number) => {
    const children = childrenOf(parent)
    children.forEach((step, index) => {
      out.push({ step, depth, isLast: index === children.length - 1 })
      walk(step.id, depth + 1)
    })
  }
  walk(undefined, 0)
  return out
}

type PaneWish = 'open' | 'close' | 'toggle'

/** `/status-graph` and `/panel` take `open` or `close`; nothing toggles. */
function wishOf(args: string): PaneWish | null {
  const word = args.trim().toLowerCase()
  if (word === '') return 'toggle'
  return word === 'open' || word === 'close' ? word : null
}

async function paneOf($: EngineInterface) {
  return (await $.ui.panes()).find(each => each.id === PANE)
}

/** `focus` raises a pane that sits behind another tab, such as the pins pane. */
async function showPane($: EngineInterface): Promise<string> {
  const opened = await $.ui.open({ id: PANE, title: PANE_TITLE, focus: true })
  return opened.isPlaced
    ? 'Task status pane shown.'
    : `Task status pane is open but not drawn: ${opened.reason}`
}

async function closePane($: EngineInterface): Promise<string> {
  await $.ui.close({ id: PANE })
  return 'Task status pane closed.'
}

function counts(steps: Step[]): string {
  return STATES.map(state => [state, steps.filter(step => step.state === state).length] as const)
    .filter(([, count]) => count > 0)
    .map(([state, count]) => `${count} ${LOOK[state].label}`)
    .join(' · ')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'status-graph',
      description: 'Show or hide the current task as a graph of its steps',
      argumentHint: '[open|close]',
    })
    await $.command.register({
      name: PANEL_COMMAND,
      description: 'Show or hide the side panes: Task status and Pins',
      argumentHint: '[open|close]',
    })
    await $.tool.register({
      name: 'set_status',
      description:
        'Updates the "Task status" pane the person watches: the current task drawn as a graph of its steps. Send the whole plan each call.',
      isDeferred: false,
      isConcurrencySafe: true,
      inputSchema: {
        type: 'object',
        properties: {
          task: { type: 'string', description: 'The task in a few words, e.g. "Publish APP-2562".' },
          ticket: {
            type: 'string',
            description:
              'The Linear issue the task is for, e.g. "APP-2562"; the ticket pane follows it. Read from `task` when left out.',
          },
          steps: { type: 'array', items: STEP_SCHEMA, maxItems: MAX_STEPS },
        },
        required: ['task', 'steps'],
      },
    })
    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    return {
      ...composed,
      sections: [
        ...composed.sections,
        { id: 'task-graph:guidance', text: GUIDANCE, scope: 'session' },
      ],
    }
  })

  // A toggle shows the pane unless it is the one in front: one behind a tab comes forward.
  on('command.run', { command: 'status-graph' }, async ($, e) => {
    const wish = wishOf(e.args)
    if (wish === null) return { text: 'Usage: /status-graph [open|close]' }
    const isShown = (await paneOf($))?.isShown === true
    const isClosing = wish === 'close' || (wish === 'toggle' && isShown)
    return { text: isClosing ? await closePane($) : await showPane($) }
  })

  // Both panes follow this one: open, even behind the pins tab, counts as the panel being open.
  // The pins pane is the pins mod's to open, through its command, run once this one returns:
  // a command run inside a hook would wait on the run that hook holds.
  on('command.run', { command: PANEL_COMMAND }, async ($, e) => {
    const wish = wishOf(e.args)
    if (wish === null) return { text: `Usage: /${PANEL_COMMAND} [open|close]` }
    const isOpen = (await paneOf($)) !== undefined
    const isClosing = wish === 'close' || (wish === 'toggle' && isOpen)
    $.clock.after(0, async () => {
      const commands = await $.command.list()
      if (!commands.some(each => each.name === PINS_COMMAND)) return
      await $.command
        .run({ command: PINS_COMMAND, args: isClosing ? 'close' : 'open' })
        .catch(error => $.ui.toast(`Pins pane not ${isClosing ? 'closed' : 'opened'}: ${String(error)}`))
    })
    if (!isClosing) return { text: await showPane($) }
    await closePane($)
    return { text: 'Side panes closed.' }
  })

  on('tool.run', { tool: 'mcp__task-graph__set_status' }, async ($, e) => {
    // A tool's arguments sit on the event itself, beside `tool` and `tool_use_id`.
    const task = typeof e.task === 'string' ? e.task : 'Current task'
    const steps = (Array.isArray(e.steps) ? e.steps : [])
      .map(toStep)
      .filter((step): step is Step => step !== null)
      .slice(0, MAX_STEPS)
    const previous = await read($, plan)
    const latest: Plan = { task, ticket: ticketOf(e.ticket, task), steps, updatedAt: Date.now() }
    await update($, plan, () => latest)
    await update($, plans, kept => keepLatest(kept, latest))
    if (previous?.task !== task) await update($, selected, () => null)
    return { result: `Status pane updated: ${steps.length} steps.` }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) =>
    $.ui.render({
      plugin: 'task-graph',
      component: 'graph',
      props: {
        maxRows: e.props.scroll.bodyRows,
        isEmbedded: false,
        columns: e.props.bodyColumns,
        // Linked, it shows the ticket pane's ticket; unlinked, Claude's current task.
        ticket:
          (await read($, TICKET_LINKED)) === false
            ? null
            : ((await read($, TICKET_VIEW))?.issueId ?? null),
      },
    }),
  )

  on('ui.render', { plugin: 'task-graph', component: 'graph' }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const { maxRows, isEmbedded, columns, ticket } = e.props
    const { shown: current, elsewhere } = planFor(ticket, await read($, plan), await read($, plans))
    const rule = <Text dimColor>{RULE.repeat(Math.max(1, columns))}</Text>
    if (elsewhere !== null) {
      return (
        <Box flexDirection="column">
          <Text dimColor wrap="truncate-end">
            No task for {ticket}; the current one is for {elsewhere}. /ticket auto follows it.
          </Text>
          {isEmbedded && rule}
        </Box>
      )
    }
    if (!current || current.steps.length === 0) {
      return isEmbedded ? (
        <Box />
      ) : (
        <Box flexDirection="column">
          <Text dimColor>No task in progress yet.</Text>
          <Text dimColor>Claude draws one here as soon as it starts multi-step work.</Text>
        </Box>
      )
    }
    const choice = await read($, selected)
    const rows = inGraphOrder(current.steps)
    const room = Math.max(1, maxRows - (isEmbedded ? EMBEDDED_CHROME_ROWS : CHROME_ROWS))
    const focusStep =
      current.steps.find(step => step.id === choice) ??
      current.steps.find(step => step.state === 'waiting') ??
      current.steps.find(step => step.state === 'blocked') ??
      [...current.steps].reverse().find(step => step.state === 'running') ??
      [...current.steps].reverse().find(step => step.state === 'done')
    const focusAt = rows.findIndex(row => row.step.id === focusStep?.id)
    const start = Math.max(0, Math.min(focusAt - Math.floor(room / 2), rows.length - room))
    const visible = rows.slice(start, start + room)

    return (
      <Box flexDirection="column">
        <Text bold wrap="truncate-end">
          {current.task}
        </Text>
        <Text dimColor wrap="truncate-end">
          {counts(current.steps)}
        </Text>
        {visible.map(({ step, depth, isLast }) => {
          const look = LOOK[step.state]
          const branch = depth === 0 ? '' : `${'  '.repeat(depth - 1)}${isLast ? '└─' : '├─'}`
          const isFocus = step.id === focusStep?.id
          return (
            <Box key={step.id} flexDirection="row">
              <Text dimColor>{branch}</Text>
              <Text color={look.color}>{look.glyph} </Text>
              <Button
                key={step.id}
                plain
                dimColor={step.state === 'pending'}
                onPress={() => update($, selected, () => step.id)}
              >
                {isFocus ? <Text bold>{step.title}</Text> : step.title}
              </Button>
            </Box>
          )
        })}
        {focusStep && (
          <Box flexDirection="column" marginTop={isEmbedded ? 0 : 1}>
            <Text color={LOOK[focusStep.state].color} wrap="truncate-end">
              {focusStep.title} · {LOOK[focusStep.state].label}
            </Text>
            <Text wrap={isEmbedded ? 'truncate-end' : 'wrap'}>
              {focusStep.summary ?? 'No summary yet.'}
            </Text>
          </Box>
        )}
        {isEmbedded && rule}
      </Box>
    )
  })
}
