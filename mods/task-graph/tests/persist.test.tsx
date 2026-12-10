import { expect, test } from 'claude-code/testing'

const START = { cwd: '/', surface: 'terminal', isInteractive: true } as const
const PLAN = {
  task: 'APP-2562: publish',
  steps: [
    { id: 'review', title: 'Review', state: 'done', summary: '6 findings fixed' },
    { id: 'push', title: 'Push', state: 'running' },
  ],
}
const EARLIER = {
  task: 'APP-2100: earlier work',
  ticket: 'APP-2100',
  steps: [{ id: 'ship', title: 'Ship', state: 'done' }],
  updatedAt: 1,
}

const COMPOSE = {
  model: 'claude-opus-5-5',
  promptModel: 'claude-opus-5-5',
  surfaces: ['terminal'],
  tools: [],
  outputStyle: { name: 'default', isKeepingCodingInstructions: true },
  traits: [],
} as const

/** The store every session shares, as a map; `raceOnce` makes the first write lose to another session's. */
function fakeStore(on: any, initial: Record<string, unknown>, { raceOnce = false } = {}) {
  const values = new Map(Object.entries(initial))
  let version = 1
  let hasRaced = !raceOnce
  on('store.get', (_: unknown, e: any) => ({ value: values.get(e.key), version }))
  on('store.set', (_: unknown, e: any) => {
    if (!hasRaced) {
      hasRaced = true
      version++
      return { value: { isSet: false, version } }
    }
    if (e.ifVersion !== undefined && e.ifVersion !== version) {
      return { value: { isSet: false, version } }
    }
    values.set(e.key, e.value)
    version++
    return { value: { isSet: true, version } }
  })
  return values
}

function quietEngine(on: any) {
  on('command.register', () => ({ value: { command: 'status-graph' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__task-graph__set_status' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
}

/** The plans this session holds, as the mod last wrote them. */
function keptPlans(on: any): () => object {
  let last: object = {}
  on('state.set', { plugin: 'task-graph', key: 'plans' }, (_: unknown, e: any, next: any) => {
    // A shaped atom's write carries its tag beside the value.
    last = e.value.value
    return next(e)
  })
  return () => last
}

test('each plan is kept with the conversation, so a resume brings it back', async ($, on) => {
  fakeStore(on, {})
  const written: { key: string; lasts?: string }[] = []
  on('state.set', { plugin: 'task-graph' }, (_: unknown, e: any, next: any) => {
    written.push({ key: e.key, lasts: e.lasts })
    return next(e)
  })

  await $.tool.call({ tool: 'mcp__task-graph__set_status', ...PLAN })

  expect(written.find(each => each.key === 'plan')?.lasts).toBe('transcript')
})

test("a ticket's plan joins the ones other sessions stored, after losing a race", async ($, on) => {
  const store = fakeStore(on, { 'plans-2': { 'APP-2100': EARLIER } }, { raceOnce: true })

  await $.tool.call({ tool: 'mcp__task-graph__set_status', ...PLAN })

  expect(Object.keys(store.get('plans-2') as object).sort()).toEqual(['APP-2100', 'APP-2562'])
})

test('a store that refuses every write still leaves the plan in this session', async ($, on) => {
  on('store.get', () => ({ deny: 'store locked' }))
  const kept = keptPlans(on)

  await $.tool.call({ tool: 'mcp__task-graph__set_status', ...PLAN })

  expect(Object.keys(kept())).toEqual(['APP-2562'])
})

test('a session starts with the plans earlier sessions stored, and drops what is not a plan', async ($, on) => {
  quietEngine(on)
  fakeStore(on, { 'plans-2': { 'APP-2100': EARLIER, 'APP-9': { task: 'no steps' } } })
  const kept = keptPlans(on)

  await $.session.start(START)

  expect(Object.keys(kept())).toEqual(['APP-2100'])
})

test('no guidance file leaves the prompt as it was', async ($, on) => {
  on('prompt.compose', () => ({ sections: [] }))
  on('fs.read', () => ({ deny: 'no such file' }))

  const { sections } = await $.prompt.compose(COMPOSE)

  expect(sections).toEqual([])
})

test('the guidance Claude is given comes from GUIDANCE.md', async ($, on) => {
  on('prompt.compose', () => ({ sections: [] }))
  on('fs.read', (_: unknown, e: any) =>
    e.path.endsWith('/GUIDANCE.md')
      ? { value: '## Task status pane\n\nUse `mcp__task-graph__set_status`.\n' }
      : { deny: `unexpected read of ${e.path}` },
  )

  const { sections } = await $.prompt.compose(COMPOSE)

  const guidance = sections.find(each => each.id === 'task-graph:guidance')
  expect(guidance?.text).toMatch(/^## Task status pane/)
  expect(guidance?.text).toContain('mcp__task-graph__set_status')
})
