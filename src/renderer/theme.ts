import { createContext, useContext } from 'react'
import type { ITheme } from '@xterm/xterm'
import type { Theme } from '../shared/types'

const ThemeContext = createContext<Theme | null>(null)

export const ThemeProvider = ThemeContext.Provider

export function useTheme(): Theme {
  const theme = useContext(ThemeContext)
  if (!theme) throw new Error('ThemeProvider is missing')
  return theme
}

export function applyTheme(
  theme: Theme,
  options: { glow: number; scanlines: boolean; fontScale: number }
): void {
  const root = document.documentElement
  for (const [key, value] of Object.entries(theme.colors)) {
    root.style.setProperty(`--${camelToKebab(key)}`, value)
  }
  root.style.setProperty('--glow', String(options.glow))
  root.style.setProperty(
    '--scanline-alpha',
    options.scanlines ? String(theme.effects.scanlines) : '0'
  )
  root.style.setProperty('--font-scale', String(options.fontScale))
  root.dataset.interface = theme.variant === 'classic' ? 'classic' : 'sci-fi'
}

function camelToKebab(value: string): string {
  return value.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`)
}

export function xtermTheme(theme: Theme): ITheme {
  const palette = theme.terminal.palette
  return {
    background: theme.terminal.background,
    foreground: theme.terminal.foreground,
    cursor: theme.terminal.cursor,
    cursorAccent: theme.terminal.cursorAccent,
    selectionBackground: theme.terminal.selectionBackground,
    black: palette[0],
    red: palette[1],
    green: palette[2],
    yellow: palette[3],
    blue: palette[4],
    magenta: palette[5],
    cyan: palette[6],
    white: palette[7],
    brightBlack: palette[8],
    brightRed: palette[9],
    brightGreen: palette[10],
    brightYellow: palette[11],
    brightBlue: palette[12],
    brightMagenta: palette[13],
    brightCyan: palette[14],
    brightWhite: palette[15]
  }
}
