import { net } from 'electron'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type {
  ExecRequest,
  ExecResult,
  FsListResult,
  HttpGetRequest,
  HttpGetResponse,
  MediaControl,
  MediaState,
  ProbeResult
} from '../shared/types'

const MAX_BODY = 512 * 1024
const MAX_TAIL = 256 * 1024

function expandHome(value: string): string {
  if (!value) return os.homedir()
  if (value === '~') return os.homedir()
  if (value.startsWith('~/')) return path.join(os.homedir(), value.slice(2))
  return value
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, value))
}

export function runExec(request: ExecRequest): Promise<ExecResult> {
  const command = (request.command ?? '').trim()
  const started = Date.now()

  if (!command) {
    return Promise.resolve({
      code: 1,
      stdout: '',
      stderr: '',
      duration: 0,
      error: 'Empty command'
    })
  }

  if (command.length > 4000) {
    return Promise.resolve({
      code: 1,
      stdout: '',
      stderr: '',
      duration: 0,
      error: 'Command is too long'
    })
  }

  const cwd = path.resolve(expandHome(request.cwd?.trim() || '~'))
  if (!fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) {
    return Promise.resolve({
      code: 1,
      stdout: '',
      stderr: '',
      duration: 0,
      error: `Working directory not found: ${cwd}`
    })
  }

  const timeout = clamp(request.timeout ?? 8000, 1000, 20000)

  return new Promise((resolve) => {
    execFile(
      '/bin/zsh',
      ['-lc', command],
      { cwd, timeout, maxBuffer: MAX_BODY, env: process.env },
      (error, stdout, stderr) => {
        const rawCode = (error as NodeJS.ErrnoException | null)?.code
        const numericCode = typeof rawCode === 'number' ? rawCode : Number(rawCode)
        resolve({
          code: Number.isFinite(numericCode) ? numericCode : error ? 1 : 0,
          stdout: String(stdout ?? '').slice(0, 64 * 1024),
          stderr: String(stderr ?? '').slice(0, 16 * 1024),
          duration: Date.now() - started,
          error: error ? error.message : undefined
        })
      }
    )
  })
}

async function readCapped(response: Response, max: number): Promise<string> {
  if (!response.body) return ''
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      const remaining = max - total
      if (remaining <= 0) break
      chunks.push(value.byteLength > remaining ? value.slice(0, remaining) : value)
      total += Math.min(value.byteLength, remaining)
      if (total >= max) break
    }
  } finally {
    try {
      await reader.cancel()
    } catch {
      // Stream already closed.
    }
  }

  return new TextDecoder().decode(Buffer.concat(chunks))
}

export async function httpGet(request: HttpGetRequest): Promise<HttpGetResponse> {
  let url: URL
  try {
    url = new URL(request.url)
  } catch {
    throw new Error('Invalid URL')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only http and https URLs are allowed')
  }

  const headers: Record<string, string> = { ...(request.headers ?? {}) }

  if (request.authEnv) {
    if (!/^[A-Z0-9_]+$/.test(request.authEnv)) {
      throw new Error('authEnv must be an environment variable name')
    }
    const token = process.env[request.authEnv]
    if (!token) {
      throw new Error(`Missing environment variable ${request.authEnv}`)
    }
    headers.Authorization = `${request.authPrefix ?? 'Bearer '}${token}`
  }

  const controller = new AbortController()
  const timeout = clamp(request.timeout ?? 12000, 1000, 30000)
  const timer = setTimeout(() => controller.abort(), timeout)
  const started = Date.now()

  try {
    const response = await net.fetch(url.toString(), {
      method: 'GET',
      headers,
      signal: controller.signal,
      redirect: 'follow'
    })
    const body = await readCapped(response, MAX_BODY)
    return { status: response.status, body, latency: Date.now() - started }
  } finally {
    clearTimeout(timer)
  }
}

