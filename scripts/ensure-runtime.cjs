const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const root = path.join(__dirname, '..')
const pkg = require(path.join(root, 'package.json'))

function electronBinary() {
  const binary = require('electron')
  if (typeof binary !== 'string') throw new Error('ZShell runtime is not installed correctly')
  return binary
}

function sourceApp() {
  const binary = electronBinary()
  return path.dirname(path.dirname(path.dirname(binary)))
}

function runtimeRoot() {
  return path.join(os.homedir(), 'Library', 'Application Support', 'ZShell', 'runtime')
}

function targetApp() {
  return path.join(runtimeRoot(), 'ZShell.app')
}

function stampPath() {
  return path.join(runtimeRoot(), 'runtime.json')
}

function stampValue() {
  return JSON.stringify({
    app: pkg.version,
    runtime: pkg.dependencies.electron,
    source: sourceApp()
  })
}

function readStamp() {
  try {
    return fs.readFileSync(stampPath(), 'utf8')
  } catch {
    return ''
  }
}

function setPlistValue(plist, key, value) {
  try {
    execFileSync('plutil', ['-replace', key, '-string', value, plist], { stdio: 'ignore' })
  } catch {
    try {
      execFileSync('plutil', ['-insert', key, '-string', value, plist], { stdio: 'ignore' })
    } catch {
      // Optional keys can fail on some runtime builds.
    }
  }
}

function cloneApp(source, target) {
  fs.mkdirSync(path.dirname(target), { recursive: true })
  try {
    execFileSync('cp', ['-cR', source, target], { stdio: 'ignore' })
    return
  } catch {
    // APFS clone is unavailable, fall back to a normal copy.
  }
  execFileSync('cp', ['-R', source, target], { stdio: 'ignore' })
}

function ensureRuntime() {
  if (process.platform !== 'darwin') return electronBinary()

  const source = sourceApp()
  const target = targetApp()
  const binary = path.join(target, 'Contents', 'MacOS', 'Electron')
  const stamp = stampValue()

  if (fs.existsSync(binary) && readStamp() === stamp) return binary

  console.log('[zshell] preparing ZShell.app wrapper')
  fs.mkdirSync(runtimeRoot(), { recursive: true })
  fs.rmSync(target, { recursive: true, force: true })
  cloneApp(source, target)

  const plist = path.join(target, 'Contents', 'Info.plist')
  setPlistValue(plist, 'CFBundleName', 'ZShell')
  setPlistValue(plist, 'CFBundleDisplayName', 'ZShell')
  setPlistValue(plist, 'CFBundleIdentifier', 'dev.zshell.app')
  setPlistValue(plist, 'CFBundleIconFile', 'ZShell')
  setPlistValue(plist, 'CFBundleShortVersionString', pkg.version)
  setPlistValue(plist, 'CFBundleVersion', pkg.version)
  setPlistValue(plist, 'LSApplicationCategoryType', 'public.app-category.developer-tools')

  const icon = path.join(root, 'assets', 'icon.icns')
  if (fs.existsSync(icon)) {
    fs.copyFileSync(icon, path.join(target, 'Contents', 'Resources', 'ZShell.icns'))
  }

  try {
    execFileSync('codesign', ['--force', '--sign', '-', target], { stdio: 'ignore' })
  } catch {
    // A local, non-quarantined copy still runs without an ad-hoc signature.
  }

  try {
    fs.writeFileSync(stampPath(), `${stamp}\n`)
  } catch {
    // The wrapper can be recreated next time.
  }

  return binary
}

module.exports = { ensureRuntime }

if (require.main === module) {
  try {
    console.log(ensureRuntime())
  } catch (error) {
    console.error('[zshell] cannot prepare ZShell.app:', error.message)
    process.exit(1)
  }
}
