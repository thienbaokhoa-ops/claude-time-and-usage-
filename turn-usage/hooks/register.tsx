import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Step, Summary } from '../types'

const history = atom({ plugin: 'turn-usage', key: 'history' } as const, [], { shape: 'history-2' })
const open = atom({ plugin: 'turn-usage', key: 'open' } as const, [], { shape: 'open-1' })

const fmt = (ms: number) => {
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)} minutes ${s % 60} seconds`
}
// The engine reports weekly usage to one decimal, so the extra digit is always 0.
const pctText = (p: number | null) => (p === null ? 'n/a' : `${p.toFixed(2)}%`)
const tokensText = (n: number) => `${n.toLocaleString('en-US')} tokens`

// Null when the engine has not reported the weekly window yet.
async function weekly($: any): Promise<number | null> {
  const u = await $.session.usage()
  const w = (u.rateLimits ?? []).find((r: any) => r.kind === 'seven_day')
  return w ? w.percentUsed : null
}

const diff = (from: number | null, to: number | null): number | null =>
  from === null || to === null ? null : Math.max(0, to - from)

export const register: Register = on => {
  let turnStart = 0
  let turnPct: number | null = null
  let prevPct: number | null = null
  let steps: Step[] = []

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      turnStart = await $.clock.now()
      turnPct = prevPct = await weekly($)
      steps = []
    }
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) return yield* next(e)
    const t0 = await $.clock.now()
    const res = yield* next(e)
    const ms = (await $.clock.now()) - t0
    const now = await weekly($)
    const tools = (res as any)?.toolUses?.map((t: any) => t.name ?? t.tool).filter(Boolean) ?? []
    steps.push({
      label: `Step ${e.index + 1}${tools.length ? ': ' + tools.join(', ') : ': answer'}`,
      ms,
      pct: diff(prevPct, now),
      tokens: (res as any)?.usage ? (res as any).usage.input_tokens + (res as any).usage.output_tokens : null,
    })
    prevPct = now ?? prevPct
    return res
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      const now = await weekly($)
      const summary: Summary = {
        id: e.turnId,
        answer: e.answer,
        ms: e.durationMs,
        pct: diff(turnPct, now),
        tokens: e.usage ? e.usage.input_tokens + e.usage.output_tokens : null,
        steps: [...steps],
      }
      await update($, history, h => [...h, summary].slice(-100))
    }
    return next(e)
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const text = e.props.text.trim()
    const list = await read($, history)
    const s = text.length === 0 ? undefined : list.find(h => h.answer.trim() === text || (text.length > 20 && h.answer.trim().endsWith(text)))
    if (s === undefined) return next(e)
    const openIds = await read($, open)
    const isOpen = openIds.includes(s.id)
    const { Box, Text, Button } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        {await next(e)}
        <Button
          key="toggle"
          label={`${fmt(s.ms)}-${pctText(s.pct)} weekly usage${s.tokens !== null ? ` (${tokensText(s.tokens)})` : ''}`}
          onPress={() => update($, open, v => (v.includes(s.id) ? v.filter(x => x !== s.id) : [...v, s.id]))}
        />
        {isOpen &&
          s.steps.map((st, i) => (
            <Text key={String(i)} dimColor>
              {st.label} — {fmt(st.ms)}-{pctText(st.pct)} weekly usage{st.tokens !== null ? ` (${tokensText(st.tokens)})` : ''}
            </Text>
          ))}
      </Box>
    )
  })
}
