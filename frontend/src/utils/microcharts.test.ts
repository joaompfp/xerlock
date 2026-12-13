import { describe, expect, it } from 'vitest'
import { bullet, segments, waterfall } from './microcharts'

describe('bullet', () => {
  it('puts the target inside the scale and says which side the value is on', () => {
    const b = bullet(8.3, 5, 'lte', 'pct')
    expect(b.fail).toBe(true)
    expect(b.tick).toBeGreaterThan(0)
    expect(b.tick).toBeLessThan(b.fill)
    expect(b.fill).toBeLessThanOrEqual(1)
  })
  it('passes at or inside the target, for a limit and for a floor', () => {
    expect(bullet(5, 5, 'lte', 'pct').fail).toBe(false)
    expect(bullet(93, 90, 'gte', 'pct').fail).toBe(false)
    expect(bullet(84, 90, 'gte', 'pct').fail).toBe(true)
    expect(bullet(1.0, 0.95, 'gte', 'ratio').fail).toBe(false)
    expect(bullet(0.8, 0.95, 'gte', 'ratio').fail).toBe(true)
  })
  it('does not round a value that just misses its target into a pass', () => {
    expect(bullet(0.949, 0.95, 'gte', 'ratio').fail).toBe(true)
    expect(bullet(5.01, 5, 'lte', 'pct').fail).toBe(true)
  })
  it('never leaves the scale, whatever the value or the target', () => {
    for (const [v, t] of [[0, 0], [250, 5], [-3, 5], [100, 100]] as const) {
      const b = bullet(v, t, 'lte', 'pct')
      for (const x of [b.fill, b.tick]) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1) }
    }
  })
})

describe('segments', () => {
  it('shares a whole out, dropping what is zero', () => {
    const s = segments([{ key: 'a', value: 3 }, { key: 'b', value: 0 }, { key: 'c', value: 1 }])
    expect(s.map(x => x.key)).toEqual(['a', 'c'])
    expect(s.map(x => x.share)).toEqual([75, 25])
  })
  it('draws nothing for a whole of zero', () => expect(segments([{ key: 'a', value: 0 }])).toEqual([]))
})

describe('waterfall', () => {
  it('chains each step from where the last ended and closes with the total from zero', () => {
    const w = waterfall([{ key: 'a', label: 'A', value: 5 }, { key: 'b', label: 'B', value: -2 }, { key: 'c', label: 'C', value: 4 }], 'Total')
    expect(w.rows.map(r => [r.from, r.to])).toEqual([[0, 5], [5, 3], [3, 7], [0, 7]])
    expect(w.rows[3]).toMatchObject({ total: true, value: 7, label: 'Total' })
    expect([w.min, w.max]).toEqual([0, 7])
  })
  it('keeps zero on the axis, and lets a step go below it', () => {
    const w = waterfall([{ key: 'a', label: 'A', value: -3 }], 'Total')
    expect([w.min, w.max]).toEqual([-3, 0])
  })
})
