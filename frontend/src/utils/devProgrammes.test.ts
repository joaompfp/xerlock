import { describe, it, expect } from 'vitest'
import { DEV_KEY_STORAGE, fetchDevFile, fetchDevProgrammes, loadDevProgrammes, storedDevKey, takeDevKeyFromHash } from './devProgrammes'

const reply = (body: unknown, ok = true, status = 200) => (async () => ({ ok, status, json: async () => body, blob: async () => new Blob(['xer bytes']) })) as unknown as typeof fetch

describe('fetchDevProgrammes', () => {
  it('returns the two files when the server offers them', async () => {
    const files = { current: { name: 'Now.xer' }, baseline: { name: 'Before.xer' } }
    expect(await fetchDevProgrammes('k', reply({ available: true, files }))).toEqual(files)
  })
  it('is null when the server says it is not available', async () => {
    expect(await fetchDevProgrammes('k', reply({ available: false }))).toBeNull()
  })
  it('is null on any failure, so a build with no backend shows nothing', async () => {
    expect(await fetchDevProgrammes('k', (async () => { throw new TypeError('network') }) as unknown as typeof fetch)).toBeNull()
    expect(await fetchDevProgrammes('k', reply({}, false, 404))).toBeNull()
    expect(await fetchDevProgrammes('k', reply('<html>'))).toBeNull()                         // a static host answering with the index page
    expect(await fetchDevProgrammes('k', reply({ available: true, files: { current: { name: 'a.xer' } } }))).toBeNull()   // half an answer
  })
})

describe('fetchDevFile', () => {
  it('gives a File with the name it has on disk', async () => {
    const f = await fetchDevFile('current', 'Now v3.xer', 'k', reply({}))
    expect(f.name).toBe('Now v3.xer')
    expect(await f.text()).toBe('xer bytes')
  })
  it('fails with a message that names the file asked for', async () => {
    await expect(fetchDevFile('baseline', 'x.xer', 'k', reply({}, false, 404))).rejects.toThrow('baseline programme could not be read (404)')
  })
})

describe('loadDevProgrammes', () => {
  const info = { current: { name: 'Now.xer' }, baseline: { name: 'Before.xer' } }
  it('loads the current programme, then the baseline, and says both are in', async () => {
    const calls: string[] = []
    const ok = await loadDevProgrammes(info, 'k', { loadCurrent: async f => { calls.push('current ' + f.name); return true }, loadBaseline: async f => { calls.push('baseline ' + f.name) } }, reply({}))
    expect(ok).toBe(true)
    expect(calls).toEqual(['current Now.xer', 'baseline Before.xer'])
  })
  it('does not load the baseline when the current programme did not load (what was open before must not be compared)', async () => {
    const calls: string[] = []
    const ok = await loadDevProgrammes(info, 'k', { loadCurrent: async () => false, loadBaseline: async f => { calls.push(f.name) } }, reply({}))
    expect(ok).toBe(false)
    expect(calls).toEqual([])
  })
  it('fails, loading nothing, when a file cannot be fetched', async () => {
    let touched = false
    await expect(loadDevProgrammes(info, 'k', { loadCurrent: async () => { touched = true; return true }, loadBaseline: async () => { touched = true } }, reply({}, false, 404))).rejects.toThrow('could not be read')
    expect(touched).toBe(false)
  })
})

describe('the key', () => {
  const store = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } }

  it('is kept from a #dev=<key> fragment, which is then spent', () => {
    const st = store()
    expect(takeDevKeyFromHash('#dev=abc123', st)).toBe(true)
    expect(storedDevKey(st)).toBe('abc123')
  })
  it('is forgotten by an empty one', () => {
    const st = store(); st.setItem(DEV_KEY_STORAGE, 'old')
    expect(takeDevKeyFromHash('#dev=', st)).toBe(true)
    expect(storedDevKey(st)).toBeNull()
  })
  it('leaves any other fragment alone', () => {
    const st = store()
    for (const h of ['', '#', '#top', '#development=x', '#x=dev=1']) expect(takeDevKeyFromHash(h, st)).toBe(false)
    expect(st.m.size).toBe(0)
  })
  it('survives blocked storage and a malformed escape, keeping nothing', () => {
    const blocked = { setItem: () => { throw new Error('denied') }, removeItem: () => { throw new Error('denied') }, getItem: () => { throw new Error('denied') } }
    expect(takeDevKeyFromHash('#dev=abc', blocked)).toBe(true)
    expect(storedDevKey(blocked)).toBeNull()
    const st = store(); expect(takeDevKeyFromHash('#dev=%E0%A4%A', st)).toBe(true); expect(st.m.size).toBe(0)
  })
  it('is sent with every request, and without one no request is made', async () => {
    const seen: Record<string, string>[] = []
    const spy = (async (_u: string, init: RequestInit) => { seen.push(init.headers as Record<string, string>); return { ok: true, status: 200, json: async () => ({ available: false }) } }) as unknown as typeof fetch
    await fetchDevProgrammes('secret', spy)
    expect(seen).toEqual([{ 'X-Dev-Key': 'secret' }])
    await fetchDevProgrammes(null, spy)
    expect(seen).toHaveLength(1)
  })
})
