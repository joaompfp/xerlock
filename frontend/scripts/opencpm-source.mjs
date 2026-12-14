// Where the in-browser build gets the openCPM engine. The pin lives in one place, the
// `opencpm @ <release tarball>` line of requirements.txt, which the server installs with pip;
// the browser build reads the same tag from GitHub, so the two runtimes cannot run different
// engines. Files are cached under .cache/ per tag. OPENCPM_DIR points at a local checkout's
// opencpm/ folder instead, for working on the engine and XERlock together.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { STANDALONE_LIBRARY_FILES } from './standalone-files.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const frontend = join(here, '..')
const requirements = join(frontend, '..', 'requirements.txt')

export function pinnedTag() {
  const line = readFileSync(requirements, 'utf8').split('\n').find((l) => /^opencpm\s*@/.test(l))
  const m = line && /\/refs\/tags\/(v[\w.]+)\.tar\.gz/.exec(line)
  if (!m) throw new Error('requirements.txt has no `opencpm @ .../refs/tags/vX.Y.Z.tar.gz` line')
  return m[1]
}

/** The library's modules as { 'p6.py': text, ... } for the pinned tag. */
export async function opencpmFiles() {
  const local = process.env.OPENCPM_DIR
  if (local) return Object.fromEntries(STANDALONE_LIBRARY_FILES.map((f) => [f, readFileSync(join(local, f), 'utf8')]))
  const tag = pinnedTag()
  const dir = join(frontend, '.cache', `opencpm-${tag}`)
  mkdirSync(dir, { recursive: true })
  const files = {}
  for (const f of STANDALONE_LIBRARY_FILES) {
    const cached = join(dir, f)
    if (!existsSync(cached)) {
      const res = await fetch(`https://raw.githubusercontent.com/joaompfp/opencpm/${tag}/opencpm/${f}`)
      if (!res.ok) throw new Error(`openCPM ${tag}: ${f} answered ${res.status}`)
      writeFileSync(cached, await res.text())
    }
    files[f] = readFileSync(cached, 'utf8')
  }
  return files
}
