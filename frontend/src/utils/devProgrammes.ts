// The developer-only door to two test programmes on the machine the server runs on (see
// backend/devprogrammes.py). It needs a key: opening the site once as <site>/#dev=<key> keeps the key
// in this browser, and from then on the page asks the server whether it offers the programmes. A browser
// with no key does not even ask, and a server that is not configured, or does not accept the key, says
// "not available", so nobody else sees anything different. `#dev=` with nothing after it forgets the key.

export interface DevProgrammes {
  current: { name: string }
  baseline: { name: string }
}

export const DEV_KEY_STORAGE = 'xerlock:dev-key'
const HASH = /^#dev=(.*)$/

/** The key kept in this browser, or null. Storage may be blocked (a private window): then there is none. */
export function storedDevKey(storage: Pick<Storage, 'getItem'>): string | null {
  try { return storage.getItem(DEV_KEY_STORAGE) || null } catch { return null }
}

/** Keeps (or, with nothing after `=`, forgets) the key named in a `#dev=<key>` address fragment.
 *  True when the fragment was one, so the caller can take it out of the address bar. */
export function takeDevKeyFromHash(hash: string, storage: Pick<Storage, 'setItem' | 'removeItem'>): boolean {
  const m = HASH.exec(hash)
  if (!m) return false
  try {
    const key = decodeURIComponent(m[1]).trim()
    if (key) storage.setItem(DEV_KEY_STORAGE, key)
    else storage.removeItem(DEV_KEY_STORAGE)
  } catch { /* storage blocked or a malformed escape: nothing is kept */ }
  return true
}

const headers = (key: string) => ({ 'X-Dev-Key': key })

/** What the server offers this key, or null when it offers nothing (no key, not configured, not accepted,
 *  no backend, any failure). With no key no request is made. */
export async function fetchDevProgrammes(key: string | null, fetcher: typeof fetch = fetch): Promise<DevProgrammes | null> {
  if (!key) return null
  try {
    const r = await fetcher('/api/dev/programmes', { cache: 'no-store', headers: headers(key) })
    if (!r.ok) return null
    const body = await r.json()
    return body && body.available === true && body.files?.current?.name && body.files?.baseline?.name ? body.files : null
  } catch {
    return null
  }
}

/** One of the two files, as a File named as it is on disk, so it goes through the same path as a file the user picked. */
export async function fetchDevFile(role: keyof DevProgrammes, name: string, key: string, fetcher: typeof fetch = fetch): Promise<File> {
  const r = await fetcher(`/api/dev/programmes/${role}`, { cache: 'no-store', headers: headers(key) })
  if (!r.ok) throw new Error(`The ${role} programme could not be read (${r.status}).`)
  return new File([await r.blob()], name)
}

export interface DevLoaders {
  /** Loads the file as the open programme; true only if it is now the open programme. */
  loadCurrent: (file: File) => Promise<boolean>
  /** Loads the file into Compare. */
  loadBaseline: (file: File) => Promise<void>
}

/** The current programme, then its baseline, in that order and only if the first took: when the current
 *  one fails to load, whatever was open before must not be compared against the baseline. True when both are in. */
export async function loadDevProgrammes(info: DevProgrammes, key: string, loaders: DevLoaders, fetcher: typeof fetch = fetch): Promise<boolean> {
  const [current, baseline] = await Promise.all([
    fetchDevFile('current', info.current.name, key, fetcher),
    fetchDevFile('baseline', info.baseline.name, key, fetcher),
  ])
  if (!(await loaders.loadCurrent(current))) return false
  await loaders.loadBaseline(baseline)
  return true
}
