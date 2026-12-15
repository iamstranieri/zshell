const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const root = path.join(__dirname, '..')
const pkg = require(path.join(root, 'package.json'))
const RUNTIME_FORMAT = 2
const BUNDLE_NAME = 'ZShell.app'
const RUNTIME_FILES = [
  'out',
  'assets',
  'presets',
  'themes',
  'licenses',
  'config.example.json',
  'README.md',
  'CHANGELOG.md',
  'LICENSE',
  'NOTICE'
]
const RUNTIME_NODE_MODULES = ['systeminformation', 'zod']

function electronBinary() {
  const binary = require('electron')
  if (typeof binary !== 'string') throw new Error('ZShell runtime is not installed correctly')
  return binary
}

function sourceApp() {
  const binary = electronBinary()
  return path.dirname(path.dirname(path.dirname(binary)))
}

function appSupportRoot() {
  return path.join(os.homedir(), 'Library', 'Application Support', 'ZShell')
}

function stateRoot() {
  return path.join(appSupportRoot(), 'runtime')
}

function logFile() {
  return path.join(appSupportRoot(), 'logs', 'main.log')
}

function expandHome(value) {
  if (!value) return value
  if (value === '~') return os.homedir()
  if (value.startsWith('~/')) return path.join(os.homedir(), value.slice(2))
  return value
}

function appBundlePath() {
  const override = String(process.env.ZSHELL_APP_BUNDLE || '').trim()
  if (override) return path.resolve(expandHome(override))
  return path.join(os.homedir(), 'Applications', BUNDLE_NAME)
}

function targetApp() {
  return appBundlePath()
}

function legacyTargetApp() {
  return path.join(stateRoot(), BUNDLE_NAME)
}

function stampPath() {
  return path.join(stateRoot(), 'runtime.json')
}

function ptyBinary() {
  return path.join(root, 'node_modules', 'node-pty', 'build', 'Release', 'pty.node')
}

function ptyMtime() {
  try {
    return fs.statSync(ptyBinary()).mtimeMs
  } catch {
    return 0
  }
}

function buildStamp() {
  return {
    format: RUNTIME_FORMAT,
    app: pkg.version,
    runtime: pkg.dependencies.electron,
    source: sourceApp(),
    target: targetApp(),
    ptyMtime: ptyMtime()
  }
}

function stampKey(stamp) {
  if (!stamp || typeof stamp !== 'object') return ''
  return [
    stamp.format,
    stamp.app,
    stamp.runtime,
    stamp.source,
    stamp.target,
    stamp.ptyMtime
  ].join('|')
}

