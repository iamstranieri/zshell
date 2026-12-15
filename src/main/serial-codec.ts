import type { SerialCharset } from '../shared/types'

export function createSerialDecoder(charset: SerialCharset): TextDecoder {
  const label = charset === 'utf-8' ? 'utf-8' : charset
  return new TextDecoder(label)
}

export function encodeSerialText(charset: SerialCharset, text: string): Buffer {
  switch (charset) {
    case 'ascii':
      return Buffer.from(
        Array.from(text, (char) => {
          const code = char.codePointAt(0) ?? 0
          return code <= 0x7f ? code : 0x3f
        })
      )
    case 'latin1':
      return Buffer.from(
        Array.from(text, (char) => {
          const code = char.codePointAt(0) ?? 0
          return code <= 0xff ? code : 0x3f
        })
      )
    case 'utf-16le':
      return Buffer.from(text, 'utf16le')
    case 'utf-16be': {
      const le = Buffer.from(text, 'utf16le')
      const be = Buffer.allocUnsafe(le.length)
      for (let index = 0; index + 1 < le.length; index += 2) {
        be[index] = le[index + 1]
        be[index + 1] = le[index]
      }
      return be
    }
    default:
      return Buffer.from(text, 'utf8')
  }
}
