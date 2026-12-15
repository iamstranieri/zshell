import { describe, expect, it } from 'vitest'
import { createSerialDecoder, encodeSerialText } from './serial-codec'

function decodeAll(charset: Parameters<typeof encodeSerialText>[0], text: string): string {
  const decoder = createSerialDecoder(charset)
  const bytes = encodeSerialText(charset, text)
  return decoder.decode(bytes)
}

describe('serial codec', () => {
  it('round-trips utf-8 and streams split multibyte characters', () => {
    const decoder = createSerialDecoder('utf-8')
    const bytes = Buffer.from('hi €', 'utf8')
    const first = decoder.decode(bytes.subarray(0, 4), { stream: true })
    const second = decoder.decode(bytes.subarray(4))
    expect(first + second).toBe('hi €')
  })

  it('encodes single-byte charsets within their character range', () => {
    expect([...encodeSerialText('ascii', 'A~é')]).toEqual([0x41, 0x7e, 0x3f])
    expect([...encodeSerialText('latin1', 'Aéÿ€')]).toEqual([0x41, 0xe9, 0xff, 0x3f])
    expect(decodeAll('latin1', 'Aéÿ')).toBe('Aéÿ')
  })

  it('encodes big-endian and little-endian utf-16', () => {
    const le = encodeSerialText('utf-16le', 'AB')
    const be = encodeSerialText('utf-16be', 'AB')
    expect([...le]).toEqual([0x41, 0x00, 0x42, 0x00])
    expect([...be]).toEqual([0x00, 0x41, 0x00, 0x42])
    expect(decodeAll('utf-16le', 'Serial €')).toBe('Serial €')
    expect(decodeAll('utf-16be', 'Serial €')).toBe('Serial €')
  })
})
