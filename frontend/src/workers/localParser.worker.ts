/// <reference lib="webworker" />
// Runs XERlock's Python core in the browser under Pyodide: the parser (backend/schedule.py
// and the readers it dispatches to) and the scenario tools (backend/scenario.py, qsra.py,
// whatif.py), which reschedule a parsed schedule in memory.
// Lives in a worker so a large file never freezes the page. Every asset (the Python
// runtime and the parser source) is served from this app's own origin under py/,
// prepared by scripts/prepare-standalone.mjs: no CDN, nothing for a
// corporate proxy to block, and no request leaves the site once it is loaded.

import type { PyodideInterface } from 'pyodide'
import { pythonErrorMessage } from '../utils/pythonError'

/** Without bytes, the request only boots the runtime (warm-up). */
export interface ParseRequest { id: number; action?: 'parse'; bytes?: ArrayBuffer; project?: number }
/** A scenario run against a schedule already in the page: nothing leaves this worker. */
export interface ScenarioRequest {
  id: number
  action: 'scenario'
  kind: 'qsra' | 'whatif' | 'recalculate' | 'activitystats' | 'redundantlogic' | 'halfstep' | 'halfstepseq'
  schedule: unknown
  options: Record<string, unknown>
}
/** A working copy: the file's own bytes (already in this worker's hands from the parse)
 *  and the listed edits. The derived .xer comes back as bytes, never through the server. */
export interface WorkingCopyRequest {
  id: number
  action: 'workingcopy'
  bytes: ArrayBuffer
  edits: unknown[]
  filename: string
  version: string
}
/** The native document (backend/nativedoc.py): a file opened as openCPM's document, a stored document viewed,
 *  edited by logged operations, or written as a .xer. The document text goes in and comes back; nothing leaves. */
export interface DocumentRequest {
  id: number
  action: 'document'
  op: 'open' | 'view' | 'apply' | 'xer' | 'diff' | 'csv_open' | 'mspdi_open' | 'csv' | 'mspdi' | 'library'
  bytes?: ArrayBuffer
  document?: string
  operations?: unknown[]
  project?: number
  /** diff: the state to compare against. */
  base?: string
  /** csv_open: the two tables, the data date and the working day a CSV does not carry. */
  activities?: string
  relationships?: string
  data_date?: string
  hours_per_day?: number
  name?: string
  /** mspdi_open: the XML text, and the data date to use when the file has no status date. */
  xml?: string
  /** library: the calendars of the document published under this id and version. */
  library_id?: string
  version?: number
}
export type WorkerRequest = ParseRequest | ScenarioRequest | WorkingCopyRequest | DocumentRequest
export type ParseResponse =
  | { id: number; stage: string }
  | { id: number; ok: true; json: string; bytes?: Uint8Array }
  | { id: number; ok: false; error: string }

interface Manifest { python: string[]; library: string[] }

const ASSETS = new URL(import.meta.env.BASE_URL + 'py/', self.location.origin).href
const post = (msg: ParseResponse, transfer: Transferable[] = []) => self.postMessage(msg, transfer)

let ready: Promise<PyodideInterface> | null = null

async function boot(stage: (s: string) => void): Promise<PyodideInterface> {
  stage('Loading the parser (first time only)…')
  const manifest = (await (await fetch(ASSETS + 'manifest.json')).json()) as Manifest
  const { loadPyodide } = (await import(/* @vite-ignore */ ASSETS + 'pyodide.mjs')) as typeof import('pyodide')
  const py = await loadPyodide({ indexURL: ASSETS })
  py.FS.mkdirTree('/xerlock/backend')
  for (const name of manifest.python) {
    py.FS.writeFile(`/xerlock/backend/${name}`, await (await fetch(ASSETS + 'backend/' + name)).text())
  }
  // The CPM engine is the openCPM library, a package beside backend/.
  py.FS.mkdirTree('/xerlock/opencpm')
  for (const name of manifest.library) {
    py.FS.writeFile(`/xerlock/opencpm/${name}`, await (await fetch(ASSETS + 'opencpm/' + name)).text())
  }
  py.runPython("import sys; sys.path.insert(0, '/xerlock')")
  return py
}

// The parser's own messages for files it rejects are written for users and shown verbatim,
// as the server does (utils/pythonError.ts owns the mapping); anything else is a crash,
// reported generically. A .mpp always lands here: this build has no Java, so
// backend/schedule.py says to save it as XML.
const PARSE_FALLBACK = 'Could not parse this file as a P6 .xer export or a Microsoft Project file'

function userMessage(err: unknown): string {
  return pythonErrorMessage(err, PARSE_FALLBACK)
}

