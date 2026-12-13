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

export interface PlacedMarker { key: string; label: string; pct: number; row: number }

/** Labelled points on an axis, as percentages of it, each in the first row where its label clears the one before:
 *  two markers close together stack into rows instead of printing over each other. A point outside the axis is dropped. */
export function placeMarkers(items: { key: string; label: string; x: number }[], min: number, max: number, minGapPct = 14): PlacedMarker[] {
  const span = max - min
  if (!(span > 0)) return []
  const placed = items
    .map(i => ({ key: i.key, label: i.label, pct: (100 * (i.x - min)) / span }))
    .filter(i => i.pct >= -0.5 && i.pct <= 100.5)
    .sort((a, b) => a.pct - b.pct)
  const lastInRow: number[] = []
  return placed.map(m => {
    let row = lastInRow.findIndex(last => m.pct - last >= minGapPct)
    if (row === -1) row = lastInRow.length
    lastInRow[row] = m.pct
    return { ...m, pct: Math.min(100, Math.max(0, m.pct)), row }
  })
}

/** A point's place on an axis as a percentage, clamped to it; 50 when the axis has no extent. */
export function axisPct(x: number, min: number, max: number): number {
  if (!(max > min)) return 50
  return Math.min(100, Math.max(0, (100 * (x - min)) / (max - min)))
}

/** A signed value as a bar from the middle: how far to the right (positive) or left (negative) of the largest magnitude, 0 to 50. */
export function deltaSpan(value: number, maxAbs: number): { side: 'later' | 'earlier' | 'none'; width: number } {
  if (!value || !(maxAbs > 0)) return { side: 'none', width: 0 }
  return { side: value > 0 ? 'later' : 'earlier', width: Math.min(50, (50 * Math.abs(value)) / maxAbs) }
}
