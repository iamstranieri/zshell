import { app } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import * as pty from 'node-pty'
import si from 'systeminformation'
import { getConfigPath, reloadConfig } from './config'

type Check = {
  name: string
  ok: boolean
  detail: string
  fix?: string
  critical?: boolean
}

function checkPty(): Promise<Check> {
  return new Promise((resolve) => {
    let output = ''
    let settled = false

    const finish = (check: Check): void => {
      if (settled) return
      settled = true
      resolve(check)
    }

    try {
      const child = pty.spawn('/bin/zsh', ['-lc', 'echo ZSHELL_PTY_OK'], {
        name: 'xterm-256color',
        cols: 80,
        rows: 24,
        cwd: os.homedir(),
        env: { ...process.env, TERM: 'xterm-256color' } as Record<string, string>
      })

      child.onData((data) => {
        output += data
      })
      child.onExit(({ exitCode }) => {
        const ok = output.includes('ZSHELL_PTY_OK') && exitCode === 0
        finish({
          name: 'node-pty',
          ok,
          critical: true,
          detail: ok ? 'spawn, read and exit OK' : `shell exited ${exitCode}`,
          fix: 'Run: npm run rebuild'
        })
      })

      setTimeout(() => {
        try {
          child.kill()
        } catch {
          // Already gone.
        }
        finish({
          name: 'node-pty',
          ok: false,
          critical: true,
          detail: 'timed out',
          fix: 'Run: npm run rebuild'
        })
      }, 5000)
    } catch (error) {
      finish({
        name: 'node-pty',
        ok: false,
        critical: true,
        detail: error instanceof Error ? error.message : 'failed to load',
        fix: 'Run: npm run rebuild'
      })
    }
  })
}

export async function runDoctor(): Promise<number> {
  const checks: Check[] = []
  const payload = reloadConfig()

  checks.push({
    name: 'config',
    ok: payload.errors.length === 0,
    critical: true,
    detail:
      payload.errors.length === 0
        ? `${payload.path} (${payload.config.widgets.length} widgets, theme ${payload.config.app.theme})`
        : payload.errors.map((issue) => `${issue.path}: ${issue.message}`).join('; '),
    fix: 'Fix the config file, then run zshell --doctor again'
  })

  const shell = payload.config.terminal.shell
  let shellOk = false
  try {
    shellOk = fs.existsSync(shell) && fs.statSync(shell).isFile()
  } catch {
    shellOk = false
  }
  checks.push({
    name: 'shell',
    ok: shellOk,
    critical: true,
    detail: shell,
    fix: 'Set terminal.shell to /bin/zsh or another absolute shell path'
  })

  checks.push(await checkPty())

  try {
    const [load, mem] = await Promise.all([si.currentLoad(), si.mem()])
    checks.push({
      name: 'metrics',
      ok: Number.isFinite(load.currentLoad),
      critical: true,
      detail: `load ${load.currentLoad.toFixed(1)}%, memory ${(mem.used / 1024 ** 3).toFixed(1)}/${(mem.total / 1024 ** 3).toFixed(1)} GB`
    })
  } catch (error) {
    checks.push({
      name: 'metrics',
      ok: false,
      critical: true,
      detail: error instanceof Error ? error.message : 'failed',
      fix: 'Reinstall dependencies: npm install --ignore-scripts && npm run rebuild'
    })
  }

  checks.push({
    name: 'app path',
    ok: fs.existsSync(app.getAppPath()),
    critical: true,
    detail: app.getAppPath()
  })

  const failures = checks.filter((check) => !check.ok)
  const criticalFailures = failures.filter((check) => check.critical)
  const warnings = payload.warnings

  console.log('')
  console.log('  ZShell doctor')
  console.log('  ' + '-'.repeat(62))
  console.log(`  version    ${app.getVersion()}`)
  console.log(`  runtime    ${process.versions.electron}`)
  console.log(`  node       ${process.versions.node}`)
  console.log(`  platform   ${process.platform} ${os.release()} ${process.arch}`)
  console.log(`  config     ${getConfigPath()}`)
  console.log('')

  for (const check of checks) {
    const mark = check.ok ? 'OK  ' : 'FAIL'
    console.log(`  [${mark}] ${check.name.padEnd(16)} ${check.detail}`)
    if (!check.ok && check.fix) console.log(`         fix: ${check.fix}`)
  }

  if (warnings.length > 0) {
    console.log('')
    for (const warning of warnings) {
      console.log(`  [WARN] ${warning.path}: ${warning.message}`)
    }
  }

  console.log('')
  if (criticalFailures.length === 0) {
    console.log('  All critical checks passed.')
  } else {
    console.log(`  ${criticalFailures.length} critical check(s) failed.`)
  }
  console.log('')

  return criticalFailures.length === 0 ? 0 : 1
}
