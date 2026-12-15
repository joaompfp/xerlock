// The standalone build parses files in the browser with Pyodide (localParser.worker.ts).
// This runs that same path under Node: the Python files the build ships, loaded into
// Pyodide the way the worker loads them, parsing the sample. A file the readers import
// but the build leaves out, or Python the runtime can't run, fails here, not on a
// user's machine.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadPyodide } from 'pyodide'
import { STANDALONE_PYTHON_FILES } from '../../scripts/standalone-files.mjs'
import { opencpmFiles } from '../../scripts/opencpm-source.mjs'

const repo = fileURLToPath(new URL('../../../', import.meta.url))

describe('standalone parser (Pyodide)', () => {
  it('parses the sample with the files the build ships', async () => {
    const py = await loadPyodide()
    py.FS.mkdirTree('/xerlock/backend')
    for (const name of STANDALONE_PYTHON_FILES) {
      py.FS.writeFile(`/xerlock/backend/${name}`, readFileSync(`${repo}backend/${name}`, 'utf8'))
    }
    py.FS.mkdirTree('/xerlock/opencpm')
    for (const [name, text] of Object.entries(await opencpmFiles())) py.FS.writeFile(`/xerlock/opencpm/${name}`, text)
    py.runPython("import sys; sys.path.insert(0, '/xerlock')")
    py.FS.writeFile('/tmp/upload.bin', readFileSync(`${repo}examples/sample-schedule.xer`))
    const json = py.runPython(
      "import json\nfrom backend.schedule import parse_schedule\njson.dumps(parse_schedule('/tmp/upload.bin'))",
    ) as string
    const data = JSON.parse(json)
    expect(data.activities).toHaveLength(24)
    expect(data.project.proj_short_name).toBe('DEMO-DC-01')
    expect(data.project.recalculation.supported).toBe(true)
    expect(data.project.recalculation.differing).toBe(0)
  }, 120_000)

  it('writes a working copy with the files the build ships', async () => {
    const py = await loadPyodide()
    py.FS.mkdirTree('/xerlock/backend')
    for (const name of STANDALONE_PYTHON_FILES) {
      py.FS.writeFile(`/xerlock/backend/${name}`, readFileSync(`${repo}backend/${name}`, 'utf8'))
    }
    py.FS.mkdirTree('/xerlock/opencpm')
    for (const [name, text] of Object.entries(await opencpmFiles())) py.FS.writeFile(`/xerlock/opencpm/${name}`, text)
    py.runPython("import sys; sys.path.insert(0, '/xerlock')")
    py.FS.writeFile('/tmp/source.xer', readFileSync(`${repo}examples/sample-schedule.xer`))
    py.FS.writeFile('/tmp/edits.json', JSON.stringify([
      { op: 'set_name', task_id: 1, name: 'Renamed in the browser' },
      { op: 'insert_activity', code: 'ZZ-BROWSER', name: 'Inserted in the browser', days: 2 },
    ]))
    const json = py.runPython(
      "import json\nfrom backend.xerwrite import build\n"
      + "edits = json.load(open('/tmp/edits.json'))\n"
      + "payload, derived = build(open('/tmp/source.xer','rb').read(), edits, source_name='sample-schedule.xer', version='test')\n"
      + "open('/tmp/out.xer','wb').write(derived)\n"
      + "json.dumps({**{k: v for k, v in payload.items() if k != 'xer_base64'}, 'bytes': len(derived)})",
    ) as string
    const out = JSON.parse(json)
    expect(out.schema).toBe('xerlock.workingcopy/1')
    expect(out.journal[0].detail).toContain('Renamed in the browser')
    expect(out.summary.lines_replaced).toBe(1)
    expect(out.summary.lines_added).toBe(1)
    expect(out.journal[1].detail).toContain('inserted ZZ-BROWSER')
    const after = py.FS.readFile('/tmp/out.xer') as Uint8Array
    expect(after.byteLength).toBeGreaterThan(0)
    // Only one line was rewritten: the file keeps the source's line count.
    const count = (b: Uint8Array) => new TextDecoder().decode(b).split('\n').length
    expect(count(after)).toBe(count(readFileSync(`${repo}examples/sample-schedule.xer`)) + 1)
    // The file it wrote parses back through the reader in the same runtime.
    py.FS.writeFile('/tmp/check.xer', after)
    const check = py.runPython(
      "import json\nfrom backend.schedule import parse_schedule\n"
      + "d = parse_schedule('/tmp/check.xer')\n"
      + "json.dumps([a['task_name'] for a in d['activities'] if a['task_id'] == 1][0])",
    ) as string
    expect(JSON.parse(check)).toBe('Renamed in the browser')
  }, 120_000)

  it('reschedules a stale file in the browser runtime and reads the copy back as its own', async () => {
    const py = await loadPyodide()
    py.FS.mkdirTree('/xerlock/backend')
    for (const name of STANDALONE_PYTHON_FILES) {
      py.FS.writeFile(`/xerlock/backend/${name}`, readFileSync(`${repo}backend/${name}`, 'utf8'))
    }
    py.FS.mkdirTree('/xerlock/opencpm')
    for (const [name, text] of Object.entries(await opencpmFiles())) py.FS.writeFile(`/xerlock/opencpm/${name}`, text)
    py.runPython("import sys; sys.path.insert(0, '/xerlock')")
    // The sample with one activity's stored dates pushed three days later: a file exported without F9.
    let fields: string[] = [], table = ''
    const stale = readFileSync(`${repo}examples/sample-schedule.xer`, 'utf8').split('\n').map(l => {
      const p = l.split('\t')
      if (p[0] === '%T') table = p[1]
      if (p[0] === '%F') fields = p.slice(1)
      if (p[0] === '%R' && table === 'TASK' && p[1 + fields.indexOf('task_code')] === 'ST-020') {
        for (const f of ['early_start_date', 'early_end_date']) {
          const i = 1 + fields.indexOf(f)
          const d = new Date(p[i].replace(' ', 'T') + 'Z'); d.setUTCDate(d.getUTCDate() + 3)
          p[i] = d.toISOString().slice(0, 16).replace('T', ' ')
        }
      }
      return p.join('\t')
    }).join('\n')
    py.FS.writeFile('/tmp/stale.xer', new TextEncoder().encode(stale))
    const json = py.runPython(
      "import json\nfrom backend.xerwrite import build\n"
      + "payload, derived = build(open('/tmp/stale.xer','rb').read(), [{'op': 'reschedule'}], source_name='stale.xer', version='test')\n"
      + "json.dumps({'r': payload['manifest']['rescheduled'], 'cells': payload['summary']['cells_changed']})",
    ) as string
    const out = JSON.parse(json)
    expect(out.r.round_trip.differing).toBe(0)
    expect(out.r.stored_dates_that_differed).toBeGreaterThan(0)
    expect(out.r.statement).toContain('recalculated by XERlock, not by Primavera P6')
    expect(out.cells).toBeGreaterThan(0)
  }, 180_000)
  it('runs the per-activity statistics and float paths with the files the build ships', async () => {
    const py = await loadPyodide()
    py.FS.mkdirTree('/xerlock/backend')
    for (const name of STANDALONE_PYTHON_FILES) {
      py.FS.writeFile(`/xerlock/backend/${name}`, readFileSync(`${repo}backend/${name}`, 'utf8'))
    }
    py.FS.mkdirTree('/xerlock/opencpm')
    for (const [name, text] of Object.entries(await opencpmFiles())) py.FS.writeFile(`/xerlock/opencpm/${name}`, text)
    py.runPython("import sys; sys.path.insert(0, '/xerlock')")
    py.FS.writeFile('/tmp/upload.bin', readFileSync(`${repo}examples/sample-schedule.xer`))
    const json = py.runPython(
      "import json\nfrom backend.schedule import parse_schedule\nfrom backend.scenario import analyse\n"
      + "d = parse_schedule('/tmp/upload.bin')\n"
      + "s = analyse('activitystats', d, {'iterations': 30})\n"
      + "r = analyse('recalculate', d, {})\n"
      + "q = analyse('redundantlogic', d, {})\n"
      + "h = analyse('halfstep', d, {'earlier': d})\n"
      + "hs = analyse('halfstepseq', d, {'updates': [d]})\n"
      + "json.dumps({'half': h['total_days'], 'seq': hs['totals']['total_days'], 'redundant': q['links_checked'], 'rows': len(s['activities']), 'drag': s['drag_basis'], 'paths': r['float_paths']['paths'][0]['number']})",
    ) as string
    const out = JSON.parse(json)
    expect(out.rows).toBeGreaterThan(0)
    expect(out.redundant).toBeGreaterThan(0)
    expect(out.half).toBe(0)
    expect(out.seq).toBe(0)
    expect(out.drag).toContain('not a saving that can be realised')
    expect(out.paths).toBe(1)
  }, 120_000)
})
