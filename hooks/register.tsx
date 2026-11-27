import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren, SessionRateLimit, SessionUsage } from 'claude-code'

import type { Limit, Snap } from '../types'

// `limits`, not the old `snap` key: the earlier version stored plain numbers there.
const snap = atom({ plugin: 'usage-meter', key: 'limits' } as const, null)
const tps = atom({ plugin: 'usage-meter', key: 'tps' } as const, null)
const tick = atom({ plugin: 'usage-meter', key: 'tick' } as const, 0)

// Width tiers in band cells: labels shorten, then step aside; numbers always fit.
type Tier = 'full' | 'half' | 'split' | 'side' | 'narrow'
const tierOf = (cols: number): Tier =>
  cols >= 80 ? 'full' : cols >= 64 ? 'half' : cols >= 50 ? 'split' : cols >= 38 ? 'side' : 'narrow'

const colorOf = (pct: number) => (pct >= 90 ? 'error' : pct >= 70 ? 'warning' : 'text')

const toLimit = (r?: SessionRateLimit): Limit | undefined =>
  r && { pct: r.percentUsed, resetsAt: r.resetsAt ? Date.parse(r.resetsAt) : undefined }

const toSnap = (u: Pick<SessionUsage, 'context' | 'rateLimits'>): Snap => ({
  fiveHour: toLimit(u.rateLimits.find(r => r.kind === 'five_hour')),
  sevenDay: toLimit(u.rateLimits.find(r => r.kind === 'seven_day')),
  context: u.context.percent,
})

// "2d 15h", "3h 20m", "12m"; short keeps only the first unit.
const countdown = (ms: number, short: boolean) => {
  const m = Math.max(0, Math.floor(ms / 60000))
  const d = Math.floor(m / 1440)
  const h = Math.floor((m % 1440) / 60)
  const parts = d ? [`${d}d`, `${h}h`] : h ? [`${h}h`, `${m % 60}m`] : [`${m}m`]
  return short ? parts[0] : parts.join(' ')
}

const shortText = (s: Snap) =>
  [
    s.sevenDay && `Wk ${Math.round(s.sevenDay.pct)}%`,
    s.fiveHour && `5h ${Math.round(s.fiveHour.pct)}%`,
    s.context !== undefined && `Ctx ${Math.round(s.context)}%`,
  ]
    .filter(Boolean)
    .join(' · ')

const warned = new Set<string>()

async function store($: EngineInterface, s: Snap) {
  await update($, snap, () => s)
  $.ui.status(shortText(s) || undefined)
  for (const [k, l] of [['weekly', s.sevenDay], ['5-hour', s.fiveHour]] as const) {
    if (l && l.pct >= 90 && !warned.has(k)) {
      warned.add(k)
      $.ui.toast(`Claude ${k} usage at ${Math.round(l.pct)}%`)
    }
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    await store($, toSnap(await $.session.usage()))
    // Redraw once a minute so the reset countdowns move.
    $.clock.every(60_000, () => void update($, tick, n => n + 1))
    return r
  })

  on('session.measure', async ($, e, next) => {
    await store($, toSnap(e))
    return next(e)
  })

  // Output tokens per second of each model response: first streamed chunk to end.
  on('turn.step', async function* ($, e, next) {
    const stream = next(e)
    let first = 0
    for await (const chunk of stream) {
      if (!first) first = await $.clock.now()
      yield chunk
    }
    const result = await stream.result
    const out = result.usage?.output_tokens ?? 0
    const secs = first ? ((await $.clock.now()) - first) / 1000 : 0
    if (out >= 20 && secs > 0.2) await update($, tps, () => Math.round(out / secs))
    return result
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const s = await read($, snap)
    if (e.props.hasSurvey || s === null) return next(e)

    await read($, tick)
    const speed = await read($, tps)
    const now = await $.clock.now()
    const tier = tierOf(e.props.bodyColumns)
    const { Box, Text } = $.ui.resolve(e)
    const thin = e.surface === 'terminal' ? 1 : 0.2

    const chip = (key: string, children: RenderChildren[]) => (
      <Box key={key} flexDirection="row" alignItems="center" gap={1} paddingX={1} paddingY={0} borderStyle="round" borderColor="subtle">
        {children}
      </Box>
    )

    const limitChip = (key: string, long: string, short: string, l?: Limit) => {
      if (!l) return null
      const label = tier === 'full' ? long : tier === 'half' || tier === 'split' ? short : null
      const reset =
        l.resetsAt !== undefined && (tier === 'full' || tier === 'half')
          ? countdown(l.resetsAt - now, tier === 'half')
          : null
      return chip(key, [
        label && <Text key="l" dimColor>{label}</Text>,
        <Box key="b" width={5} height={thin} backgroundColor="subtle">
          <Box width={`${Math.min(100, Math.max(0, l.pct))}%`} height={thin} backgroundColor={colorOf(l.pct)} />
        </Box>,
        <Text key="p" color={colorOf(l.pct)} tabular>{`${Math.round(l.pct)}%`}</Text>,
        reset && <Text key="r" dimColor tabular>{reset}</Text>,
      ])
    }

    const showSpeed = speed !== null && (tier === 'full' || tier === 'half')
    const showCtx = s.context !== undefined && tier !== 'narrow'

    return (
      <Box flexDirection="row" gap={1} overflow="hidden">
        {limitChip('wk', 'Weekly', 'Wk', s.sevenDay)}
        {limitChip('5h', '5-hour', '5h', s.fiveHour)}
        {showSpeed &&
          chip('tps', [
            <Text key="i" color="warning">⚡</Text>,
            <Text key="v" tabular>{`~${speed}`}</Text>,
            <Text key="u" dimColor>{tier === 'full' ? 'token/s' : 'tok/s'}</Text>,
          ])}
        {showCtx &&
          chip('ctx', [
            <Text key="l" dimColor>{tier === 'full' ? 'Context' : 'Ctx'}</Text>,
            <Text key="v" tabular>{`${Math.round(s.context ?? 0)}%`}</Text>,
          ])}
      </Box>
    )
  })
}