export async function httpProbe(url: string, timeoutMs = 5000): Promise<ProbeResult> {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { ok: false, status: 0, latency: 0, error: 'Invalid URL' }
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, status: 0, latency: 0, error: 'Only http and https URLs' }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), clamp(timeoutMs, 500, 20000))
  const started = Date.now()

  try {
    const response = await net.fetch(parsed.toString(), {
      method: 'GET',
      signal: controller.signal,
      redirect: 'follow'
    })
    const latency = Date.now() - started
    try {
      await response.body?.cancel()
    } catch {
      // Body already closed.
    }
    return { ok: response.ok, status: response.status, latency }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      latency: Date.now() - started,
      error: error instanceof Error ? error.message : 'Request failed'
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function listDir(input: string, showHidden: boolean): Promise<FsListResult> {
  const target = path.resolve(expandHome(input || '~'))

  try {
    const stat = await fs.promises.stat(target)
    if (!stat.isDirectory()) {
      return { path: target, entries: [], error: 'Not a directory' }
    }

    const raw = await fs.promises.readdir(target, { withFileTypes: true })
    const filtered = raw
      .filter((entry) => showHidden || !entry.name.startsWith('.'))
      .slice(0, 300)

    const entries = await Promise.all(
      filtered.map(async (entry) => {
        const full = path.join(target, entry.name)
        try {
          const info = await fs.promises.stat(full)
          return {
            name: entry.name,
            path: full,
            isDir: entry.isDirectory(),
            size: info.size,
            mtime: info.mtimeMs
          }
        } catch {
          return {
            name: entry.name,
            path: full,
            isDir: entry.isDirectory(),
            size: 0,
            mtime: 0
          }
        }
      })
    )

    entries.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
      return a.name.localeCompare(b.name)
    })

    return { path: target, entries }
  } catch (error) {
    return {
      path: target,
      entries: [],
      error: error instanceof Error ? error.message : 'Cannot read directory'
    }
  }
}

export async function tailFile(input: string, maxLines: number): Promise<string[]> {
  const target = path.resolve(expandHome(input || ''))
  if (!target) throw new Error('No file path')

  const stat = await fs.promises.stat(target)
  if (!stat.isFile()) throw new Error('Not a file')

  const length = Math.min(stat.size, MAX_TAIL)
  const start = Math.max(0, stat.size - length)
  const buffer = Buffer.alloc(length)
  const handle = await fs.promises.open(target, 'r')

  try {
    await handle.read(buffer, 0, length, start)
  } finally {
    await handle.close()
  }

  return buffer
    .toString('utf8')
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
    .slice(-clamp(maxLines, 1, 200))
}

function appleScript(script: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      '/usr/bin/osascript',
      ['-e', script],
      { timeout: 7000, maxBuffer: 128 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(String(stderr || error.message).trim()))
          return
        }
        resolve(String(stdout).trim())
      }
    )
  })
}

function playerApp(player: string): 'Spotify' | 'Music' {
  return player === 'music' ? 'Music' : 'Spotify'
}

function playerInstalled(appName: 'Spotify' | 'Music'): boolean {
  const candidates =
    appName === 'Spotify'
      ? ['/Applications/Spotify.app', path.join(os.homedir(), 'Applications', 'Spotify.app')]
      : ['/System/Applications/Music.app', '/Applications/Music.app']
  return candidates.some((candidate) => fs.existsSync(candidate))
}

export async function getMedia(player: string): Promise<MediaState> {
  const appName = playerApp(player)

  if (!playerInstalled(appName)) {
    return { ok: false, player: appName, error: `${appName} is not installed` }
  }

  const script = `
if application "${appName}" is running then
  tell application "${appName}"
    set s to player state as text
    if s is "stopped" then return "STOPPED"
    return (name of current track) & linefeed & (artist of current track) & linefeed & (album of current track) & linefeed & s
  end tell
else
  return "NOT_RUNNING"
end if
`

  try {
    const output = await appleScript(script)
    if (output === 'NOT_RUNNING') {
      return { ok: false, player: appName, error: `${appName} is not running` }
    }
    if (output === 'STOPPED') {
      return { ok: true, player: appName, playing: false }
    }

    const [title, artist, album, state] = output.split('\n')
    return {
      ok: true,
      player: appName,
      title,
      artist,
      album,
      playing: (state ?? '').toLowerCase() === 'playing'
    }
  } catch (error) {
    return {
      ok: false,
      player: appName,
      error: error instanceof Error ? error.message : 'AppleScript failed'
    }
  }
}

export async function controlMedia(
  player: string,
  action: MediaControl
): Promise<{ ok: boolean; error?: string }> {
  const appName = playerApp(player)
  const command =
    action === 'next' ? 'next track' : action === 'previous' ? 'previous track' : 'playpause'

  if (!['playpause', 'next', 'previous'].includes(action)) {
    return { ok: false, error: 'Unknown action' }
  }

  if (!playerInstalled(appName)) {
    return { ok: false, error: `${appName} is not installed` }
  }

  const script = `
if application "${appName}" is running then
  tell application "${appName}" to ${command}
  return "OK"
else
  return "NOT_RUNNING"
end if
`

  try {
    const output = await appleScript(script)
    if (output === 'NOT_RUNNING') {
      return { ok: false, error: `${appName} is not running` }
    }
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'AppleScript failed'
    }
  }
}
