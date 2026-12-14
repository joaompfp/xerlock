// What to show the user when the in-browser Python worker throws.
//
// The parser's own refusals are written for the person reading them: an unreadable file,
// a scenario that needs an engine the file does not support, a working-copy edit the file
// cannot carry. The server returns those messages as they are, and the hosted build must
// say the same thing. Anything else is a crash and stays generic.

/** Exception classes whose message is written for the user, not for a developer. */
const USER_FACING = /(?:^|\.)(?:ValueError|UnsupportedFile|NotSupported|EditRefused|OpError): (.+)$/

/**
 * The last line of a Python traceback, read backwards: earlier lines can quote a class
 * name inside a message. The final line carries the class's qualified name
 * (`backend.xerwrite.EditRefused: …`), which is why the module prefix belongs in the
 * pattern — matching the bare names only hid every subclass's message behind the
 * generic parse error.
 */
export function pythonErrorMessage(err: unknown, fallback: string): string {
  const text = String((err as Error)?.message ?? err)
  const lines = text.trim().split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i].match(USER_FACING)
    if (m) return m[1].trim()
  }
  console.error('XERlock local parser:', text)
  return fallback
}
