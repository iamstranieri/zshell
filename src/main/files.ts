import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { FsReadResult, FsWriteOptions, FsWriteResult } from '../shared/types'

const MAX_READ_BYTES = 2 * 1024 * 1024
const MAX_WRITE_BYTES = 4 * 1024 * 1024
const BINARY_PROBE_BYTES = 8192

function expandHome(value: string): string {
  if (!value) return os.homedir()
  if (value === '~') return os.homedir()
  if (value.startsWith('~/')) return path.join(os.homedir(), value.slice(2))
  return value
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function looksBinary(buffer: Buffer): boolean {
  const length = Math.min(buffer.length, BINARY_PROBE_BYTES)
  if (length === 0) return false

  let control = 0
  for (let index = 0; index < length; index += 1) {
    const byte = buffer[index]
    if (byte === 0) return true
    const isAllowedWhitespace = byte === 9 || byte === 10 || byte === 13
    if (!isAllowedWhitespace && byte < 32 && byte !== 27) control += 1
  }
  return control / length > 0.05
}

function normalizeNewlines(content: string): { content: string; eol: '\n' | '\r\n' } {
  if (content.includes('\r\n')) {
    return { content: content.replace(/\r\n/g, '\n'), eol: '\r\n' }
  }
  if (content.includes('\r')) {
    return { content: content.replace(/\r/g, '\n'), eol: '\n' }
  }
  return { content, eol: '\n' }
}

export async function readTextFile(input: string): Promise<FsReadResult> {
  const requested = String(input ?? '').trim()
  const target = path.resolve(expandHome(requested))
  const fail = (error: string): FsReadResult => ({
    ok: false,
    path: target,
    content: '',
    size: 0,
    mtime: 0,
    eol: '\n',
    error
  })

  if (!requested) return fail('No file path')

  let stat: fs.Stats
  try {
    stat = await fs.promises.stat(target)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT') return fail('File not found')
    if (code === 'EACCES' || code === 'EPERM') return fail('Permission denied')
    return fail(messageOf(error, 'Cannot read file'))
  }

  if (!stat.isFile()) return fail('Not a regular file')
  if (stat.size > MAX_READ_BYTES) {
    return fail(`File is too large to edit (limit ${Math.round(MAX_READ_BYTES / (1024 * 1024))} MB)`)
  }

  let buffer: Buffer
  try {
    buffer = await fs.promises.readFile(target)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'EACCES' || code === 'EPERM') return fail('Permission denied')
    return fail(messageOf(error, 'Cannot read file'))
  }

  if (looksBinary(buffer)) return fail('Binary file cannot be edited as text')

  const normalized = normalizeNewlines(buffer.toString('utf8'))
  return {
    ok: true,
    path: target,
    content: normalized.content,
    size: stat.size,
    mtime: stat.mtimeMs,
    eol: normalized.eol
  }
}

async function writeInPlace(target: string, content: string, mode: number): Promise<void> {
  await fs.promises.writeFile(target, content, { encoding: 'utf8', mode })
}

export async function writeTextFile(
  input: string,
  content: string,
  options: FsWriteOptions = {}
): Promise<FsWriteResult> {
  const requested = String(input ?? '').trim()
  const target = path.resolve(expandHome(requested))
  const fail = (error: string, extra: Partial<FsWriteResult> = {}): FsWriteResult => ({
    ok: false,
    path: target,
    size: 0,
    mtime: 0,
    error,
    ...extra
  })

  if (!requested) return fail('No file path')
  if (typeof content !== 'string') return fail('Invalid file content')
  const bytes = Buffer.byteLength(content, 'utf8')
  if (bytes > MAX_WRITE_BYTES) {
    return fail(`File is too large to save (limit ${Math.round(MAX_WRITE_BYTES / (1024 * 1024))} MB)`)
  }

  let realTarget: string
  try {
    realTarget = await fs.promises.realpath(target)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT') return fail('File no longer exists')
    if (code === 'EACCES' || code === 'EPERM') return fail('Permission denied')
    return fail(messageOf(error, 'Cannot access file'))
  }

  let stat: fs.Stats
  try {
    stat = await fs.promises.stat(realTarget)
  } catch (error) {
    return fail(messageOf(error, 'Cannot access file'))
  }
  if (!stat.isFile()) return fail('Not a regular file')

  const expected = options?.expectedMtime
  if (
    !options?.force &&
    typeof expected === 'number' &&
    Number.isFinite(expected) &&
    expected > 0 &&
    Math.abs(stat.mtimeMs - expected) > 1
  ) {
    return fail('File changed on disk since it was opened', {
      conflict: true,
      size: stat.size,
      mtime: stat.mtimeMs
    })
  }

  const mode = stat.mode & 0o777
  const directory = path.dirname(realTarget)
  const base = path.basename(realTarget)
  const temp = path.join(
    directory,
    `.${base}.zshell-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.tmp`
  )

  let wroteTemp = false
  try {
    await fs.promises.writeFile(temp, content, { encoding: 'utf8', mode })
    wroteTemp = true
    await fs.promises.chmod(temp, mode).catch(() => undefined)
    await fs.promises.rename(temp, realTarget)
    wroteTemp = false
  } catch (error) {
    if (wroteTemp) {
      await fs.promises.unlink(temp).catch(() => undefined)
    }
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'EACCES' || code === 'EPERM') {
      try {
        await writeInPlace(realTarget, content, mode)
      } catch (fallbackError) {
        const fallbackCode = (fallbackError as NodeJS.ErrnoException).code
        if (fallbackCode === 'EACCES' || fallbackCode === 'EPERM') {
          return fail('Permission denied')
        }
        return fail(messageOf(fallbackError, 'Cannot write file'))
      }
    } else if (code === 'ENOENT') {
      return fail('File no longer exists')
    } else if (code === 'ENOSPC') {
      return fail('Not enough disk space to save the file')
    } else {
      return fail(messageOf(error, 'Cannot write file'))
    }
  }

  try {
    const next = await fs.promises.stat(realTarget)
    return {
      ok: true,
      path: target,
      size: next.size,
      mtime: next.mtimeMs
    }
  } catch {
    return {
      ok: true,
      path: target,
      size: bytes,
      mtime: Date.now()
    }
  }
}
