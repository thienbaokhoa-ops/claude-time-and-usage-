export type Step = { label: string; ms: number; pct: number | null; tokens: number | null }
export type Summary = { id: string; answer: string; ms: number; pct: number | null; tokens: number | null; steps: Step[] }

declare module 'claude-code' {
  interface PluginState {
    'turn-usage': { history: Shaped<Summary[]>; open: Shaped<string[]> }
  }
}