async function parse(py: PyodideInterface, bytes: ArrayBuffer, project: number | undefined, stage: (s: string) => void): Promise<string> {
  stage('Parsing on this computer — nothing is uploaded…')
  py.FS.writeFile('/tmp/upload.bin', new Uint8Array(bytes))
  try {
    return py.runPython(
      "import json\nfrom backend.schedule import parse_schedule\n"
        + `json.dumps(parse_schedule('/tmp/upload.bin'${Number.isInteger(project) ? `, ${project}` : ''}))`,
    ) as string
  } finally {
    py.FS.unlink('/tmp/upload.bin')
  }
}

async function scenario(py: PyodideInterface, req: ScenarioRequest, stage: (s: string) => void): Promise<string> {
  stage(req.kind === 'qsra' || req.kind === 'activitystats' ? 'Sampling durations and rescheduling on this computer…' : req.kind === 'recalculate' ? 'Recalculating on this computer…' : 'Rescheduling on this computer…')
  py.FS.writeFile('/tmp/scenario.json', new TextEncoder().encode(JSON.stringify({ kind: req.kind, schedule: req.schedule, options: req.options })))
  try {
    return py.runPython(
      "import json\nfrom backend.scenario import analyse\n"
        + "req = json.load(open('/tmp/scenario.json'))\n"
        + "json.dumps(analyse(req['kind'], req['schedule'], req.get('options') or {}))",
    ) as string
  } finally {
    py.FS.unlink('/tmp/scenario.json')
  }
}

function workingCopy(py: PyodideInterface, req: WorkingCopyRequest, stage: (s: string) => void): { json: string; bytes: Uint8Array } {
  stage('Writing the working copy on this computer…')
  py.FS.writeFile('/tmp/wc-source.xer', new Uint8Array(req.bytes))
  py.FS.writeFile('/tmp/wc-request.json', new TextEncoder().encode(
    JSON.stringify({ edits: req.edits, filename: req.filename, version: req.version })))
  try {
    const json = py.runPython(
      "import json\nfrom backend.xerwrite import build\n"
        + "req = json.load(open('/tmp/wc-request.json'))\n"
        + "payload, derived = build(open('/tmp/wc-source.xer','rb').read(), req['edits'], "
        + "source_name=req['filename'], version=req['version'])\n"
        + "payload.pop('xer_base64', None)\n"
        + "open('/tmp/wc-result.xer','wb').write(derived)\n"
        + "json.dumps(payload)",
    ) as string
    return { json, bytes: py.FS.readFile('/tmp/wc-result.xer') as Uint8Array }
  } finally {
    for (const path of ['/tmp/wc-source.xer', '/tmp/wc-request.json', '/tmp/wc-result.xer']) {
      try { py.FS.unlink(path) } catch { /* already gone */ }
    }
  }
}

function nativeDocument(py: PyodideInterface, req: DocumentRequest, stage: (s: string) => void): string {
  stage(req.op === 'xer' || req.op === 'csv' || req.op === 'mspdi' ? 'Writing the file on this computer…' : 'Working on the document on this computer…')
  if (req.bytes) py.FS.writeFile('/tmp/doc-source.bin', new Uint8Array(req.bytes))
  py.FS.writeFile('/tmp/doc-request.json', new TextEncoder().encode(
    JSON.stringify((({ id: _id, action: _action, bytes: _bytes, ...rest }) => ({ ...rest, project: Number.isInteger(req.project) ? req.project : null }))(req))))
  try {
    return py.runPython(
      "import json, os\nfrom backend import nativedoc\n"
        + "req = json.load(open('/tmp/doc-request.json'))\n"
        + "raw = open('/tmp/doc-source.bin', 'rb').read() if os.path.exists('/tmp/doc-source.bin') else None\n"
        + "json.dumps(nativedoc.run(req, raw))",
    ) as string
  } finally {
    for (const path of ['/tmp/doc-source.bin', '/tmp/doc-request.json']) {
      try { py.FS.unlink(path) } catch { /* already gone */ }
    }
  }
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const req = e.data
  const stage = (s: string) => post({ id: req.id, stage: s })
  try {
    ready ??= boot(stage)
    const py = await ready.catch(err => { ready = null; throw err })
    if (req.action === 'scenario') {
      post({ id: req.id, ok: true, json: await scenario(py, req, stage) })
      return
    }
    if (req.action === 'document') {
      post({ id: req.id, ok: true, json: nativeDocument(py, req, stage) })
      return
    }
    if (req.action === 'workingcopy') {
      const out = workingCopy(py, req, stage)
      post({ id: req.id, ok: true, json: out.json, bytes: out.bytes }, [out.bytes.buffer])
      return
    }
    if (!req.bytes) { post({ id: req.id, ok: true, json: 'null' }); return }
    post({ id: req.id, ok: true, json: await parse(py, req.bytes, req.project, stage) })
  } catch (err) {
    post({ id: req.id, ok: false, error: userMessage(err) })
  }
}