function readStamp() {
  try {
    const parsed = JSON.parse(fs.readFileSync(stampPath(), 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function writeStamp(stamp) {
  try {
    fs.mkdirSync(stateRoot(), { recursive: true })
    fs.writeFileSync(stampPath(), `${JSON.stringify(stamp)}\n`)
  } catch {
    // The bundle can still launch if the stamp cannot be written.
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

function copyPath(source, target) {
  fs.mkdirSync(path.dirname(target), { recursive: true })
  try {
    execFileSync('cp', ['-cR', source, target], { stdio: 'ignore' })
    return
  } catch {
    // APFS clone is unavailable, fall back to a normal copy.
  }
  fs.cpSync(source, target, {
    recursive: true,
    preserveTimestamps: true,
    verbatimSymlinks: true
  })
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

function populateNodeModules(stage) {
  const nodeModules = path.join(stage, 'node_modules')
  for (const name of RUNTIME_NODE_MODULES) {
    const source = path.join(root, 'node_modules', name)
    if (!fs.existsSync(source)) throw new Error(`Missing runtime dependency: ${name}`)
    copyPath(source, path.join(nodeModules, name))
  }

  const ptyRoot = path.join(root, 'node_modules', 'node-pty')
  const ptyDest = path.join(nodeModules, 'node-pty')
  for (const entry of ['package.json', 'lib']) {
    const source = path.join(ptyRoot, entry)
    if (!fs.existsSync(source)) throw new Error(`Missing node-pty file: ${entry}`)
    copyPath(source, path.join(ptyDest, entry))
  }
  const releaseSource = path.join(ptyRoot, 'build', 'Release')
  const releaseDest = path.join(ptyDest, 'build', 'Release')
  for (const entry of ['pty.node', 'spawn-helper']) {
    const source = path.join(releaseSource, entry)
    if (!fs.existsSync(source)) {
      throw new Error('node-pty is not built. Run: npm run rebuild')
    }
    copyPath(source, path.join(releaseDest, entry))
  }
  try {
    fs.chmodSync(path.join(releaseDest, 'spawn-helper'), 0o755)
  } catch {
    // Keep the copied permissions if chmod is unavailable.
  }
}

function populateAppDir(appDir) {
  fs.mkdirSync(appDir, { recursive: true })
  copyPath(path.join(root, 'package.json'), path.join(appDir, 'package.json'))
  for (const name of RUNTIME_FILES) {
    const source = path.join(root, name)
    if (fs.existsSync(source)) copyPath(source, path.join(appDir, name))
  }
  populateNodeModules(appDir)
}

function replaceAppResources(bundle) {
  const resources = path.join(bundle, 'Contents', 'Resources')
  fs.mkdirSync(resources, { recursive: true })
  const stage = path.join(resources, `.app-stage-${process.pid}`)
  const previous = path.join(resources, `.app-old-${process.pid}`)
  fs.rmSync(stage, { recursive: true, force: true })
  fs.rmSync(previous, { recursive: true, force: true })
  populateAppDir(stage)

  const current = path.join(resources, 'app')
  if (fs.existsSync(current)) fs.renameSync(current, previous)
  fs.renameSync(stage, current)
  fs.rmSync(previous, { recursive: true, force: true })
}

function installIcon(bundle) {
  const icon = path.join(root, 'assets', 'icon.icns')
  if (!fs.existsSync(icon)) return
  fs.copyFileSync(icon, path.join(bundle, 'Contents', 'Resources', 'ZShell.icns'))
}

function configurePlist(plist) {
  setPlistValue(plist, 'CFBundleName', 'ZShell')
  setPlistValue(plist, 'CFBundleDisplayName', 'ZShell')
  setPlistValue(plist, 'CFBundleIdentifier', 'dev.zshell.app')
  setPlistValue(plist, 'CFBundleExecutable', 'ZShell')
  setPlistValue(plist, 'CFBundleIconFile', 'ZShell')
  setPlistValue(plist, 'CFBundleShortVersionString', pkg.version)
  setPlistValue(plist, 'CFBundleVersion', pkg.version)
  setPlistValue(plist, 'LSApplicationCategoryType', 'public.app-category.developer-tools')
}

function signApp(bundle) {
  try {
    execFileSync('codesign', ['--force', '--sign', '-', bundle], { stdio: 'ignore' })
    return
  } catch {
    // Fall back to deep signing when nested bundles need a refresh.
  }
  try {
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', bundle], { stdio: 'ignore' })
  } catch {
    // A local, non-quarantined bundle still runs without an ad-hoc signature.
  }
}

function cleanupLegacy() {
  const legacy = legacyTargetApp()
  if (path.resolve(legacy) === path.resolve(targetApp())) return
  try {
    fs.rmSync(legacy, { recursive: true, force: true })
  } catch {
    // The old wrapper can be removed on a later run.
  }
}

function ensureRuntime() {
  if (process.platform !== 'darwin') return electronBinary()

  const target = targetApp()
  const binary = path.join(target, 'Contents', 'MacOS', 'ZShell')
  const stamp = buildStamp()
  const existing = readStamp()

  if (fs.existsSync(binary) && existing && stampKey(existing) === stampKey(stamp)) {
    return binary
  }

  const canUpdateInPlace =
    existing &&
    existing.format === RUNTIME_FORMAT &&
    existing.runtime === stamp.runtime &&
    existing.source === stamp.source &&
    existing.target === stamp.target &&
    fs.existsSync(binary) &&
    fs.existsSync(path.join(target, 'Contents', 'Resources'))

  if (canUpdateInPlace) {
    if (process.env.ZSHELL_LAUNCH_DEBUG) console.log('[zshell] updating ZShell.app resources')
    const plist = path.join(target, 'Contents', 'Info.plist')
    setPlistValue(plist, 'CFBundleExecutable', 'ZShell')
    setPlistValue(plist, 'CFBundleIconFile', 'ZShell')
    setPlistValue(plist, 'CFBundleShortVersionString', pkg.version)
    setPlistValue(plist, 'CFBundleVersion', pkg.version)
    installIcon(target)
    replaceAppResources(target)
    signApp(target)
  } else {
    console.log('[zshell] preparing ZShell.app')
    fs.rmSync(target, { recursive: true, force: true })
    cloneApp(sourceApp(), target)

    const macos = path.join(target, 'Contents', 'MacOS')
    const sourceBinary = path.join(macos, 'Electron')
    if (fs.existsSync(sourceBinary)) fs.renameSync(sourceBinary, binary)

    const defaultApp = path.join(target, 'Contents', 'Resources', 'default_app.asar')
    if (fs.existsSync(defaultApp)) fs.rmSync(defaultApp, { force: true })

    configurePlist(path.join(target, 'Contents', 'Info.plist'))
    installIcon(target)
    replaceAppResources(target)
    signApp(target)
  }

  cleanupLegacy()
  writeStamp(stamp)
  return binary
}

function runtimeStatus() {
  const target = targetApp()
  const binary = path.join(target, 'Contents', 'MacOS', 'ZShell')
  const existing = readStamp()
  let expected = null
  let error = ''
  try {
    expected = buildStamp()
  } catch (reason) {
    error = reason instanceof Error ? reason.message : String(reason)
  }
  const legacy = legacyTargetApp()
  return {
    app: target,
    binary,
    exists: fs.existsSync(binary),
    current: Boolean(expected && existing && fs.existsSync(binary) && stampKey(existing) === stampKey(expected)),
    version: pkg.version,
    runtime: pkg.dependencies.electron,
    log: logFile(),
    legacy: path.resolve(legacy) !== path.resolve(target) && fs.existsSync(legacy),
    error
  }
}

module.exports = { ensureRuntime, runtimeStatus, appBundlePath, logFile }

if (require.main === module) {
  try {
    console.log(ensureRuntime())
  } catch (error) {
    console.error('[zshell] cannot prepare ZShell.app:', error.message)
    process.exit(1)
  }
}
