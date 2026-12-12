// The developer-only door to two test programmes on the machine the server runs on (see
// backend/devprogrammes.py). Everywhere it is not configured, which is the public site and any
// build with no backend, it reports "not available" and the page shows nothing different.

export interface DevProgrammes {
  current: { name: string }
  baseline: { name: string }
}

/** What the server offers, or null when it offers nothing (not configured, no backend, any failure). */
export async function fetchDevProgrammes(fetcher: typeof fetch = fetch): Promise<DevProgrammes | null> {
  try {
    const r = await fetcher('/api/dev/programmes', { cache: 'no-store' })
    if (!r.ok) return null
    const body = await r.json()
    return body && body.available === true && body.files?.current?.name && body.files?.baseline?.name ? body.files : null
  } catch {
    return null
  }
}

/** One of the two files, as a File named as it is on disk, so it goes through the same path as a file the user picked. */
export async function fetchDevFile(role: keyof DevProgrammes, name: string, fetcher: typeof fetch = fetch): Promise<File> {
  const r = await fetcher(`/api/dev/programmes/${role}`, { cache: 'no-store' })
  if (!r.ok) throw new Error(`The ${role} programme could not be read (${r.status}).`)
  return new File([await r.blob()], name)
}
