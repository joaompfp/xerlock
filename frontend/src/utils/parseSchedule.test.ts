import { describe, it, expect } from 'vitest'
import { needsServer } from './parseSchedule'

// The hosted build parses everything in the browser except a Microsoft Project .mpp (it
// needs Java), which alone goes to the server. The route is decided by content, not by
// the file name, exactly as the backend sniffs it.
const OLE2 = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]

describe('needsServer', () => {
  it('sends an OLE2 container (.mpp) to the server', async () => {
    expect(await needsServer(new File([new Uint8Array([...OLE2, 0, 0, 0])], 'plan.mpp'))).toBe(true)
  })
  it('does not rename-trick: an .mpp name over XER text stays in the browser', async () => {
    expect(await needsServer(new File(['ERMHDR\t20.12\n'], 'plan.mpp'))).toBe(false)
  })
  it('keeps .xer and XML in the browser', async () => {
    expect(await needsServer(new File(['ERMHDR\t20.12\n'], 'a.xer'))).toBe(false)
    expect(await needsServer(new File(['<?xml version="1.0"?><Project/>'], 'a.xml'))).toBe(false)
  })
  it('handles a file shorter than the signature', async () => {
    expect(await needsServer(new File([''], 'empty.xer'))).toBe(false)
  })
})
