// How a slip against the compared schedule reads in the Gantt's Slip column.

export interface SlipCell { text: string; cls: string; title: string }

export const NO_SLIP: SlipCell = { text: '', cls: '', title: '' }

export function slipCellOf(d: number, was: string, what: string): SlipCell {
  return {
    text: (d > 0 ? '+' : '') + d + 'd',
    cls: d > 0 ? 'slip-late' : d < 0 ? 'slip-early' : '',
    title: d === 0 ? `${what} unchanged (${was})` : `${what} ${d > 0 ? 'later' : 'earlier'} by ${Math.abs(d)} calendar day${Math.abs(d) === 1 ? '' : 's'} (was ${was})`,
  }
}

