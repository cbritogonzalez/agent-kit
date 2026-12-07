export type Pin = {
  id: string
  title: string
  /** Markdown, as Claude wrote it. */
  summary: string
  /** The transcript row the Jump button scrolls to; absent when no row matched. */
  messageUuid?: string
  pinnedAt: number
}

declare module 'claude-code' {
  interface PluginState {
    pins: { pins: Shaped<Pin[]> }
    // Owned by the task-graph mod: whether the side panel ctrl+x p toggles is open.
    'task-graph': { panel: boolean }
  }
}
