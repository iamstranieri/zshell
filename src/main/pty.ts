import { app, webContents } from 'electron'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as pty from 'node-pty'
import type { IPty } from 'node-pty'
import type { PtyCreateOptions, PtyRemoteInfo, PtySession } from '../shared/types'
import { CH } from '../shared/channels'
import { parseRemoteLabel, REMOTE_PROGRAMS } from '../shared/remote-label'

type Session = {
  id: string
  pty: IPty
  pid: number
  wcId: number
  cwd: string
  lastCwdAt: number
}

type ProcInfo = {
  pid: number
  ppid: number
  pgid: number
  tpgid: number
  comm: string
  args: string
}

type PasswordArm = {
  password: string
  tail: string
  pending: boolean
  timer: ReturnType<typeof setTimeout>
}

const sessions = new Map<string, Session>()
const passwordArms = new Map<string, PasswordArm>()
const execFileAsync = promisify(execFile)
const PASSWORD_ARM_MS = 180_000
const PASSWORD_PROMPT_RE =
  /(?:password|passwort|mot de passe|contrase(?:ñ|n)a|wachtwoord|senha)\s*:\s*$/i
const NON_PASSWORD_PROMPT_RE =
  /(?:one[- ]time|otp|verification|token|new password|retype|repeat|current password)\b/i
let counter = 0

function send(wcId: number, channel: string, payload: unknown): void {
  const target = webContents.fromId(wcId)
  if (target && !target.isDestroyed()) target.send(channel, payload)
}

function stripAnsi(text: string): string {
  return String(text ?? '')
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\u001b[@-_]/g, '')
}

function clearPasswordArm(id: string, arm?: PasswordArm): void {
  const current = passwordArms.get(id)
  if (!current) return
  if (arm && current !== arm) return
  clearTimeout(current.timer)
  passwordArms.delete(id)
}

function maybeAnswerPassword(id: string, data: string): void {
  const arm = passwordArms.get(id)
  if (!arm || arm.pending) return
  arm.tail = `${arm.tail}${stripAnsi(data)}`.slice(-600)
  const lines = arm.tail.split(/\r\n|\r|\n/)
  const last = (lines[lines.length - 1] ?? '').replace(/[ \t]+$/, '')
  if (!last || !PASSWORD_PROMPT_RE.test(last) || NON_PASSWORD_PROMPT_RE.test(last)) return
  arm.pending = true
  const session = sessions.get(id)
  if (!session) {
    clearPasswordArm(id, arm)
    return
  }
  void findForegroundRemote(session)
    .then((proc) => {
      if (passwordArms.get(id) !== arm) return
      const current = sessions.get(id)
      if (!current || !proc || !REMOTE_PROGRAMS.has(proc.comm)) {
        arm.pending = false
        arm.tail = ''
        return
      }
      clearPasswordArm(id, arm)
      current.pty.write(`${arm.password}\r`)
    })
    .catch(() => {
      if (passwordArms.get(id) === arm) {
        arm.pending = false
        arm.tail = ''
      }
    })
}

async function listProcesses(): Promise<{
  procs: Map<number, ProcInfo>
  children: Map<number, number[]>
} | null> {
  try {
    const { stdout } = await execFileAsync(
      '/bin/ps',
      ['-ax', '-o', 'pid=,ppid=,pgid=,tpgid=,ucomm=,args='],
      { timeout: 1500, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }
    )
    const procs = new Map<number, ProcInfo>()
    const children = new Map<number, number[]>()
    for (const line of stdout.split('\n')) {
      const match = line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\S+)(?:\s+(.*))?$/)
      if (!match) continue
      const proc: ProcInfo = {
        pid: Number(match[1]),
        ppid: Number(match[2]),
        pgid: Number(match[3]),
        tpgid: Number(match[4]),
        comm: match[5].trim(),
        args: (match[6] ?? '').trim()
      }
      procs.set(proc.pid, proc)
      const list = children.get(proc.ppid)
      if (list) list.push(proc.pid)
      else children.set(proc.ppid, [proc.pid])
    }
    return { procs, children }
  } catch {
    return null
  }
}

async function findForegroundRemote(session: Session): Promise<ProcInfo | null> {
  const listed = await listProcesses()
  if (!listed) return null
  const { procs, children } = listed
  const queue = [session.pid]
  const seen = new Set<number>()
  while (queue.length > 0) {
    const pid = queue.shift() as number
    if (seen.has(pid)) continue
    seen.add(pid)
    const proc = procs.get(pid)
    if (proc && REMOTE_PROGRAMS.has(proc.comm)) {
      if (!proc.pgid || !proc.tpgid || proc.pgid === proc.tpgid) {
        // Prefer the top-most matching process with the command line.
        return proc
      }
    }
    for (const child of children.get(pid) ?? []) queue.push(child)
  }
  return null
}

