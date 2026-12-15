import { describe, expect, it } from 'vitest'
import { decodeXml } from './xmlText'

const buf = (bytes: number[]) => new Uint8Array(bytes).buffer
const ascii = (s: string) => [...s].map(c => c.charCodeAt(0))

describe('decoding an XML file by its own encoding', () => {
  it('reads UTF-8, with or without a byte order mark', () => {
    expect(decodeXml(buf([...ascii('<a>'), 0xc3, 0xa9, ...ascii('</a>')]))).toBe('<a>é</a>')
    expect(decodeXml(buf([0xef, 0xbb, 0xbf, ...ascii('<a/>')]))).toBe('<a/>')
  })
  it('reads UTF-16 by its byte order mark, both orders', () => {
    const le = [0xff, 0xfe, ...[...'<a>é</a>'].flatMap(c => [c.charCodeAt(0), 0])]
    const be = [0xfe, 0xff, ...[...'<a>é</a>'].flatMap(c => [0, c.charCodeAt(0)])]
    expect(decodeXml(buf(le))).toBe('<a>é</a>')
    expect(decodeXml(buf(be))).toBe('<a>é</a>')
  })
  it('reads the encoding the declaration names', () => {
    const decl = ascii('<?xml version="1.0" encoding="windows-1252"?><a>')
    expect(decodeXml(buf([...decl, 0xe9, ...ascii('</a>')]))).toContain('<a>é</a>')
  })
  it('refuses an encoding it does not know, by name', () => {
    expect(() => decodeXml(buf(ascii('<?xml version="1.0" encoding="x-nonsense"?><a/>')))).toThrow(/x-nonsense/)
  })
})
