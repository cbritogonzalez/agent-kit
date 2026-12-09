import type { SessionMessage } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'pins',
  component: 'Pane',
  requestId: 'pins',
  props: {
    title: 'Pins',
    isFocused: false,
    bodyColumns: 50,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const ROWS: SessionMessage[] = [
  { role: 'user', text: 'How should we cache tiles?', toolUses: [], uuid: 'u1' },
  { role: 'assistant', text: 'We could put **CloudFront** in front of TiTiler and cache by mosaic hash.', toolUses: [], uuid: 'a1' },
  { role: 'user', text: 'Only for prod though', toolUses: [], uuid: 'u2' },
  { role: 'assistant', text: 'Agreed: prod only, with a 1h TTL.', toolUses: [], uuid: 'a2' },
  { role: 'user', text: 'pin that', toolUses: [], uuid: 'u3' },
]

const PIN = {
  title: 'Cache tiles behind CloudFront',
  summary: '- CloudFront in front of TiTiler\n- Prod only, 1h TTL',
}

test('a pin anchors to the quoted reply', async ($, on) => {
  const written: string[] = []
  // The kit has no transcript to scroll, so check the row Jump will scroll to.
  on('state.set', { plugin: 'pins' }, (_, e, next) => {
    written.push(JSON.stringify(e))

    return next(e)
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.now', () => ({ value: 1_000 }))
  on('session.messages', () => ({ value: ROWS }))
  const ran = await $.tool.call({
    tool: 'mcp__pins__pin',
    ...PIN,
    anchor: 'put CloudFront in front of TiTiler',
  })
  expect(JSON.stringify(ran)).toContain('the message the anchor was copied from')

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /Cache tiles/ }))?.text).toBe(PIN.title)
    await ui.unmount()
  }

  expect(written.join()).toContain('"messageUuid":"a1"')
  expect(written.join()).toContain('"lasts":"transcript"')
})

test('an anchor that matches nothing falls back to the last reply before the prompt', async ($, on) => {
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.now', () => ({ value: 1_000 }))
  on('session.messages', () => ({ value: ROWS }))

  const written: string[] = []
  on('state.set', { plugin: 'pins' }, (_, e, next) => {
    written.push(JSON.stringify(e))

    return next(e)
  })

  const ran = await $.tool.call({ tool: 'mcp__pins__pin', ...PIN, anchor: 'words that were never written' })

  expect(JSON.stringify(ran)).toContain('anchor not found')
  expect(written.join()).toContain('"messageUuid":"a2"')
})

test('Unpin removes the card and keeps the list with the conversation', async ($, on) => {
  const written: { lasts?: string }[] = []
  on('state.set', { plugin: 'pins' }, (_, e, next) => {
    written.push(e)

    return next(e)
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.now', () => ({ value: 1_000 }))
  on('session.messages', () => ({ value: ROWS }))
  await $.tool.call({ tool: 'mcp__pins__pin', ...PIN, anchor: 'prod only' })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const unpin = await ui.find({ type: 'Button', text: /Unpin/ })
  await ui.press({ key: String(unpin?.key) })

  expect((await ui.find({ type: 'Text', text: /No pins yet/ }))?.text).toBe('No pins yet.')
  expect(written.at(-1)?.lasts).toBe('transcript')
  await ui.unmount()
})

test('/pin asks Claude to pin the latest idea, or the topic typed after it', async ($, on) => {
  const clock = mock.clock(on)
  const sent: string[] = []
  on('prompt.submit', (_, e) => {
    sent.push(e.text)

    return { text: e.text }
  })
  const typed = {
    command: 'pin',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: true, columns: 160 },
  } as const

  await $.command.run({ ...typed, args: '' })
  await $.command.run({ ...typed, args: ' the caching plan ' })
  await clock.advance(0)

  expect(sent[0]).toContain('Pin that: the latest idea')
  expect(sent[1]).toContain('Pin this: the caching plan.')
})


function paneEngine(on: any, panes: object[]) {
  const calls: string[] = []
  on('ui.open', (_: unknown, e: any) => {
    calls.push(`open${e.focus ? ' focus' : ''}`)
    return { value: { isPlaced: true } }
  })
  on('ui.close', () => {
    calls.push('close')
    return { value: undefined }
  })
  on('ui.panes', () => ({ value: panes }))
  return calls
}

const typed = (args = '') =>
  ({
    command: 'pins',
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  }) as const

const PINS_PANE = { id: 'pins', title: 'Pins', isFocused: false, isPlaced: true }

test('/pins opens a closed pane in front', async ($, on) => {
  const calls = paneEngine(on, [])

  expect((await $.command.run(typed())).text).toBe('No pins yet: say "pin that" after an idea.')
  expect(calls).toEqual(['open focus'])
})

test('/pins brings a pane behind another tab to the front', async ($, on) => {
  const calls = paneEngine(on, [{ ...PINS_PANE, isShown: false }])

  await $.command.run(typed())
  expect(calls).toEqual(['open focus'])
})

test('/pins closes a shown pane', async ($, on) => {
  const calls = paneEngine(on, [{ ...PINS_PANE, isShown: true }])

  expect((await $.command.run(typed())).text).toBe('Pins pane closed.')
  expect(calls).toEqual(['close'])
})

test('/pins open, as /panel sends it, leaves the task graph in front', async ($, on) => {
  const calls = paneEngine(on, [])

  await $.command.run(typed('open'))
  expect(calls).toEqual(['open'])
})

test('/pins close closes a pane behind another tab', async ($, on) => {
  const calls = paneEngine(on, [{ ...PINS_PANE, isShown: false }])

  expect((await $.command.run(typed('close'))).text).toBe('Pins pane closed.')
  expect(calls).toEqual(['close'])
})
