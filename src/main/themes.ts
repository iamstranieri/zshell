import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { Theme } from '../shared/types'
import tronFallback from '../../themes/tron.json'

const FALLBACK = tronFallback as Theme

function isTheme(value: unknown): value is Theme {
  if (!value || typeof value !== 'object') return false
  const theme = value as Theme
  return (
    typeof theme.name === 'string' &&
    typeof theme.label === 'string' &&
    !!theme.colors &&
    typeof theme.colors === 'object' &&
    !!theme.terminal &&
    Array.isArray(theme.terminal.palette) &&
    theme.terminal.palette.length >= 16
  )
}

function themeDirs(): string[] {
  return [
    path.join(app.getAppPath(), 'themes'),
    path.join(app.getPath('userData'), 'themes')
  ]
}

export function listThemes(): Theme[] {
  const themes = new Map<string, Theme>()

  for (const dir of themeDirs()) {
    let files: string[] = []
    try {
      files = fs.readdirSync(dir).filter((file) => file.endsWith('.json'))
    } catch {
      continue
    }

    for (const file of files) {
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
        if (isTheme(parsed)) themes.set(parsed.name, parsed)
      } catch {
        // A broken theme must never take the app down.
      }
    }
  }

  if (themes.size === 0) themes.set(FALLBACK.name, FALLBACK)
  return [...themes.values()].sort((a, b) => a.label.localeCompare(b.label))
}

export function loadTheme(name: string): Theme {
  const found = listThemes().find((theme) => theme.name === name)
  return found ?? listThemes().find((theme) => theme.name === 'tron') ?? FALLBACK
}

export const FALLBACK_THEME = FALLBACK
