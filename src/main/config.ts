import { app, shell } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AppConfig, ConfigIssue, ConfigPayload } from '../shared/types'
import { mergeConfig, parseConfig } from '../shared/schema'
import { loadTheme } from './themes'
import tronPreset from '../../presets/tron.json'

type InitOptions = {
  configPath?: string
  preset?: string
}

let current: ConfigPayload | null = null
let lastGood: AppConfig | null = null
let activePath = ''
let watcher: fs.FSWatcher | null = null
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
    theme: loadTheme(config.app.theme)
  }
}

export function getConfigPayload(): ConfigPayload {
  if (current) return current
  return fallbackPayload([{ path: '(config)', message: 'Config has not been loaded yet' }])
}

export function getConfigPath(): string {
  return activePath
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
    theme: loadTheme(result.config.app.theme)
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

export function initConfig(
  options: InitOptions,
  onChange: (payload: ConfigPayload) => void
): ConfigPayload {
  cliOptions = options
  notify = onChange
  activePath = resolveConfigPath()
  startWatcher()
  return reloadConfig()
}

export function openConfig(): void {
  if (!activePath) activePath = resolveConfigPath()
  void shell.openPath(activePath)
}

export function getHome(): string {
  return os.homedir()
}
