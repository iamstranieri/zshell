#!/usr/bin/env node
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { ensureRuntime, runtimeStatus, logFile } = require('../scripts/ensure-runtime.cjs')

const appDir = path.resolve(__dirname, '..')
const pkg = require(path.join(appDir, 'package.json'))
const args = process.argv.slice(2)

function printHelp() {
  console.log(`zshell ${pkg.version}

Usage: zshell [options]
       zshell <command>

Launch:
  --config <path>   use a specific config file
  --preset <name>   override the preset (tron, blade, minimal, ops)
  --focus           start with the terminal only
  --foreground      keep the launcher attached to this terminal for debugging
  --status          show the app bundle, runtime and log locations
  --onboarding      open the first-run setup wizard
  --doctor          check ZShell runtime, config, shell, node-pty and metrics
  --version         print the version
  --help            print this help

Commands (work while ZShell is running):
  workspace [name]  list workspaces, pin one, or use auto
  theme [name]      list or switch the theme
  widget list       list base widgets
  widget add <type> add a widget to the first free grid cell
  widget remove <id>
                    remove a widget

ZShell launches in the background and returns the prompt immediately.
Logs: ~/Library/Application Support/ZShell/logs/main.log
Config defaults to ~/Library/Application Support/ZShell/config.json.
`)
}

if (args.includes('--help') || args.includes('-h')) {
  printHelp()
  process.exit(0)
}

if (args.includes('--version')) {
  console.log(`zshell ${pkg.version}`)
  process.exit(0)
}

if (args.includes('--status')) {
  const status = runtimeStatus()
  const state = status.error
    ? `unavailable (${status.error})`
    : status.current
      ? 'ready'
      : status.exists
        ? 'stale'
        : 'not built'
  console.log(`zshell ${pkg.version}`)
  console.log(`app: ${status.app} (${state})`)
  console.log(`runtime: Electron ${status.runtime}`)
  console.log(`log: ${status.log}`)
  if (status.legacy) console.log('legacy wrapper: removed on next launch')
  process.exit(status.error ? 1 : 0)
}

const { runCli } = require('./cli-config.cjs')
if (runCli(process.argv, appDir)) {
  process.exit(process.exitCode ?? 0)
}

let electronPath
try {
  electronPath = require('electron')
} catch {
  console.error('[zshell] electron is not installed. Run: npm install')
  process.exit(1)
}

if (typeof electronPath !== 'string' || !fs.existsSync(electronPath)) {
  console.error('[zshell] cannot resolve the ZShell runtime')
  process.exit(1)
}

const mainFile = path.join(appDir, 'out', 'main', 'index.js')

if (!fs.existsSync(mainFile)) {
  console.error('[zshell] build output is missing. Run: npm run build')
  process.exit(1)
}

const { ensurePty } = require('../scripts/ensure-pty.cjs')

try {
  ensurePty()
} catch (error) {
  console.error('[zshell] native terminal module is not ready:', error.message)
  console.error('Install Xcode Command Line Tools, then run: zshell --doctor')
  process.exit(1)
}

function resolveLaunchArgs(input) {
  const next = [...input]
  for (let index = 0; index < next.length; index += 1) {
    const arg = next[index]
    if (arg !== '--config' && arg !== '--preset') continue
    const value = next[index + 1]
    if (typeof value !== 'string' || value.startsWith('--')) continue
    const pathLike = arg === '--config' || value.endsWith('.json') || value.includes('/')
    if (pathLike && !value.startsWith('~') && !path.isAbsolute(value)) {
      next[index + 1] = path.resolve(process.cwd(), value)
    }
    index += 1
  }
  return next
}

function rotateLog(file) {
  try {
    const stat = fs.statSync(file)
    if (stat.size < 1024 * 1024) return
    const previous = `${file}.1`
    fs.rmSync(previous, { force: true })
    fs.renameSync(file, previous)
  } catch {
    // A missing or unreadable log starts fresh.
  }
}

function launch() {
  const foregroundFlag = args.includes('--foreground')
  const launchArgs = resolveLaunchArgs(args.filter((arg) => arg !== '--foreground'))
  const doctor = launchArgs.includes('--doctor')
  const foreground = doctor || foregroundFlag || process.env.ZSHELL_FOREGROUND === '1'

  let binary
  let spawnArgs
  if (doctor) {
    binary = electronPath
    spawnArgs = [appDir, ...launchArgs]
  } else {
    binary = ensureRuntime()
    spawnArgs = launchArgs
  }

  if (foreground) {
    const child = spawn(binary, spawnArgs, {
      stdio: 'inherit',
      env: process.env
    })
    child.on('exit', (code, signal) => {
      if (signal) {
        process.kill(process.pid, signal)
        return
      }
      process.exit(code ?? 0)
    })
    for (const signal of ['SIGINT', 'SIGTERM']) {
      process.on(signal, () => {
        if (!child.killed) child.kill(signal)
      })
    }
    return
  }

  const log = logFile()
  fs.mkdirSync(path.dirname(log), { recursive: true })
  rotateLog(log)
  const logFd = fs.openSync(log, 'a', 0o600)
  let child
  try {
    child = spawn(binary, spawnArgs, {
      detached: true,
      stdio: ['ignore', logFd, logFd],
      env: process.env,
      cwd: os.homedir()
    })
  } catch (error) {
    fs.closeSync(logFd)
    console.error(`[zshell] failed to launch: ${error.message}`)
    process.exit(1)
  }
  fs.closeSync(logFd)

  child.once('error', (error) => {
    console.error(`[zshell] failed to launch: ${error.message}`)
    process.exit(1)
  })
  child.once('spawn', () => {
    if (process.env.ZSHELL_LAUNCH_VERBOSE === '1') {
      console.log(`[zshell] launched ${binary}`)
      console.log(`[zshell] log ${log}`)
    }
    child.unref()
    process.exit(0)
  })
}

launch()
