import { describe, it, expect, vi } from 'vitest'
import { pythonErrorMessage } from './pythonError'

// The worker turns a Python traceback into the sentence the page shows. A refusal whose
// class is not matched falls back to "could not parse this file", which blames the reader
// for a file the writer deliberately refused.

const FALLBACK = 'Could not parse this file as a P6 .xer export or a Microsoft Project file'

function traceback(last: string): string {
  return [
    'Traceback (most recent call last):',
    '  File "<exec>", line 4, in <module>',
    '  File "/xerlock/backend/xerwrite.py", line 433, in build',
    '    memo_id = doc.next_id("TASKMEMO", "memo_id")',
    last,
  ].join('\n')
}

describe('pythonErrorMessage', () => {
  it('returns a working-copy refusal instead of the parse fallback', () => {
    const err = new Error(traceback(
      'backend.xerwrite.EditRefused: This export has no TASKMEMO table, so there is nowhere to record that change.'))
    expect(pythonErrorMessage(err, FALLBACK)).toBe(
      'This export has no TASKMEMO table, so there is nowhere to record that change.')
  })

  it('keeps the bare class names working', () => {
    expect(pythonErrorMessage(new Error('ValueError: Not a P6 .xer file'), FALLBACK)).toBe('Not a P6 .xer file')
    expect(pythonErrorMessage(new Error('backend.scenario.NotSupported: no resources in this file'), FALLBACK))
      .toBe('no resources in this file')
    expect(pythonErrorMessage(new Error('backend.mspdi.UnsupportedFile: this .mpp needs Java'), FALLBACK))
      .toBe('this .mpp needs Java')
  })

  it('falls back when the traceback ends in a crash, and logs it', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const err = new Error(traceback('KeyError: \'TK_ID\''))
    expect(pythonErrorMessage(err, FALLBACK)).toBe(FALLBACK)
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('does not take a quoted class name from an earlier line for the exception', () => {
    // The message itself names ValueError; the crash behind it is a TypeError.
    const err = new Error([
      'Traceback (most recent call last):',
      'TypeError: unsupported format string passed to NoneType',
      'During handling of the above exception, another exception occurred:',
      'RuntimeError: ValueError: this is text inside another message',
    ].join('\n'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(pythonErrorMessage(err, FALLBACK)).toBe(FALLBACK)
    spy.mockRestore()
  })
})
