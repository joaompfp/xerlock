import { describe, it, expect } from 'vitest'
import { layoutGraph, NODE_WIDTH, NODE_HEIGHT, RANK_GAP_X, CANVAS_PADDING, type LayoutInput, type RankedNode } from './graphLayout'
import { makeActivity, link } from '../testing/factories'
import type { Activity } from '../types/schedule'

const ranked = (a: Activity, rank: number, order = 0): RankedNode => ({ id: a.task_id, a, rank, order })
const input = (acts: RankedNode[], over: Partial<LayoutInput> = {}): LayoutInput => ({
  raw: acts, edgeMeta: [], critical: new Set(), visible: new Set(acts.map(r => r.id)), baseVisible: new Set(acts.map(r => r.id)),
  rankById: new Map(), canvasWidth: 5000, ...over,
})
const wide = (n: number) => CANVAS_PADDING * 2 + n * NODE_WIDTH + (n - 1) * RANK_GAP_X   // exactly n columns

describe('layoutGraph', () => {
  it('has a default canvas and nothing on it for an empty network', () => {
    expect(layoutGraph(input([]))).toEqual({ nodes: [], edges: [], width: 400, height: 300 })
  })

  it('puts a rank in a column and stacks the activities of one rank, in order', () => {
    const a = makeActivity(), b = makeActivity(), c = makeActivity()
    const r = layoutGraph(input([ranked(a, 0, 0), ranked(b, 0, 1), ranked(c, 1, 0)]))
    const [na, nb, nc] = r.nodes
    expect(na.x).toBe(nb.x)                                   // same column
    expect(nb.y).toBeGreaterThan(na.y)                        // stacked under it
    expect(nc.x - na.x).toBe(NODE_WIDTH + RANK_GAP_X)         // the next rank is one column on
    expect(na.dir).toBe(1)
  })

  it('wraps into rows like a snake: the second row reads back from the right', () => {
    const acts = [0, 1, 2, 3].map(() => makeActivity())
    const r = layoutGraph(input(acts.map((a, i) => ranked(a, i)), { canvasWidth: wide(2) }))     // two columns per row
    const [n0, n1, n2, n3] = r.nodes
    expect([n0.row, n1.row, n2.row, n3.row]).toEqual([0, 0, 1, 1])
    expect([n0.dir, n2.dir]).toEqual([1, -1])
    expect(n2.x).toBe(n1.x)                                   // the row turns round under where the last one ended
    expect(n3.x).toBe(n0.x)
    expect(n2.y).toBeGreaterThan(n0.y)
  })

  it('sizes the canvas to what is on it: padding either side and below (the first row starts at the top)', () => {
    const a = makeActivity()
    const r = layoutGraph(input([ranked(a, 0)]))
    expect(r.width).toBe(CANVAS_PADDING + NODE_WIDTH + CANVAS_PADDING)
    expect(r.height).toBe(NODE_HEIGHT + CANVAS_PADDING)
  })

  it('flags critical, near-critical and negative-float nodes, and milestones', () => {
    const crit = makeActivity(), near = makeActivity(), neg = makeActivity({ is_negative_float: true }), ms = makeActivity({ task_type: 'TT_FinMile' })
    const acts = [crit, near, neg, ms]
    const r = layoutGraph(input(acts.map((a, i) => ranked(a, i)), { critical: new Set([crit.task_id]), baseVisible: new Set([crit.task_id, near.task_id]) }))
    const by = (a: Activity) => r.nodes.find(n => n.id === a.task_id)!
    expect(by(crit).critical).toBe(true)
    expect(by(crit).nearCritical).toBe(false)            // a critical node is not also near-critical
    expect(by(near).nearCritical).toBe(true)
    expect(by(neg).negativeFloat).toBe(true)
    expect(by(ms).milestone).toBe(true)
  })

  it('writes the float so that none, negative and zero are never confused', () => {
    const nul = makeActivity({ total_float_hrs: null }), z = makeActivity({ total_float_hrs: 0 }), n = makeActivity({ total_float_hrs: -16, calendar_hrs_per_day: 8 }), p = makeActivity({ total_float_hrs: 80, calendar_hrs_per_day: 8 })
    const r = layoutGraph(input([nul, z, n, p].map((a, i) => ranked(a, i))))
    expect(r.nodes.map(x => x.floatDaysLabel)).toEqual(['— float', '0d float', '-2d float', '10d float'])
  })

  it('marks only the recalculated end of a date range: an actual start is the file\'s, and the duration is never recalculated', () => {
    const recalc = { stored: { early_start: null, early_end: null, late_start: null, late_end: null, total_float_hrs: 0, free_float_hrs: 0, is_critical: false }, differs: [], differs_known: true }
    const running = makeActivity({ act_start: '2026-03-01 08:00', early_start: '2026-03-02 08:00', early_end: '2026-03-05 16:00', recalc } as Partial<Activity>)
    const notStarted = makeActivity({ early_start: '2026-03-02 08:00', early_end: '2026-03-05 16:00', recalc } as Partial<Activity>)
    const file = makeActivity({ early_start: '2026-03-02 08:00', early_end: '2026-03-05 16:00' })
    const [a, b, c] = layoutGraph(input([running, notStarted, file].map((x, i) => ranked(x, i)))).nodes
    expect([a.startRecalc, a.endRecalc]).toEqual([false, true])
    expect([b.startRecalc, b.endRecalc]).toEqual([true, true])
    expect([c.startRecalc, c.endRecalc]).toEqual([false, false])
    expect(a.endLabel).not.toBe('')
  })

  it('counts the neighbours that are not on the chart, on the node they hang from', () => {
    const a = makeActivity(), b = makeActivity(), hidden = makeActivity()
    link(a, b); link(hidden, a)
    const r = layoutGraph(input([ranked(a, 0), ranked(b, 1)], { visible: new Set([a.task_id, b.task_id]) }))
    expect(r.nodes.find(n => n.id === a.task_id)!.hiddenCount).toBe(1)     // `hidden` precedes it
    expect(r.nodes.find(n => n.id === b.task_id)!.hiddenCount).toBe(0)
  })

  it('joins two nodes in a row with an edge that leaves the forward side and enters the backward side', () => {
    const a = makeActivity(), b = makeActivity()
    const r = layoutGraph(input([ranked(a, 0), ranked(b, 1)], { edgeMeta: [{ id: 'e', from: a.task_id, to: b.task_id, type: 'PR_FS', lagHrs: 16 }], critical: new Set([a.task_id, b.task_id]) }))
    const [na, nb] = r.nodes
    const e = r.edges[0]
    expect(e.path.startsWith(`M ${na.x + NODE_WIDTH / 2} ${na.y}`)).toBe(true)       // out of a's right edge
    expect(e.path.endsWith(`${nb.x - NODE_WIDTH / 2} ${nb.y}`)).toBe(true)           // into b's left edge
    expect(e.label).toBe('FS +2d')
    expect(e.criticalEdge).toBe(true)
    expect(e.x0).toBeLessThanOrEqual(na.x + NODE_WIDTH / 2)
    expect(e.x1).toBeGreaterThanOrEqual(nb.x - NODE_WIDTH / 2)
  })

  it('anchors an edge on the other sides in a row that reads right to left', () => {
    const acts = [0, 1, 2, 3].map(() => makeActivity())
    const r = layoutGraph(input(acts.map((a, i) => ranked(a, i)), {
      canvasWidth: wide(2), edgeMeta: [{ id: 'e', from: acts[2].task_id, to: acts[3].task_id, type: 'PR_FS', lagHrs: 0 }],
    }))
    const from = r.nodes[2]
    expect(from.dir).toBe(-1)
    expect(r.edges[0].path.startsWith(`M ${from.x - NODE_WIDTH / 2} ${from.y}`)).toBe(true)   // leaves on the left, which is forward here
  })
})
