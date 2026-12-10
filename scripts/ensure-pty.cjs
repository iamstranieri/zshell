const { execFileSync } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')

const root = path.join(__dirname, '..')

function resolveFromRoot(specifier) {
  return require.resolve(specifier, { paths: [root] })
}

function packageRootOf(specifier) {
  const main = resolveFromRoot(specifier)
  let dir = path.dirname(main)
  for (let depth = 0; depth < 8; depth += 1) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return null
}

function electronBinary() {
  const electron = require('electron')
  if (typeof electron !== 'string') {
    throw new Error('ZShell runtime is not installed correctly')
  }
  return electron
}

function electronAbi(binary) {
  const output = execFileSync(binary, ['-p', 'process.versions.modules'], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    encoding: 'utf8',
    timeout: 20000
  })
  return output.trim()
}

function electronRebuildCli() {
  const pkgRoot = packageRootOf('@electron/rebuild')
  if (!pkgRoot) return null
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'))
    const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.['electron-rebuild']
    return bin ? path.resolve(pkgRoot, bin) : null
  } catch {
    return null
  }
}

function ptyBinary() {
  const pkgRoot = packageRootOf('node-pty')
  return pkgRoot ? path.join(pkgRoot, 'build', 'Release', 'pty.node') : null
}

function ensurePty(options = {}) {
  const force = Boolean(options.force)
  const binary = electronBinary()
  const abi = electronAbi(binary)
  const stamp = path.join(root, '.zshell-abi')
  const pty = ptyBinary()
  const ptyMtime = pty && fs.existsSync(pty) ? fs.statSync(pty).mtimeMs : 0
  const stampValue = `${abi}:${ptyMtime}`

  const current =
    !force &&
    fs.existsSync(stamp) &&
    fs.readFileSync(stamp, 'utf8').trim() === stampValue &&
    ptyMtime > 0

  if (current) return { abi, rebuilt: false }

  const cli = electronRebuildCli()
  if (!cli) {
    throw new Error(
      '@electron/rebuild is missing. Reinstall zshell with dependencies, then retry.'
    )
  }

  console.log(`[zshell] preparing native terminal module for ZShell runtime ABI ${abi}`)
  execFileSync(process.execPath, [cli, '-f', '-w', 'node-pty'], {
    cwd: root,
    stdio: 'inherit'
  })

  try {
    const rebuilt = ptyBinary()
    const rebuiltMtime = rebuilt && fs.existsSync(rebuilt) ? fs.statSync(rebuilt).mtimeMs : 0
    fs.writeFileSync(stamp, `${abi}:${rebuiltMtime}\n`)
  } catch {
    // A read-only package directory can still run after the rebuild.
  }

  return { abi, rebuilt: true }
}

module.exports = { ensurePty }

if (require.main === module) {
  try {
    ensurePty({ force: process.argv.includes('--force') })
  } catch (error) {
    console.error('[zshell] native module setup failed:', error.message)
    console.error('Install Xcode Command Line Tools: xcode-select --install')
    process.exit(1)
  }
}
