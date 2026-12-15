/** XML bytes as text, in the encoding the file says it has: a byte order mark first, else the declaration
 *  (`<?xml version="1.0" encoding="UTF-16"?>`), else UTF-8. `File.text()` always assumes UTF-8, which turns a UTF-16 file
 *  into noise and silently misreads the accents of a windows-1252 one. An encoding the browser does not know is refused
 *  by name rather than guessed. */
export function decodeXml(bytes: ArrayBuffer): string {
  const b = new Uint8Array(bytes)
  let label = 'utf-8'
  let skip = 0
  if (b[0] === 0xff && b[1] === 0xfe) { label = 'utf-16le'; skip = 2 }
  else if (b[0] === 0xfe && b[1] === 0xff) { label = 'utf-16be'; skip = 2 }
  else if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) { skip = 3 }
  else {
    // The declaration is ASCII in every encoding this can meet except UTF-16 without a mark, which is not valid XML to guess at.
    const head = new TextDecoder('latin1').decode(b.subarray(0, 200))
    const m = /^<\?xml[^>]*\sencoding\s*=\s*["']([A-Za-z0-9._-]+)["']/.exec(head)
    if (m) label = m[1].toLowerCase()
  }
  try {
    return new TextDecoder(label).decode(b.subarray(skip))
  } catch {
    throw new Error(`This file declares the encoding "${label}", which this browser cannot read. Save it as UTF-8 and open it again.`)
  }
}
