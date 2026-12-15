import type {
  SerialCharset,
  SerialDataBits,
  SerialFlowControl,
  SerialOpenInput,
  SerialParity,
  SerialSettings,
  SerialStopBits
} from './types'

export const SERIAL_BAUD_RATES = [
  300,
  600,
  1200,
  2400,
  4800,
  9600,
  19200,
  38400,
  57600,
  115200,
  230400,
  460800,
  921600
] as const

export const SERIAL_DATA_BITS: readonly SerialDataBits[] = [8, 7, 6, 5]

export const SERIAL_STOP_BITS: readonly SerialStopBits[] = [1, 2]

export const SERIAL_PARITIES: ReadonlyArray<{ value: SerialParity; label: string }> = [
  { value: 'none', label: 'No' },
  { value: 'odd', label: 'Odd' },
  { value: 'even', label: 'Even' }
]

export const SERIAL_FLOW_CONTROLS: ReadonlyArray<{
  value: SerialFlowControl
  label: string
}> = [
  { value: 'none', label: 'None' },
  { value: 'rtscts', label: 'RTS/CTS' },
  { value: 'dsrdtr', label: 'DSR/DTR' },
  { value: 'xonxoff', label: 'XON/XOFF' }
]

export const SERIAL_CHARSETS: ReadonlyArray<{ value: SerialCharset; label: string }> = [
  { value: 'utf-8', label: 'UTF-8' },
  { value: 'ascii', label: 'ASCII' },
  { value: 'latin1', label: 'Latin-1' },
  { value: 'utf-16le', label: 'UTF-16 LE' },
  { value: 'utf-16be', label: 'UTF-16 BE' }
]

export const SERIAL_DEFAULTS: SerialSettings = {
  port: '',
  baudRate: 9600,
  charset: 'utf-8',
  dataBits: 8,
  stopBits: 1,
  flowControl: 'none',
  parity: 'none'
}

export function isSerialBaudRate(value: unknown): value is number {
  return typeof value === 'number' && (SERIAL_BAUD_RATES as readonly number[]).includes(value)
}

export function isSerialCharset(value: unknown): value is SerialCharset {
  return (
    typeof value === 'string' && SERIAL_CHARSETS.some((entry) => entry.value === value)
  )
}

export function isSerialDataBits(value: unknown): value is SerialDataBits {
  return typeof value === 'number' && (SERIAL_DATA_BITS as readonly number[]).includes(value)
}

export function isSerialStopBits(value: unknown): value is SerialStopBits {
  return typeof value === 'number' && (SERIAL_STOP_BITS as readonly number[]).includes(value)
}

export function isSerialParity(value: unknown): value is SerialParity {
  return typeof value === 'string' && SERIAL_PARITIES.some((entry) => entry.value === value)
}

export function isSerialFlowControl(value: unknown): value is SerialFlowControl {
  return (
    typeof value === 'string' && SERIAL_FLOW_CONTROLS.some((entry) => entry.value === value)
  )
}

export function isSerialPortPath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\/dev\/(?:(?:cu|tty)\.[A-Za-z0-9._+-]+|ttys[0-9]+)$/.test(value)
  )
}

export function normalizeSerialSettings(
  raw: unknown,
  fallback: SerialSettings = SERIAL_DEFAULTS
): SerialSettings {
  const record =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {}
  return {
    port: typeof record.port === 'string' ? record.port.trim() : fallback.port,
    baudRate: isSerialBaudRate(record.baudRate) ? record.baudRate : fallback.baudRate,
    charset: isSerialCharset(record.charset) ? record.charset : fallback.charset,
    dataBits: isSerialDataBits(record.dataBits) ? record.dataBits : fallback.dataBits,
    stopBits: isSerialStopBits(record.stopBits) ? record.stopBits : fallback.stopBits,
    flowControl: isSerialFlowControl(record.flowControl)
      ? record.flowControl
      : fallback.flowControl,
    parity: isSerialParity(record.parity) ? record.parity : fallback.parity
  }
}

export function parseSerialOpenInput(
  raw: unknown
): { ok: true; input: SerialOpenInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid serial request.' }
  }
  const record = raw as Record<string, unknown>
  const id = typeof record.id === 'string' ? record.id.trim() : ''
  if (!id || id.length > 120) {
    return { ok: false, error: 'Invalid serial session id.' }
  }
  if (typeof record.port !== 'string' || !isSerialPortPath(record.port)) {
    return { ok: false, error: 'Select a valid serial port.' }
  }
  const settings = normalizeSerialSettings(record)
  return { ok: true, input: { id, ...settings } }
}

export function sttyFlags(
  settings: Pick<
    SerialSettings,
    'baudRate' | 'dataBits' | 'stopBits' | 'flowControl' | 'parity'
  >
): string[] {
  const parity =
    settings.parity === 'none'
      ? ['-parenb']
      : settings.parity === 'odd'
        ? ['parenb', 'parodd']
        : ['parenb', '-parodd']
  const flow =
    settings.flowControl === 'rtscts'
      ? ['crtscts', '-dsrflow', '-dtrflow', '-ixon', '-ixoff']
      : settings.flowControl === 'dsrdtr'
        ? ['-crtscts', 'dsrflow', 'dtrflow', '-ixon', '-ixoff']
        : settings.flowControl === 'xonxoff'
          ? ['-crtscts', '-dsrflow', '-dtrflow', 'ixon', 'ixoff']
          : ['-crtscts', '-dsrflow', '-dtrflow', '-ixon', '-ixoff']
  return [
    'raw',
    '-echo',
    '-echoe',
    '-echok',
    '-echonl',
    '-icanon',
    '-isig',
    '-opost',
    String(settings.baudRate),
    `cs${settings.dataBits}`,
    settings.stopBits === 2 ? 'cstopb' : '-cstopb',
    ...parity,
    ...flow,
    'clocal',
    'cread',
    'min',
    '1',
    'time',
    '0'
  ]
}

export function serialFrameLabel(settings: SerialSettings): string {
  const parity = settings.parity === 'none' ? 'N' : settings.parity === 'odd' ? 'O' : 'E'
  return `${settings.dataBits}${parity}${settings.stopBits}`
}

export function serialFlowLabel(flow: SerialFlowControl): string {
  return SERIAL_FLOW_CONTROLS.find((entry) => entry.value === flow)?.label ?? flow
}

export function serialCharsetLabel(charset: SerialCharset): string {
  return SERIAL_CHARSETS.find((entry) => entry.value === charset)?.label ?? charset
}
