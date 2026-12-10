export type StepState = 'done' | 'running' | 'waiting' | 'blocked' | 'pending'

export type Step = {
  id: string
  title: string
  state: StepState
  /** What was done in the step, in a few words. */
  summary?: string
  /** The id of the step this one is part of. */
  parent?: string
}

/** `ticket`: the Linear issue the task is for, which the ticket pane follows. */
export type Plan = { task: string; ticket: string | null; steps: Step[]; updatedAt: number }

/** The graph, drawn by any pane: `$.ui.render({ plugin: 'task-graph', component: 'graph', props })`. */
export type TaskGraphProps = {
  /** Rows the graph may take, its task, counts and summary lines included. */
  maxRows: number
  /** Drawn inside another pane: nothing without a plan, a one-line summary, a rule below. */
  isEmbedded: boolean
  /** How wide the rule below an embedded graph is drawn. */
  columns: number
  /** The ticket the host pane shows: its plan is drawn. `null` draws the current plan. */
  ticket: string | null
}

declare module 'claude-code' {
  interface PluginState {
    'task-graph': {
      plan: Shaped<Plan | null>
      /** The last plan of each ticket, so pinning an earlier ticket shows where it stood. */
      plans: Shaped<Record<string, Plan>>
      selected: Shaped<string | null>
      /** Whether the panel button last asked the side panes open; the pins mod follows each write. */
      panel: boolean
    }
    // Owned by the linear-ticket mod: the ticket its pane shows, and whether it is linked.
    'linear-ticket': {
      view: { issueId: string | null }
      linked: boolean
    }
  }
  interface PluginComponents {
    'task-graph': { graph: TaskGraphProps }
  }
}
