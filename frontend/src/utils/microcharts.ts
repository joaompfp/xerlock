// The geometry of the small charts that stand in for sentences (components/ui/BulletBar.vue, StackBar.vue):
// plain numbers in, fractions of a width out, so the drawing is a thin layer over something that is tested.

export interface Bullet {
  /** How far the value reaches, 0 to 1 of the scale. */
  fill: number
  /** Where the target sits, 0 to 1 of the scale. */
  tick: number
  /** The value is on the wrong side of the target. */
  fail: boolean
}

/** A value against its target on one scale. The scale runs to a little past whichever of the two is larger, so
 *  the target is always inside it and a value far beyond the target still fits. A percentage never exceeds 100. */
export function bullet(value: number, target: number, cmp: 'lte' | 'gte', unit: 'pct' | 'ratio'): Bullet {
  const v = Math.max(0, value)
  const hi = Math.max(v, target)
  const max = unit === 'pct' ? Math.min(100, hi > 0 ? hi * 1.4 : 100) : Math.max(1.2, hi * 1.2)
  const clamp = (x: number) => Math.min(1, Math.max(0, x / max))
  return { fill: clamp(v), tick: clamp(target), fail: cmp === 'lte' ? v > target : v < target }
}

export interface Segment<K extends string = string> { key: K; value: number; share: number }

/** Parts of a whole as shares of 100. Parts that are zero are dropped; a whole of zero draws nothing. */
export function segments<K extends string>(parts: { key: K; value: number }[]): Segment<K>[] {
  const total = parts.reduce((t, p) => t + Math.max(0, p.value), 0)
  if (!total) return []
  return parts.filter(p => p.value > 0).map(p => ({ key: p.key, value: p.value, share: (100 * p.value) / total }))
}

export interface WaterfallRow { key: string; label: string; value: number; from: number; to: number; total: boolean }
export interface Waterfall { rows: WaterfallRow[]; min: number; max: number }

/** Steps that add up to a total, as floating bars on one axis: each starts where the one before ended, and the last
 *  row is the total itself, from zero. The domain always holds zero, so a total of nothing still has an axis. */
export function waterfall(steps: { key: string; label: string; value: number }[], totalLabel: string): Waterfall {
  let cum = 0
  const rows: WaterfallRow[] = steps.map(s => {
    const row = { key: s.key, label: s.label, value: s.value, from: cum, to: cum + s.value, total: false }
    cum += s.value
    return row
  })
  rows.push({ key: 'total', label: totalLabel, value: cum, from: 0, to: cum, total: true })
  const all = rows.flatMap(r => [r.from, r.to, 0])
  return { rows, min: Math.min(...all), max: Math.max(...all) }
}
