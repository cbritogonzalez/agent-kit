import { expect, test } from 'claude-code/testing'

// The test runner has timers; a mod's own types leave them out.
declare function setTimeout(fn: (value?: unknown) => void, ms: number): unknown

const PANE = {
  plugin: 'task-graph',
  component: 'Pane',
  requestId: 'task-graph',
  surface: 'terminal',
  props: {
    title: 'Task status',
    isFocused: true,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const PLAN = {
  task: 'APP-2562: publish',
  steps: [
    { id: 'hooks', title: 'Pre-push hooks', state: 'done', summary: 'pyright, fast pytest and image imports pass' },
    { id: 'review', title: 'Review', state: 'running' },
    { id: 'round-1', title: 'Round 1', state: 'done', summary: '6 findings fixed with regression tests', parent: 'review' },
    { id: 'round-2', title: 'Round 2', state: 'waiting', summary: 'Decide whether to fix F7', parent: 'review' },
    { id: 'push', title: 'Push and open the PR', state: 'pending' },
  ],
}

test('the pane draws the plan and shows the step that waits on the person', async ($, on) => {
  on('command.register', () => ({ value: { command: 'status-graph' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__task-graph__set_status' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__task-graph__set_status', ...PLAN })
  const ui = await $.ui.mount(PANE)

  expect((await ui.find({ type: 'Text', text: /APP-2562: publish/ }))?.text).toBe('APP-2562: publish')
  expect((await ui.find({ type: 'Text', text: /Decide whether/ }))?.text).toBe(
    'Decide whether to fix F7',
  )

  await ui.press({ key: 'round-1' })

  expect((await ui.find({ type: 'Text', text: /findings fixed/ }))?.text).toBe(
    '6 findings fixed with regression tests',
  )
  await ui.unmount()
})

test('with no plan yet the pane says so', async $ => {
  const ui = await $.ui.mount(PANE)

  expect((await ui.find({ type: 'Text' }))?.text).toBe('No task in progress yet.')
  await ui.unmount()
})

function engine(on: any, pinned: string | null) {
  on('command.register', () => ({ value: { command: 'status-graph' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__task-graph__set_status' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  // Stands in for the linear-ticket mod: the ticket its pane shows, linked to the graph.
  on('state.get', { plugin: 'linear-ticket', key: 'view' }, () => ({
    value: { value: { issueId: pinned }, version: 1 },
  }))
  on('state.get', { plugin: 'linear-ticket', key: 'linked' }, () => ({
    value: { value: true, version: 1 },
  }))
}

test('with its own ticket pinned the graph draws the plan', async ($, on) => {
  engine(on, 'APP-2562')
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__task-graph__set_status', ...PLAN })
  const ui = await $.ui.mount(PANE)

  expect((await ui.find({ type: 'Text', text: /APP-2562: publish/ }))?.text).toBe('APP-2562: publish')
  await ui.unmount()
})

test('with another ticket pinned the graph says whose the current task is', async ($, on) => {
  engine(on, 'APP-7')
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__task-graph__set_status', ...PLAN })
  const ui = await $.ui.mount(PANE)

  expect((await ui.find({ type: 'Text', text: /No task for/ }))?.text).toBe(
    'No task for APP-7; the current one is for APP-2562. /ticket auto follows it.',
  )
  await ui.unmount()
})

test('a pinned ticket shows the plan it last had', async ($, on) => {
  engine(on, 'APP-7')
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__task-graph__set_status', ...PLAN, ticket: 'app-7', task: 'Older task' })
  await $.tool.call({ tool: 'mcp__task-graph__set_status', ...PLAN })
  const ui = await $.ui.mount(PANE)

  expect((await ui.find({ type: 'Text', text: /Older task/ }))?.text).toBe('Older task')
  await ui.unmount()
})

function commandEngine(on: any, opened: object, panes: object[]) {
  const calls: string[] = []
  on('command.register', (_: unknown, e: any) => ({ value: { command: e.name } }))
  on('tool.register', () => ({ value: { tool: 'mcp__task-graph__set_status' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('ui.open', (_: unknown, e: any) => {
    calls.push(`open${e.focus ? ' focus' : ''}`)
    return { value: opened }
  })
  on('ui.close', () => {
    calls.push('close')
    return { value: undefined }
  })
  on('ui.panes', () => ({ value: panes }))
  // A real timer fires once the hook that set it has returned.
  on('clock.after', async () => {
    await new Promise(resolve => setTimeout(resolve, TIMER_MS))
    return { value: undefined }
  })
  on('state.set', { plugin: 'task-graph', key: 'panel' }, (_: unknown, e: any, next: any) => {
    calls.push(`panel ${e.value}`)
    return next(e)
  })
  return calls
}

// The person typing the command at an 80-column terminal.
const typed = (command: string, args = '') =>
  ({
    command,
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  }) as const

const TIMER_MS = 5

const OPEN_PANE = { id: 'task-graph', title: 'Task status', isFocused: false, isPlaced: true }
const START = { cwd: '/', surface: 'terminal', isInteractive: true } as const

test('/status-graph says why the pane is not drawn', async ($, on) => {
  commandEngine(on, { isPlaced: false, reason: 'no-surface' }, [])
  await $.session.start(START)

  expect((await $.command.run(typed('status-graph'))).text).toBe(
    'Task status pane is open but not drawn: no-surface',
  )
})

test('/status-graph opens a closed pane', async ($, on) => {
  const calls = commandEngine(on, { isPlaced: true }, [])
  await $.session.start(START)

  expect((await $.command.run(typed('status-graph'))).text).toBe('Task status pane shown.')
  expect(calls).toEqual(['open focus'])
})

test('/status-graph brings a pane behind another tab to the front', async ($, on) => {
  const calls = commandEngine(on, { isPlaced: true }, [{ ...OPEN_PANE, isShown: false }])
  await $.session.start(START)

  expect((await $.command.run(typed('status-graph'))).text).toBe('Task status pane shown.')
  expect(calls).toEqual(['open focus'])
})

test('/status-graph closes a shown pane', async ($, on) => {
  const calls = commandEngine(on, { isPlaced: true }, [{ ...OPEN_PANE, isShown: true }])
  await $.session.start(START)

  expect((await $.command.run(typed('status-graph'))).text).toBe('Task status pane closed.')
  expect(calls).toEqual(['close'])
})

test('/status-graph open keeps a shown pane open', async ($, on) => {
  const calls = commandEngine(on, { isPlaced: true }, [{ ...OPEN_PANE, isShown: true }])
  await $.session.start(START)

  expect((await $.command.run(typed('status-graph', 'open'))).text).toBe('Task status pane shown.')
  expect(calls).toEqual(['open focus'])
})

test('/status-graph refuses an argument it does not know', async ($, on) => {
  const calls = commandEngine(on, { isPlaced: true }, [])
  await $.session.start(START)

  expect((await $.command.run(typed('status-graph', 'maybe'))).text).toBe(
    'Usage: /status-graph [open|close]',
  )
  expect(calls).toEqual([])
})

const BAND = {
  plugin: 'task-graph',
  component: 'AbovePrompt',
  surface: 'terminal',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

test('the panel button opens both panes when the task graph is closed', async ($, on) => {
  const calls = commandEngine(on, { isPlaced: true }, [])
  await $.session.start(START)
  const ui = await $.ui.mount(BAND)

  expect((await ui.find({ key: 'panel-toggle' }))?.text).toMatch(/Show panel/)
  await ui.press({ key: 'panel-toggle' })
  expect(calls).toEqual(['open focus', 'panel true'])
  await ui.unmount()
})

test('the panel button closes both panes when the task graph is open behind a tab', async ($, on) => {
  const calls = commandEngine(on, { isPlaced: true }, [{ ...OPEN_PANE, isShown: false }])
  await $.session.start(START)
  const ui = await $.ui.mount(BAND)

  expect((await ui.find({ key: 'panel-toggle' }))?.text).toMatch(/Hide panel/)
  await ui.press({ key: 'panel-toggle' })
  expect(calls).toEqual(['close', 'panel false'])
  await ui.unmount()
})

test('the panel button yields the band to a survey', async ($, on) => {
  commandEngine(on, { isPlaced: true }, [])
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, hasSurvey: true } })

  expect(await ui.find({ key: 'panel-toggle' })).toBeUndefined()
  await ui.unmount()
})