function expandHome(value: string): string {
  if (!value) return os.homedir()
  if (value === '~') return os.homedir()
  if (value.startsWith('~/')) return path.join(os.homedir(), value.slice(2))
  return value
}

function shellEnv(shell: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value !== 'string') continue
    if (key === 'ELECTRON_RUN_AS_NODE') continue
    env[key] = value
  }

  // Do not let a GUI launch inherit Apple Terminal's session restore hooks.
  delete env.TERM_SESSION_ID
  delete env.ITERM_SESSION_ID
  delete env.ITERM_PROFILE
  delete env.LC_TERMINAL
  delete env.LC_TERMINAL_VERSION
  delete env.TERM_PROGRAM_VERSION
  delete env.SHELL_SESSION_DID_INIT
  delete env.SHELL_SESSION_FILE
  delete env.SHELL_SESSION_HISTFILE
  delete env.SHELL_SESSION_HISTFILE_NEW

  env.TERM = 'xterm-256color'
  env.COLORTERM = 'truecolor'
  env.TERM_PROGRAM = 'ZShell'
  env.SHELL = shell
  if (!env.LANG) env.LANG = 'en_US.UTF-8'

  const front = ['/opt/homebrew/bin', '/usr/local/bin']
  const back = ['/usr/bin', '/bin', '/usr/sbin', '/sbin']
  const parts = (env.PATH ?? '').split(':').filter(Boolean)
  const seen = new Set(parts)
  for (const entry of front) {
    if (!seen.has(entry)) {
      parts.unshift(entry)
      seen.add(entry)
    }
  }
  for (const entry of back) {
    if (!seen.has(entry)) {
      parts.push(entry)
      seen.add(entry)
    }
  }
  env.PATH = parts.join(':')

  return env
}

function lsofPath(): string {
  return fs.existsSync('/usr/sbin/lsof') ? '/usr/sbin/lsof' : '/usr/bin/lsof'
}

function integrationDir(): string {
  return path.join(app.getPath('userData'), 'shell-integration')
}

function writeShim(file: string, content: string): void {
  try {
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === content) return
    fs.writeFileSync(file, content, { mode: 0o600 })
  } catch {
    // A read-only user data dir must not block the terminal.
  }
}

function ensureIntegration(): string {
  const dir = integrationDir()
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })

  const source = (name: string): string =>
    `[ -f "$ZSHELL_USER_ZDOTDIR/${name}" ] && source "$ZSHELL_USER_ZDOTDIR/${name}"\n`

  writeShim(
    path.join(dir, '.zshenv'),
    `# Generated by ZShell. Do not edit.\n${source('.zshenv')}`
  )
  writeShim(
    path.join(dir, '.zprofile'),
    `# Generated by ZShell. Do not edit.\n${source('.zprofile')}`
  )
  writeShim(
    path.join(dir, '.zlogin'),
    `# Generated by ZShell. Do not edit.\n${source('.zlogin')}`
  )
  writeShim(
    path.join(dir, '.zshrc'),
    `# Generated by ZShell. Do not edit.
autoload -Uz compinit
compinit -i
ZDOTDIR="$ZSHELL_USER_ZDOTDIR"
[ -f "$ZSHELL_USER_ZDOTDIR/.zshrc" ] && source "$ZSHELL_USER_ZDOTDIR/.zshrc"
compinit -i
_zshell_osc7() { printf '\\033]7;file://%s%s\\033\\\\' "$HOST" "$PWD" }
precmd_functions+=(_zshell_osc7)
`
  )

  return dir
}

function readCwd(pid: number): Promise<string> {
  return new Promise((resolve) => {
    execFile(
      lsofPath(),
      ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'],
      { timeout: 1500, encoding: 'utf8' },
      (error, stdout) => {
        if (error) {
          resolve('')
          return
        }
        const line = stdout.split('\n').find((entry) => entry.startsWith('n'))
        resolve(line ? line.slice(1) : '')
      }
    )
  })
}

