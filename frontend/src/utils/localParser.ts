// Client for the in-browser Python worker (workers/localParser.worker.ts). One worker for
// the page's lifetime: Python loads once, then every later file or scenario runs
// immediately.

import type { Schedule } from '../types/schedule'
import type { OnStage } from './parseSchedule'
import type { DocumentRequest, ParseResponse, ScenarioRequest, WorkerRequest, WorkingCopyRequest } from '../workers/localParser.worker'

interface Pending { resolve: (v: unknown) => void; reject: (e: Error) => void; onStage?: OnStage }

let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, Pending>()

function getWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('../workers/localParser.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<ParseResponse>) => {
    const msg = e.data
    const p = pending.get(msg.id)
    if (!p) return
    if ('stage' in msg) { p.onStage?.(msg.stage); return }
    pending.delete(msg.id)
    if (msg.ok) {
      const json = JSON.parse(msg.json) as unknown
      p.resolve(msg.bytes ? { json, bytes: msg.bytes } : json)
    } else p.reject(new Error(msg.error))
  }
  // A worker that fails to start (e.g. a blocked asset) fails every request in flight,
  // and is recreated on the next attempt.
  worker.onerror = e => {
    for (const p of pending.values()) p.reject(new Error('The in-browser parser failed to start: ' + e.message))
    pending.clear()
    worker = null
  }
  return worker
}

/** Start loading Python in the background, so the first file parses without the wait. */
export function warmUp(): void {
  const id = nextId++
  pending.set(id, { resolve: () => {}, reject: () => {} })
  getWorker().postMessage({ id } satisfies WorkerRequest)
}

export async function parseLocally(file: File, onStage?: OnStage, project?: number): Promise<Schedule> {
  const bytes = await file.arrayBuffer()
  const id = nextId++
  return new Promise<Schedule>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject, onStage })
    const req: WorkerRequest = { id, bytes, project }
    getWorker().postMessage(req, [bytes])
  })
}

/** Run a scenario (QSRA or what-if) on a schedule already in this page. The schedule,
// options and result never leave the worker. */
export async function runScenarioLocally(
  kind: ScenarioRequest['kind'],
  schedule: unknown,
  options: Record<string, unknown>,
  onStage?: OnStage,
): Promise<unknown> {
  const id = nextId++
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onStage })
    getWorker().postMessage({ id, action: 'scenario', kind, schedule, options } satisfies ScenarioRequest)
  })
}

/** Write a working copy from the file that is open. Both directions stay in this worker:
 *  the source's bytes go in, the derived file's bytes come back, and the manifest with
 *  them. Nothing is uploaded. */
export async function runWorkingCopyLocally(
  file: File,
  edits: unknown[],
  version: string,
  onStage?: OnStage,
): Promise<{ payload: unknown; bytes: Uint8Array }> {
  const bytes = await file.arrayBuffer()
  const id = nextId++
  return new Promise((resolve, reject) => {
    pending.set(id, {
      // The worker answers { json, bytes }; the caller asked for { payload, bytes }.
      resolve: v => {
        const r = v as { json: unknown; bytes: Uint8Array }
        resolve({ payload: r.json, bytes: r.bytes })
      },
      reject,
      onStage,
    })
    getWorker().postMessage({
      id, action: 'workingcopy', bytes, edits, filename: file.name, version,
    } satisfies WorkingCopyRequest, [bytes])
  })
}

/** One request of the Document view. The file's bytes (to open) or the stored document text go in and the
 *  document text and its summary come back, all in this worker. */
export async function runDocumentLocally<T>(
  request: Omit<DocumentRequest, 'id' | 'action' | 'bytes'>,
  file?: File,
  onStage?: OnStage,
): Promise<T> {
  const bytes = file ? await file.arrayBuffer() : undefined
  const id = nextId++
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject, onStage })
    getWorker().postMessage({ id, action: 'document', ...request, bytes } satisfies DocumentRequest, bytes ? [bytes] : [])
  })
}
