import { describe, expect, it } from 'vitest'
import {
  SERIAL_DEFAULTS,
  isSerialPortPath,
  normalizeSerialSettings,
  parseSerialOpenInput,
  sttyFlags
} from './serial'
import { WIDGETS } from './widget-defs'

describe('serial widget schema', () => {
  it('accepts defaults and valid settings, rejects invalid ones', () => {
    const schema = WIDGETS.serial.schema
    expect(WIDGETS.serial.defaults).toEqual(SERIAL_DEFAULTS)
    expect(schema.safeParse({}).success).toBe(true)
    expect(
      schema.safeParse({
        port: '/dev/cu.usbserial-1420',
        baudRate: 115200,
        charset: 'utf-8',
        dataBits: 8,
        stopBits: 1,
        flowControl: 'rtscts',
        parity: 'none'
      }).success
    ).toBe(true)
    expect(schema.safeParse({ baudRate: 12345 }).success).toBe(false)
    expect(schema.safeParse({ dataBits: 9 }).success).toBe(false)
    expect(schema.safeParse({ stopBits: 3 }).success).toBe(false)
    expect(schema.safeParse({ parity: 'mark' }).success).toBe(false)
    expect(schema.safeParse({ flowControl: 'auto' }).success).toBe(false)
    expect(schema.safeParse({ charset: 'ebcdic' }).success).toBe(false)
  })
})

describe('serial port validation', () => {
  it('allows macOS callout and tty devices plus virtual ttys', () => {
    expect(isSerialPortPath('/dev/cu.usbserial-1420')).toBe(true)
    expect(isSerialPortPath('/dev/cu.SLAB_USBtoUART')).toBe(true)
    expect(isSerialPortPath('/dev/tty.usbmodem14101')).toBe(true)
    expect(isSerialPortPath('/dev/ttys001')).toBe(true)
  })

  it('rejects arbitrary paths and traversal', () => {
    expect(isSerialPortPath('/etc/passwd')).toBe(false)
    expect(isSerialPortPath('/dev/../etc/passwd')).toBe(false)
    expect(isSerialPortPath('cu.usbserial')).toBe(false)
    expect(isSerialPortPath('/dev/cu.')).toBe(false)
    expect(isSerialPortPath('')).toBe(false)
  })
})

describe('serial settings normalization', () => {
  it('keeps valid fields and falls back on invalid ones', () => {
    expect(
      normalizeSerialSettings(
        {
          port: ' /dev/cu.usbserial-1420 ',
          baudRate: 57600,
          charset: 'latin1',
          dataBits: 7,
          stopBits: 2,
          flowControl: 'dsrdtr',
          parity: 'even'
        },
        SERIAL_DEFAULTS
      )
    ).toEqual({
      port: '/dev/cu.usbserial-1420',
      baudRate: 57600,
      charset: 'latin1',
      dataBits: 7,
      stopBits: 2,
      flowControl: 'dsrdtr',
      parity: 'even'
    })
    expect(
      normalizeSerialSettings(
        { port: 42, baudRate: 123, charset: 'x', dataBits: 9, stopBits: 4 },
        SERIAL_DEFAULTS
      )
    ).toEqual(SERIAL_DEFAULTS)
  })

  it('parses open requests and requires a valid session and port', () => {
    const result = parseSerialOpenInput({
      id: 'serial-test',
      port: '/dev/cu.usbserial-1420',
      baudRate: 9600
    })
    expect(result).toEqual({
      ok: true,
      input: {
        id: 'serial-test',
        ...SERIAL_DEFAULTS,
        port: '/dev/cu.usbserial-1420'
      }
    })
    expect(parseSerialOpenInput({ id: '', port: '/dev/cu.usbserial-1420' }).ok).toBe(false)
    expect(parseSerialOpenInput({ id: 'x', port: '/tmp/x' }).ok).toBe(false)
    expect(parseSerialOpenInput(null).ok).toBe(false)
  })
})

describe('stty flags', () => {
  it('maps 8N1 with no flow control', () => {
    const flags = sttyFlags({
      baudRate: 9600,
      dataBits: 8,
      stopBits: 1,
      parity: 'none',
      flowControl: 'none'
    })
    expect(flags).toContain('raw')
    expect(flags).toContain('9600')
    expect(flags).toContain('cs8')
    expect(flags).toContain('-cstopb')
    expect(flags).toContain('-parenb')
    expect(flags).toContain('-crtscts')
    expect(flags).toContain('-dsrflow')
    expect(flags).toContain('-dtrflow')
    expect(flags).toContain('-ixon')
    expect(flags).toContain('-ixoff')
    expect(flags).toContain('clocal')
    expect(flags).toContain('cread')
  })

  it('maps 7E2, RTS/CTS, DSR/DTR, XON/XOFF and odd parity', () => {
    const base = { baudRate: 115200, dataBits: 7 as const, stopBits: 2 as const }
    const rts = sttyFlags({ ...base, parity: 'even', flowControl: 'rtscts' })
    expect(rts).toContain('115200')
    expect(rts).toContain('cs7')
    expect(rts).toContain('cstopb')
    expect(rts).toContain('parenb')
    expect(rts).toContain('-parodd')
    expect(rts).toContain('crtscts')
    expect(rts).toContain('-dsrflow')
    expect(rts).toContain('-ixon')

    const dsr = sttyFlags({ ...base, parity: 'odd', flowControl: 'dsrdtr' })
    expect(dsr).toContain('parodd')
    expect(dsr).toContain('-crtscts')
    expect(dsr).toContain('dsrflow')
    expect(dsr).toContain('dtrflow')
    expect(dsr).toContain('-ixon')

    const xon = sttyFlags({ ...base, parity: 'none', flowControl: 'xonxoff' })
    expect(xon).toContain('-crtscts')
    expect(xon).toContain('-dsrflow')
    expect(xon).toContain('ixon')
    expect(xon).toContain('ixoff')
  })
})
