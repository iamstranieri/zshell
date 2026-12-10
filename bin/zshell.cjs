#!/usr/bin/env node
const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')

const appDir = path.resolve(__dirname, '..')
const pkg = require(path.join(appDir, 'package.json'))

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`zshell ${pkg.version}

Usage: zshell [options]
       zshell <command>

Launch:
  --config <path>   use a specific config file
  --preset <name>   override the preset (tron, blade, minimal, ops)
  --focus           start with the terminal only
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

Config defaults to ~/Library/Application Support/ZShell/config.json.
`)
  process.exit(0)
}

if (process.argv.includes('--version')) {
  console.log(`zshell ${pkg.version}`)
  process.exit(0)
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

const child = spawn(
  (() => {
    if (process.argv.includes('--doctor')) return electronPath
    try {
      return require('../scripts/ensure-runtime.cjs').ensureRuntime()
    } catch (error) {
      console.warn('[zshell] ZShell.app wrapper unavailable:', error.message)
      return electronPath
    }
  })(),
  [appDir, ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    env: process.env
  }
)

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