function scheduleCwd(session: Session): void {
  const now = Date.now()
  if (now - session.lastCwdAt < 450) return
  session.lastCwdAt = now

  setTimeout(async () => {
    if (!sessions.has(session.id)) return
    const cwd = await readCwd(session.pid)
    if (!cwd || cwd === session.cwd) return
    session.cwd = cwd
    send(session.wcId, CH.ptyCwd, { id: session.id, cwd })
  }, 120)
}

export function createPty(wcId: number, options: PtyCreateOptions): PtySession {
  const shell = options.shell?.trim() || '/bin/zsh'

  if (!path.isAbsolute(shell) || !fs.existsSync(shell)) {
    throw new Error(`Shell not found: ${shell}`)
  }

  const cwd = expandHome(options.cwd?.trim() || '~')
  if (!fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) {
    throw new Error(`Working directory not found: ${cwd}`)
  }

  const cols = Math.max(2, Math.min(1000, Math.floor(options.cols || 80)))
  const rows = Math.max(2, Math.min(1000, Math.floor(options.rows || 24)))
  const args = Array.isArray(options.args)
    ? options.args.filter((arg): arg is string => typeof arg === 'string').slice(0, 20)
    : []

  const id = `pty-${++counter}`
  const env = shellEnv(shell)

  if (options.shellIntegration) {
    env.ZSHELL_USER_ZDOTDIR = env.ZDOTDIR || os.homedir()
    try {
      env.ZDOTDIR = ensureIntegration()
    } catch {
      // Fall back to the user's normal zsh startup files.
    }
  } else {
    delete env.ZSHELL_USER_ZDOTDIR
  }

  const child = pty.spawn(shell, args, {
    name: 'xterm-256color',
    cols,
    rows,
    cwd,
    env
  })

  const session: Session = {
    id,
    pty: child,
    pid: child.pid,
    wcId,
    cwd,
    lastCwdAt: 0
  }

  child.onData((data) => {
    maybeAnswerPassword(id, data)
    send(wcId, CH.ptyData, { id, data })
  })
  child.onExit(({ exitCode }) => {
    sessions.delete(id)
    clearPasswordArm(id)
    send(wcId, CH.ptyExit, { id, exitCode })
  })

  sessions.set(id, session)
  setTimeout(() => scheduleCwd(session), 700)

  return { id, pid: child.pid, cwd }
}

export function writePty(id: string, data: string): void {
  const session = sessions.get(id)
  if (!session) return
  session.pty.write(data)
  if (data.includes('\r') || data.includes('\n')) scheduleCwd(session)
}

export function resizePty(id: string, cols: number, rows: number): void {
  const session = sessions.get(id)
  if (!session) return
  const safeCols = Math.max(2, Math.min(1000, Math.floor(cols)))
  const safeRows = Math.max(2, Math.min(1000, Math.floor(rows)))
  try {
    session.pty.resize(safeCols, safeRows)
  } catch {
    // A resize race after exit is harmless.
  }
}

export function disposePty(id: string): void {
  const session = sessions.get(id)
  if (!session) return
  sessions.delete(id)
  clearPasswordArm(id)
  try {
    session.pty.kill()
  } catch {
    // Already gone.
  }
  setTimeout(() => {
    try {
      process.kill(session.pid, 'SIGKILL')
    } catch {
      // Already gone.
    }
  }, 600)
}

export function disposeForWindow(wcId: number): void {
  for (const [id, session] of sessions) {
    if (session.wcId === wcId) disposePty(id)
  }
}

export function disposeAll(): void {
  for (const id of [...sessions.keys()]) disposePty(id)
}

export function ptySessionCount(): number {
  return sessions.size
}

export async function ptyIsRemote(id: string): Promise<boolean> {
  const session = sessions.get(id)
  if (!session) return false
  const proc = await findForegroundRemote(session)
  return Boolean(proc)
}

export async function ptyRemoteInfo(id: string): Promise<PtyRemoteInfo | null> {
  const session = sessions.get(id)
  if (!session) return null
  const proc = await findForegroundRemote(session)
  if (!proc) return null
  return {
    program: proc.comm,
    label: parseRemoteLabel(proc.comm, proc.args || proc.comm)
  }
}

export function armPtyPassword(id: string, password: string): boolean {
  const session = sessions.get(id)
  if (!session || typeof password !== 'string' || !password) return false
  clearPasswordArm(id)
  const timer = setTimeout(() => clearPasswordArm(id, arm), PASSWORD_ARM_MS)
  timer.unref?.()
  const arm: PasswordArm = { password, tail: '', pending: false, timer }
  passwordArms.set(id, arm)
  return true
}
