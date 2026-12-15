import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { promisify } from 'node:util'
import { webContents } from 'electron'
import { CH } from '../shared/channels'
import { parseSerialOpenInput, sttyFlags } from '../shared/serial'
import type {
  SerialCloseResult,
  SerialClosedEvent,
  SerialDataEvent,
  SerialListResult,
  SerialOpenInput,
  SerialOpenResult,
  SerialPortInfo,
  SerialWriteResult
} from '../shared/types'
import { createSerialDecoder, encodeSerialText } from './serial-codec'

const execFileAsync = promisify(execFile)
const READ_BUFFER_SIZE = 4096
const READ_IDLE_MS = 20

type SerialSession = {
  id: string
  ownerId: number
  input: SerialOpenInput
  fd: number
  decoder: TextDecoder
  buffer: Buffer
  timer: NodeJS.Timeout | null
  closed: boolean
  reading: boolean
  writes: Promise<void>
}

const sessions = new Map<string, SerialSession>()

function errorMessage(error: unknown): string {
  if (!error || typeof error !== 'object') return String(error)
  const record = error as { stderr?: string; message?: string; code?: string }
  if (record.code === 'EACCES' || record.code === 'EPERM') {
    return 'Permission denied'
  }
  const raw = String(record.stderr || record.message || error).trim()
  const firstLine = raw.split(/\r?\n/).find((line) => line.trim()) || 'Serial port error'
  return firstLine.replace(/^Error:\s*/i, '')
}

function isRetryable(error: unknown): boolean {
  const code =
    error && typeof error === 'object' ? (error as { code?: string }).code : undefined
  return code === 'EAGAIN' || code === 'EWOULDBLOCK' || code === 'EINTR'
}

function sendEvent(
  session: SerialSession,
  channel: string,
  payload: SerialDataEvent | SerialClosedEvent
): void {
  const target = webContents.fromId(session.ownerId)
  if (target && !target.isDestroyed()) target.send(channel, payload)
}

function scheduleRead(session: SerialSession, delay: number): void {
  if (session.closed) return
  session.timer = setTimeout(() => {
    session.timer = null
    readOnce(session)
  }, delay)
}

function readOnce(session: SerialSession): void {
  if (session.closed || session.reading) return
  session.reading = true
  fs.read(session.fd, session.buffer, 0, session.buffer.length, null, (error, bytesRead) => {
    session.reading = false
    if (session.closed) return
    if (error) {
      if (isRetryable(error)) {
        scheduleRead(session, READ_IDLE_MS)
        return
      }
      const code =
        error && typeof error === 'object' ? (error as { code?: string }).code : undefined
      const message =
        code === 'EIO' || code === 'ENXIO' || code === 'ENODEV'
          ? 'Serial device disconnected'
          : errorMessage(error)
      closeSession(session.id, true, message)
      return
    }
    if (bytesRead > 0) {
      const text = session.decoder.decode(session.buffer.subarray(0, bytesRead), {
        stream: true
      })
      if (text) {
        sendEvent(session, CH.serialData, { id: session.id, data: text } satisfies SerialDataEvent)
      }
      scheduleRead(session, 0)
    } else {
      closeSession(session.id, true, 'Serial device disconnected')
    }
  })
}

function closeSession(id: string, notify: boolean, error?: string): void {
  const session = sessions.get(id)
  if (!session) return
  sessions.delete(id)
  session.closed = true
  if (session.timer) {
    clearTimeout(session.timer)
    session.timer = null
  }
  try {
    fs.closeSync(session.fd)
  } catch {
    // The device may already be gone.
  }
  if (notify) {
    sendEvent(session, CH.serialClosed, { id: session.id, error } satisfies SerialClosedEvent)
  }
}

export function listSerialPorts(): SerialListResult {
  try {
    const names = fs
      .readdirSync('/dev')
      .filter((name) => /^cu\.[A-Za-z0-9._+-]+$/.test(name))
      .sort((a, b) => a.localeCompare(b))
    const ports: SerialPortInfo[] = names.map((name) => ({
      path: `/dev/${name}`,
      label: `/dev/${name}`
    }))
    return { ports }
  } catch (error) {
    return { ports: [], error: errorMessage(error) }
  }
}

export async function openSerial(
  ownerId: number,
  rawInput: unknown
): Promise<SerialOpenResult> {
  const parsed = parseSerialOpenInput(rawInput)
  if (!parsed.ok) return { ok: false, error: parsed.error }
  const input = parsed.input

  let stat: fs.Stats
  try {
    stat = fs.statSync(input.port)
  } catch {
    return { ok: false, error: `Serial port not found: ${input.port}` }
  }
  if (!stat.isCharacterDevice()) {
    return { ok: false, error: `Not a serial device: ${input.port}` }
  }

  closeSession(input.id, false)

  let fd: number
  try {
    fd = fs.openSync(
      input.port,
      fs.constants.O_RDWR | fs.constants.O_NOCTTY | fs.constants.O_NONBLOCK
    )
  } catch (error) {
    return { ok: false, error: `Cannot open ${input.port}: ${errorMessage(error)}` }
  }

  try {
    await execFileAsync('/bin/stty', ['-f', input.port, ...sttyFlags(input)], {
      timeout: 4000
    })
  } catch (error) {
    try {
      fs.closeSync(fd)
    } catch {
      // The descriptor is already unusable.
    }
    return {
      ok: false,
      error: `Cannot configure ${input.port}: ${errorMessage(error)}`
    }
  }

  const session: SerialSession = {
    id: input.id,
    ownerId,
    input,
    fd,
    decoder: createSerialDecoder(input.charset),
    buffer: Buffer.allocUnsafe(READ_BUFFER_SIZE),
    timer: null,
    closed: false,
    reading: false,
    writes: Promise.resolve()
  }
  sessions.set(input.id, session)
  scheduleRead(session, 0)
  return { ok: true }
}

function writeAll(session: SerialSession, data: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    let offset = 0
    const next = (): void => {
      if (session.closed) {
        reject(new Error('Serial port is closed.'))
        return
      }
      fs.write(session.fd, data, offset, data.length - offset, null, (error, written) => {
        if (session.closed) {
          reject(new Error('Serial port is closed.'))
          return
        }
        if (error) {
          if (isRetryable(error)) {
            setTimeout(next, 5)
            return
          }
          const message = errorMessage(error)
          closeSession(session.id, true, message)
          reject(new Error(message))
          return
        }
        if (written <= 0) {
          reject(new Error('Serial write stalled.'))
          return
        }
        offset += written
        if (offset < data.length) next()
        else resolve()
      })
    }
    next()
  })
}

export async function writeSerial(id: string, data: string): Promise<SerialWriteResult> {
  const session = sessions.get(id)
  if (!session || session.closed) {
    return { ok: false, error: 'Serial port is not connected.' }
  }
  if (typeof data !== 'string' || data.length === 0) return { ok: true }
  const encoded = encodeSerialText(session.input.charset, data)
  if (encoded.length === 0) return { ok: true }
  const task = session.writes.then(() => writeAll(session, encoded))
  session.writes = task.catch(() => undefined)
  try {
    await task
    return { ok: true }
  } catch (error) {
    return { ok: false, error: errorMessage(error) }
  }
}

export function closeSerial(id: string): SerialCloseResult {
  closeSession(id, false)
  return { ok: true }
}

export function disposeSerialForWindow(ownerId: number): void {
  for (const session of [...sessions.values()]) {
    if (session.ownerId === ownerId) closeSession(session.id, false)
  }
}
