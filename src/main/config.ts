import { app, shell } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type {
  AppConfig,
  ConfigIssue,
  ConfigPayload,
  ConfigSaveResult,
  WorkspaceState
} from '../shared/types'
import { mergeConfig, parseConfig } from '../shared/schema'
import { stripRuntimeConfig } from '../shared/config-clean'
import { loadTheme } from './themes'
import { markOnboardingPending } from './onboarding'
import tronPreset from '../../presets/tron.json'

type InitOptions = {
  configPath?: string
  preset?: string
}

let current: ConfigPayload | null = null
let lastGood: AppConfig | null = null
let activePath = ''
let watcher: fs.FSWatcher | null = null
let stateWatcher: fs.FSWatcher | null = null
let debounce: NodeJS.Timeout | null = null
let notify: ((payload: ConfigPayload) => void) | null = null
let cliOptions: InitOptions = {}

const FALLBACK_CONFIG: AppConfig = parseConfig(tronPreset).config as AppConfig

function expandHome(value: string): string {
  if (!value) return value
  if (value === '~') return os.homedir()
  if (value.startsWith('~/')) return path.join(os.homedir(), value.slice(2))
  return value
}

function workspacePath(): string {
  return path.join(app.getPath('userData'), 'workspace.json')
}

export function readWorkspaceState(): WorkspaceState {
  try {
    const raw = JSON.parse(fs.readFileSync(workspacePath(), 'utf8')) as unknown
    if (raw && typeof raw === 'object') {
      const record = raw as Record<string, unknown>
      const value = record.workspace ?? record.manual
      if (typeof value === 'string' && value.trim()) {
        return { manual: value.trim() }
      }
    }
  } catch {
    // A missing or malformed state file means automatic workspace mode.
  }
  return { manual: null }
}

export function writeWorkspaceState(manual: string | null): WorkspaceState {
  const state: WorkspaceState = {
    manual: typeof manual === 'string' && manual.trim() ? manual.trim() : null
  }
  try {
    const file = workspacePath()
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const next = `${file}.tmp`
    fs.writeFileSync(next, `${JSON.stringify({ workspace: state.manual }, null, 2)}\n`)
    fs.renameSync(next, file)
  } catch {
    // A read-only user data directory must not block the UI.
  }
  return state
}

