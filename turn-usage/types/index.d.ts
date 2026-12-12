export type Step = { label: string; ms: number; pct: number }
export type Summary = { id: string; answer: string; ms: number; pct: number; steps: Step[] }

declare module 'claude-code' {
  interface PluginState {
    'turn-usage': { history: Shaped<Summary[]>; open: Shaped<string[]> }
  }
}
