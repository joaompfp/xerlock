// The assessment report: a Word document of the review, written from the review document
// (utils/reviewDocument.ts) and nothing else. Deterministic prose — the sentences are
// fixed templates filled with the same figures the Health Check shows, so a report can be
// checked line by line against the app and against the JSON export.
//
// `docx` is loaded only when the report is actually generated, like ExcelJS for the
// workbook exports.

import type { ReviewDocument, ReviewCheck } from './reviewDocument'
import { formatDate } from './format'
import { triggerDownload } from './export'

const FONT = 'Calibri'
const BODY = 21 // half-points: 10.5 pt
const SMALL = 18

function utcStamp(iso: string): string {
  // "2026-12-08T22:40:11.000Z" -> "08-Dec-26 22:40 UTC". Built by hand, like every date
  // formatter in the app: toLocaleString would follow the machine's locale and zone, and a
  // forensic report must read the same wherever it was generated.
  const day = iso.slice(0, 10)
  const time = iso.slice(11, 16)
  return `${formatDate(`${day} 00:00`)} ${time} UTC`
}

function signed(v: number | null | undefined, unit: string): string {
  if (v == null) return '—'
  const r = Math.round(v * 10) / 10
  return `${r > 0 ? '+' : ''}${r} ${unit}`
}

/** A check's finding, said the way its unit is measured: "2 of 21 (9.5%)", "4", "1.00". */
function measured(c: ReviewCheck): string {
  if (c.unit === 'pct') return `${c.display} of ${c.denominator} (${Math.round(c.value * 10) / 10}%)`
  return String(c.display)
}

export function narrativeFilename(doc: ReviewDocument): string {
  const slug = (doc.project.name || 'schedule').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
  return `${slug}-assessment.docx`
}