function readJson(file: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(fs.readFileSync(file, 'utf8')) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

function resolveConfigPath(): string {
  if (cliOptions.configPath) {
    return path.resolve(process.cwd(), expandHome(cliOptions.configPath))
  }

  const envPath = process.env.ZSHELL_CONFIG
  if (envPath) return path.resolve(process.cwd(), expandHome(envPath))

  if (process.env.ELECTRON_RENDERER_URL) {
    const local = path.join(process.cwd(), 'config.json')
    if (fs.existsSync(local)) return local
  }

  const userConfig = path.join(app.getPath('userData'), 'config.json')
  if (!fs.existsSync(userConfig)) {
    const example = path.join(app.getAppPath(), 'config.example.json')
    const preset = path.join(app.getAppPath(), 'presets', 'tron.json')
    try {
      fs.mkdirSync(path.dirname(userConfig), { recursive: true })
      if (fs.existsSync(example)) fs.copyFileSync(example, userConfig)
      else if (fs.existsSync(preset)) fs.copyFileSync(preset, userConfig)
      else fs.writeFileSync(userConfig, JSON.stringify(tronPreset, null, 2))
      markOnboardingPending(userConfig)
    } catch {
      // If the user data dir is read-only, fall back to the bundled preset.
    }
  }
  return userConfig
}

function resolvePreset(name: string): unknown {
  const candidates: string[] = []

  if (name.endsWith('.json') || name.includes('/')) {
    candidates.push(path.resolve(process.cwd(), expandHome(name)))
  } else {
    candidates.push(path.join(app.getAppPath(), 'presets', `${name}.json`))
    candidates.push(path.join(app.getPath('userData'), 'presets', `${name}.json`))
  }

  for (const candidate of candidates) {
    const result = readJson(candidate)
    if (result.ok) return result.value
  }

  return tronPreset
}

function fallbackPayload(errors: ConfigIssue[], warnings: ConfigIssue[] = []): ConfigPayload {
  const config = lastGood ?? FALLBACK_CONFIG
  return {
    config,
    path: activePath,
    errors,
    warnings,
    theme: loadTheme(config.app.theme),
    workspace: readWorkspaceState()
  }
}

export function getConfigPayload(): ConfigPayload {
  if (current) return current
  return fallbackPayload([{ path: '(config)', message: 'Config has not been loaded yet' }])
}

export function getConfigPath(): string {
  return activePath
}

function cleanConfig(config: AppConfig): AppConfig {
  return stripRuntimeConfig(config) as AppConfig
}

export function saveConfig(input: unknown): ConfigSaveResult {
  if (!activePath) activePath = resolveConfigPath()

  const result = parseConfig(stripRuntimeConfig(input))
  const blocking = result.warnings.filter(
    (warning) => warning.path.startsWith('workspaces.') || warning.path.startsWith('incidents.')
  )

  if (!result.config || result.errors.length > 0 || blocking.length > 0) {
    return {
      ok: false,
      payload: getConfigPayload(),
      errors: [...result.errors, ...blocking]
    }
  }

  const clean = cleanConfig(result.config)

  try {
    const next = `${activePath}.tmp`
    fs.mkdirSync(path.dirname(activePath), { recursive: true })
    fs.writeFileSync(next, `${JSON.stringify(clean, null, 2)}\n`)
    fs.renameSync(next, activePath)
  } catch (error) {
    return {
      ok: false,
      payload: getConfigPayload(),
      errors: [
        {
          path: activePath,
          message: error instanceof Error ? error.message : 'Cannot write config'
        }
      ]
    }
  }

  return { ok: true, payload: reloadConfig(), errors: [] }
}

export function reloadConfig(): ConfigPayload {
  const warnings: ConfigIssue[] = []

  if (!activePath) activePath = resolveConfigPath()

  const raw = readJson(activePath)
  if (!raw.ok) {
    current = fallbackPayload([
      { path: '(file)', message: `Cannot read ${activePath}: ${raw.error}` }
    ])
    notify?.(current)
    return current
  }

  const source =
    raw.value && typeof raw.value === 'object'
      ? (raw.value as Record<string, unknown>)
      : {}

  const presetName =
    cliOptions.preset ??
    (typeof source.preset === 'string' ? source.preset : 'tron')

  const presetExists = (() => {
    if (presetName.endsWith('.json') || presetName.includes('/')) {
      return fs.existsSync(path.resolve(process.cwd(), expandHome(presetName)))
    }
    return (
      fs.existsSync(path.join(app.getAppPath(), 'presets', `${presetName}.json`)) ||
      fs.existsSync(path.join(app.getPath('userData'), 'presets', `${presetName}.json`))
    )
  })()

  if (!presetExists) {
    warnings.push({
      path: 'preset',
      message: `Preset "${presetName}" not found. Falling back to tron.`
    })
  }

  const merged = mergeConfig(resolvePreset(presetName), source)
  const result = parseConfig(merged)

  if (!result.config || result.errors.length > 0) {
    current = fallbackPayload(result.errors, [...warnings, ...result.warnings])
    notify?.(current)
    return current
  }

  lastGood = result.config
  current = {
    config: result.config,
    path: activePath,
    errors: [],
    warnings: [...warnings, ...result.warnings],
    theme: loadTheme(result.config.app.theme),
    workspace: readWorkspaceState()
  }
  notify?.(current)
  return current
}

function startWatcher(): void {
  if (watcher) watcher.close()
  if (!activePath) return

  const dir = path.dirname(activePath)
  const base = path.basename(activePath)

  try {
    watcher = fs.watch(dir, { persistent: false }, (_event, filename) => {
      if (filename && filename.toString() !== base) return
      if (debounce) clearTimeout(debounce)
      debounce = setTimeout(() => {
        reloadConfig()
      }, 220)
    })
  } catch {
    watcher = null
  }
}

function startWorkspaceWatcher(): void {
  if (stateWatcher) stateWatcher.close()

  try {
    const file = workspacePath()
    fs.mkdirSync(path.dirname(file), { recursive: true })
    stateWatcher = fs.watch(path.dirname(file), { persistent: false }, (_event, filename) => {
      if (filename && filename.toString() !== 'workspace.json') return
      reloadConfig()
    })
  } catch {
    stateWatcher = null
  }
}

export function activateWorkspace(manual: string | null): ConfigPayload {
  writeWorkspaceState(manual)
  return reloadConfig()
}

export function initConfig(
  options: InitOptions,
  onChange: (payload: ConfigPayload) => void
): ConfigPayload {
  cliOptions = options
  notify = onChange
  activePath = resolveConfigPath()
  startWatcher()
  startWorkspaceWatcher()
  return reloadConfig()
}

export function openConfig(): void {
  if (!activePath) activePath = resolveConfigPath()
  void shell.openPath(activePath)
}

export function getHome(): string {
  return os.homedir()
}
