import { describe, it, expect } from 'vitest'
import { fetchDevFile, fetchDevProgrammes } from './devProgrammes'

const reply = (body: unknown, ok = true, status = 200) => (async () => ({ ok, status, json: async () => body, blob: async () => new Blob(['xer bytes']) })) as unknown as typeof fetch

describe('fetchDevProgrammes', () => {
  it('returns the two files when the server offers them', async () => {
    const files = { current: { name: 'Now.xer' }, baseline: { name: 'Before.xer' } }
    expect(await fetchDevProgrammes(reply({ available: true, files }))).toEqual(files)
  })
  it('is null when the server says it is not available', async () => {
    expect(await fetchDevProgrammes(reply({ available: false }))).toBeNull()
  })
  it('is null on any failure, so a build with no backend shows nothing', async () => {
    expect(await fetchDevProgrammes((async () => { throw new TypeError('network') }) as unknown as typeof fetch)).toBeNull()
    expect(await fetchDevProgrammes(reply({}, false, 404))).toBeNull()
    expect(await fetchDevProgrammes(reply('<html>'))).toBeNull()                         // a static host answering with the index page
    expect(await fetchDevProgrammes(reply({ available: true, files: { current: { name: 'a.xer' } } }))).toBeNull()   // half an answer
  })
})

describe('fetchDevFile', () => {
  it('gives a File with the name it has on disk', async () => {
    const f = await fetchDevFile('current', 'Now v3.xer', reply({}))
    expect(f.name).toBe('Now v3.xer')
    expect(await f.text()).toBe('xer bytes')
  })
  it('fails with a message that names the file asked for', async () => {
    await expect(fetchDevFile('baseline', 'x.xer', reply({}, false, 404))).rejects.toThrow('baseline programme could not be read (404)')
  })
})