export async function exportAssessmentDocx(doc: ReviewDocument): Promise<void> {
  const {
    Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell,
    WidthType, AlignmentType, BorderStyle, ShadingType,
  } = await import('docx')

  const border = { style: BorderStyle.SINGLE, size: 2, color: 'D0D5DB' }
  const cellBorders = { top: border, bottom: border, left: border, right: border }

  const p = (text: string, opts: { bold?: boolean; size?: number; after?: number; italics?: boolean } = {}) =>
    new Paragraph({
      spacing: { after: opts.after ?? 120 },
      children: [new TextRun({ text, font: FONT, size: opts.size ?? BODY, bold: opts.bold, italics: opts.italics })],
    })

  const lead = (text: string) => new Paragraph({ bullet: { level: 0 }, spacing: { after: 80 }, children: [new TextRun({ text, font: FONT, size: BODY })] })

  const heading = (text: string) =>
    new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 260, after: 100 }, children: [new TextRun({ text, font: FONT, size: 28, bold: true, color: '1F2937' })] })

  const cell = (text: string, opts: { bold?: boolean; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; fill?: string; size?: number } = {}) =>
    new TableCell({
      width: { size: 0, type: WidthType.AUTO },
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      borders: cellBorders,
      shading: opts.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.fill } : undefined,
      children: [new Paragraph({
        alignment: opts.align,
        children: [new TextRun({ text, font: FONT, size: opts.size ?? SMALL, bold: opts.bold })],
      })],
    })

  const table = (headers: string[], rows: string[][], alignRight: number[] = []) =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border },
      rows: [
        new TableRow({
          tableHeader: true,
          children: headers.map((h, i) => cell(h, { bold: true, fill: 'F2F4F6', align: alignRight.includes(i) ? AlignmentType.RIGHT : undefined })),
        }),
        ...rows.map(r => new TableRow({
          children: r.map((v, i) => cell(v, { align: alignRight.includes(i) ? AlignmentType.RIGHT : undefined })),
        })),
      ],
    })

  const a = doc.assessment
  const pr = doc.project
  const children: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] = []

  children.push(new Paragraph({
    spacing: { after: 60 },
    children: [new TextRun({ text: 'Schedule review', font: FONT, size: 40, bold: true, color: '111827' })],
  }))
  children.push(p(pr.name, { size: 26, bold: true, after: 40 }))
  // A review of recalculated values says so before anything else is read.
  for (const [i, line] of (doc.provenance ?? []).entries()) children.push(p(line, { bold: i === 0, after: i === (doc.provenance!.length - 1) ? 160 : 40 }))
  children.push(p(
    `${pr.activities} activities · ${pr.milestones} milestones · data date ${pr.data_date ? formatDate(pr.data_date) : 'none'} · ${pr.source_format ? pr.source_format.toUpperCase() : 'P6'} file`,
    { size: SMALL, after: 40 },
  ))
  children.push(p(
    `Generated ${utcStamp(doc.generated_at)} by ${doc.tool.name} ${doc.tool.version}. Read-only review: the file was parsed in memory and not modified.`,
    { size: SMALL, italics: true, after: 160 },
  ))

  children.push(heading('Assessment'))
  const profileLine = a.profile.summary
    ? `Assessed against ${a.profile.name || 'a contract profile'}${a.profile.summary !== a.profile.name ? ` (${a.profile.summary})` : ''}.`
    : 'Assessed against XERlock\'s default targets (DCMA\'s, where a DCMA metric exists).'
  children.push(p(profileLine))
  children.push(p(`${a.score}% — ${a.checks_passed} of ${a.checks_included} checks pass. Each check is worth its weight; a failing check costs that share of the 100.`, { bold: true }))
  if (a.failing.length) {
    children.push(p('Failing:', { bold: true, after: 40 }))
    for (const c of a.checks.filter(c => !c.pass)) {
      const refs = [c.clause ? `clause ${c.clause}` : '', c.severity ?? ''].filter(Boolean).join(', ')
      children.push(lead(`${c.source} ${c.label}${refs ? ` (${refs})` : ''} — target ${c.target}${c.unit === 'pct' ? '%' : ''}, measured ${measured(c)}.`))
    }
  } else {
    children.push(p('No measureable check fails on this file.'))
  }
  if (a.not_checkable.length) {
    children.push(p('Not checkable on this file:', { bold: true, after: 40 }))
    for (const n of a.not_checkable) children.push(lead(`${n.label} — ${n.reason}.`))
  }

  children.push(heading('Checks'))
  children.push(table(
    ['Check', 'Clause', 'Severity', 'Target', 'Measured', 'Result'],
    a.checks.map(c => [
      `${c.source} ${c.label}`,
      c.clause ?? '—',
      c.severity ?? '—',
      `${c.target}${c.unit === 'pct' ? '%' : ''}${c.param != null ? ` (over ${c.param} d)` : ''}`,
      measured(c),
      c.pass ? 'Pass' : 'Fail',
    ]),
    [3, 4],
  ))
  children.push(p('', { after: 60 }))

  children.push(heading('The programme'))
  children.push(table(
    ['Measure', 'Value'],
    [
      ['Activities', String(pr.activities)],
      ['Complete / in progress / not started', `${pr.complete} / ${pr.active} / ${pr.not_started}`],
      ['Activities complete (count, not duration-weighted)', `${pr.pct_complete}%`],
      ['Earliest start', pr.earliest_start ? formatDate(pr.earliest_start) : '—'],
      ['Latest finish', pr.latest_end ? formatDate(pr.latest_end) : '—'],
      ['Longest path activities', String(pr.longest_path_activities)],
      ['Critical activities', String(pr.critical_activities)],
      ['Negative float activities', String(pr.negative_float_activities)],
    ],
    [1],
  ))

  children.push(heading('Critical path and recalculation'))
  const rc = doc.scheduling.recalculation as { supported?: boolean; reason?: string | null; compared?: number; differing?: number } | null
  const cpt = doc.scheduling.critical_path_test as { passed?: boolean; delayed_task_id?: number; finish_delta_hrs?: number; expected_delta_hrs?: number } | null
  const cpli = doc.scheduling.cpli as { value?: number } | null
  children.push(p(
    rc?.supported
      ? `The recalculation engine reproduced the file's dates and float on ${rc.compared} activities, with ${rc.differing} differing.`
      : `The recalculation could not run: ${rc?.reason || 'no reason reported'}.`,
  ))
  children.push(p(
    cpt
      ? `DCMA 12 Critical Path Test: ${cpt.passed ? 'pass' : 'fail'} — a delay to activity ${cpt.delayed_task_id} moved the finish by ${signed(cpt.finish_delta_hrs, 'h')} against ${signed(cpt.expected_delta_hrs, 'h')} of working time.`
      : 'DCMA 12 Critical Path Test: not performed (the recalculation does not reproduce the file exactly, or no incomplete activity on the longest path drives the finish).',
  ))
  children.push(p(`CPLI: ${cpli?.value != null ? cpli.value.toFixed(2) : 'not computable on this file'}.`))

  children.push(heading('Reviewer\'s notes'))
  if (!doc.notes.annotated_activities && !doc.notes.unmatched) {
    children.push(p('No notes were raised on this file.'))
  } else {
    children.push(p(
      `${doc.notes.annotated_activities} annotated ${doc.notes.annotated_activities === 1 ? 'activity' : 'activities'} (${doc.notes.open} open, ${doc.notes.closed} closed); ${doc.notes.unmatched} notes not matching an activity in this file.`,
    ))
    const open = doc.notes.items.filter(n => n.status === 'open')
    if (open.length) {
      children.push(table(
        ['Activity', 'Severity', 'Note'],
        open.slice(0, 100).map(n => [`${n.activity_code} — ${n.activity_name ?? ''}`, n.severity ?? '—', n.note]),
      ))
      if (open.length > 100) children.push(p(`Only the first 100 open notes are listed here; the Review report (.xlsx) and the JSON document hold all ${open.length}.`, { size: SMALL, italics: true }))
    }
  }

  children.push(heading('Method'))
  for (const line of doc.method) children.push(lead(line))
  children.push(p(`Checks whose figures rest on the file's own dates are computed from ${pr.source_format === 'mspdi' || pr.source_format === 'mpp' ? 'Microsoft Project\'s rules' : 'P6\'s rules'}; the standard behind each figure is in docs/METHODOLOGY.md.`, { size: SMALL, italics: true }))

  const document = new Document({
    creator: `${doc.tool.name} ${doc.tool.version}`,
    title: `Schedule review — ${pr.name}`,
    description: 'Read-only schedule assessment',
    sections: [{ properties: {}, children }],
  })
  const blob = await Packer.toBlob(document)
  triggerDownload(blob, narrativeFilename(doc))
}

/** The review document as JSON, the machine-readable twin of the .docx. */
export function reviewDocumentJson(doc: ReviewDocument): string {
  return JSON.stringify(doc, null, 2)
}
