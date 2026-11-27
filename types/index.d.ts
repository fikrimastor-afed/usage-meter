export type Limit = { pct: number; resetsAt?: number }
export type Snap = { fiveHour?: Limit; sevenDay?: Limit; context?: number }

declare module 'claude-code' {
  interface PluginState {
    'usage-meter': { limits: Snap | null; tps: number | null; tick: number }
  }
}
