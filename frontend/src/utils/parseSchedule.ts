// Where a schedule file is parsed. One function for every caller (main upload, Compare's
// baseline), so the choice lives in one place and both behave identically.
//
// The same Python parsing core (backend/*.py) runs in this browser under Pyodide, in a
// Web Worker: the file never leaves the machine. Two builds differ only in the one
// format the browser cannot read:
//   'hybrid': the hosted build (npm run build, served by the FastAPI backend). Every
//             .xer and XML file is parsed in the browser. A Microsoft Project .mpp needs
//             Java (MPXJ), so that one format alone is POSTed to /api/upload, converted
//             in memory on the server and discarded. The user is told so before it
//             leaves (App.vue) and while it is sent (the stage text below).
//   'local':  the standalone build (npm run build:standalone), no backend at all. An
//             .mpp is refused with a note to save it as XML.
// Chosen at build time (VITE_PARSER=local), so each build carries only its own code.

import type { Schedule } from '../types/schedule'

export type ParserMode = 'hybrid' | 'local'
export const PARSER_MODE: ParserMode = import.meta.env.VITE_PARSER === 'local' ? 'local' : 'hybrid'

const OLE2_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]

/** True for a Microsoft Project .mpp, told by content (an OLE2 container), as the backend does. */
export async function needsServer(file: File): Promise<boolean> {
  if (PARSER_MODE !== 'hybrid') return false
  const head = new Uint8Array(await file.slice(0, OLE2_SIGNATURE.length).arrayBuffer())
  return OLE2_SIGNATURE.every((b, i) => head[i] === b)
}

/** Progress text for the loading state, when the parser can report it. */
export type OnStage = (message: string) => void

/** `project`: which project of a multi-project .xer to read (by default the largest). */
export async function parseSchedule(file: File, onStage?: OnStage, project?: number): Promise<Schedule> {
  if (!(await needsServer(file))) {
    const { parseLocally } = await import('./localParser')
    return parseLocally(file, onStage, project)
  }
  return parseOnServer(file, onStage, project)
}

/** Begin loading the in-browser parser before a file is chosen. */
export function prepareParser(): void {
  void import('./localParser').then(m => m.warmUp())
}

// Only a .mpp comes here. XMLHttpRequest rather than fetch: it reports upload progress, so
// a large file on a slow link shows how far it has got before the server starts reading it.
function parseOnServer(file: File, onStage?: OnStage, project?: number): Promise<Schedule> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('file', file)
    if (project != null) form.append('project', String(project))
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/upload')
    xhr.responseType = 'json'
    xhr.upload.onprogress = e => {
      if (onStage && e.lengthComputable) onStage(`Sending the .mpp to the server to convert it (not stored)… ${Math.round((100 * e.loaded) / e.total)}%`)
    }
    xhr.upload.onload = () => onStage?.('Converting the .mpp on the server, in memory (not stored)…')
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response) return resolve(xhr.response as Schedule)
      const detail = (xhr.response as { detail?: string } | null)?.detail
      reject(new Error(typeof detail === 'string' ? detail : 'Could not parse this file.'))
    }
    xhr.onerror = () => reject(new Error('The server could not be reached.'))
    xhr.send(form)
  })
}
