import { useEffect, useState } from 'react'
import { useConfig } from '../app-context'
import { applyTheme, useTheme } from '../theme'
import { useTerminalKnown, writeToTerminal } from '../terminal'
import { Empty, cx } from '../components/ui'
import { playAlert, setSound, testSound } from '../sound'
import type { WidgetProps } from './types'

const ROWS: string[][] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm']
]

const SHIFTED: Record<string, string> = {
  '1': '!',
  '2': '@',
  '3': '#',
  '4': '$',
  '5': '%',
  '6': '^',
  '7': '&',
  '8': '*',
  '9': '(',
  '0': ')'
}

export function KeyboardWidget({ options }: WidgetProps) {
  const known = useTerminalKnown()
  const [shift, setShift] = useState(false)
  const [ctrl, setCtrl] = useState(false)
  const [alt, setAlt] = useState(false)

  const send = (value: string): void => {
    let payload = value
    if (ctrl && /^[a-z]$/i.test(value)) {
      payload = String.fromCharCode(value.toUpperCase().charCodeAt(0) & 31)
    } else if (shift && SHIFTED[value]) {
      payload = SHIFTED[value]
    } else if (shift && /^[a-z]$/.test(value)) {
      payload = value.toUpperCase()
    }
    if (alt) payload = `\x1b${payload}`
    writeToTerminal(payload)
  }

  const special = (value: string): void => {
    writeToTerminal(value)
  }

  return (
    <div className={cx('osk', !known && 'is-disabled')}>
      {!known ? <div className="hint-line">NO ACTIVE TERMINAL</div> : null}
      {ROWS.map((row, index) => (
        <div className="osk-row" key={index}>
          {row.map((key) => (
            <button
              type="button"
              className="osk-key"
              key={key}
              onClick={() => send(key)}
              title={key}
            >
              {shift && SHIFTED[key] ? SHIFTED[key] : key.toUpperCase()}
            </button>
          ))}
        </div>
      ))}
      <div className="osk-row">
        <button
          type="button"
          className={cx('osk-key osk-mod', shift && 'is-active')}
          onClick={() => setShift((value) => !value)}
        >
          SHIFT
        </button>
        <button
          type="button"
          className={cx('osk-key osk-mod', ctrl && 'is-active')}
          onClick={() => setCtrl((value) => !value)}
        >
          CTRL
        </button>
        <button
          type="button"
          className={cx('osk-key osk-mod', alt && 'is-active')}
          onClick={() => setAlt((value) => !value)}
        >
          ALT
        </button>
        <button type="button" className="osk-key osk-mod" onClick={() => special('\t')}>
          TAB
        </button>
        <button type="button" className="osk-key osk-mod" onClick={() => special('\x1b')}>
          ESC
        </button>
        <button type="button" className="osk-key osk-mod" onClick={() => special('\x7f')}>
          BKSP
        </button>
        <button type="button" className="osk-key osk-mod osk-enter" onClick={() => special('\r')}>
          ENTER
        </button>
      </div>
      <div className="osk-row">
        <button type="button" className="osk-key osk-wide" onClick={() => special(' ')}>
          SPACE
        </button>
        <button type="button" className="osk-key osk-mod" onClick={() => special('\x1b[D')}>
          LEFT
        </button>
        <button type="button" className="osk-key osk-mod" onClick={() => special('\x1b[B')}>
          DOWN
        </button>
        <button type="button" className="osk-key osk-mod" onClick={() => special('\x1b[A')}>
          UP
        </button>
        <button type="button" className="osk-key osk-mod" onClick={() => special('\x1b[C')}>
          RIGHT
        </button>
      </div>
    </div>
  )
}

function withAlpha(hex: string, alpha: number): string {
  if (/^#[0-9a-f]{6}$/i.test(hex)) {
    const r = parseInt(hex.slice(1, 3), 16)
    const g = parseInt(hex.slice(3, 5), 16)
    const b = parseInt(hex.slice(5, 7), 16)
    return `rgba(${r},${g},${b},${alpha})`
  }
  return hex
}

export function ThemeEditorWidget({ options }: WidgetProps) {
  const theme = useTheme()
  const config = useConfig()
  const [accent, setAccent] = useState(theme.colors.accent)
  const [background, setBackground] = useState(theme.colors.bg)
  const [text, setText] = useState(theme.colors.text)
  const [glow, setGlow] = useState(config.app.effects.glow)
  const [scanlines, setScanlines] = useState(config.app.effects.scanlines)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--accent', accent)
    root.style.setProperty('--accent-soft', withAlpha(accent, 0.14))
    root.style.setProperty('--bg', background)
    root.style.setProperty('--text', text)
    root.style.setProperty('--glow', String(glow))
    root.style.setProperty('--scanline-alpha', scanlines ? String(theme.effects.scanlines) : '0')
  }, [accent, background, text, glow, scanlines, theme.effects.scanlines])

  const reset = (): void => {
    applyTheme(theme, {
      glow: config.app.effects.glow,
      scanlines: config.app.effects.scanlines,
      fontScale: config.app.fontScale
    })
    setAccent(theme.colors.accent)
    setBackground(theme.colors.bg)
    setText(theme.colors.text)
    setGlow(config.app.effects.glow)
    setScanlines(config.app.effects.scanlines)
  }

  const copy = (): void => {
    const output = {
      ...theme,
      colors: {
        ...theme.colors,
        accent,
        accentSoft: withAlpha(accent, 0.14),
        bg: background,
        text
      },
      effects: {
        ...theme.effects,
        glow,
        scanlines: scanlines ? theme.effects.scanlines : 0
      }
    }
    void window.zshell.app.clipboardWrite(JSON.stringify(output, null, 2))
    setCopied(true)
    setTimeout(() => setCopied(false), 1400)
  }

  return (
    <div className="theme-editor">
      <label className="te-row">
        <span>ACCENT</span>
        <input type="color" value={accent} onChange={(event) => setAccent(event.target.value)} />
        <span className="mono">{accent}</span>
      </label>
      <label className="te-row">
        <span>BACKGROUND</span>
        <input
          type="color"
          value={background}
          onChange={(event) => setBackground(event.target.value)}
        />
        <span className="mono">{background}</span>
      </label>
      <label className="te-row">
        <span>TEXT</span>
        <input type="color" value={text} onChange={(event) => setText(event.target.value)} />
        <span className="mono">{text}</span>
      </label>
      <label className="te-row">
        <span>GLOW</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={glow}
          onChange={(event) => setGlow(Number(event.target.value))}
        />
        <span className="mono">{glow.toFixed(2)}</span>
      </label>
      <label className="te-row">
        <span>SCANLINES</span>
        <input
          type="checkbox"
          checked={scanlines}
          onChange={(event) => setScanlines(event.target.checked)}
        />
        <span className="mono">{scanlines ? 'ON' : 'OFF'}</span>
      </label>
      <div className="te-actions">
        <button type="button" className="mini-button" onClick={copy}>
          {copied ? 'COPIED' : 'COPY JSON'}
        </button>
        <button type="button" className="mini-button" onClick={reset}>
          RESET
        </button>
      </div>
      {options.showExport ? <div className="hint-line">PASTE INTO themes/custom.json</div> : null}
    </div>
  )
}

export function MultiwindowWidget({ options }: WidgetProps) {
  const config = useConfig()
  const [opened, setOpened] = useState('')
  const wanted: string[] = Array.isArray(options.widgets) ? options.widgets : []
  const widgets = config.widgets.filter(
    (widget) =>
      widget.type !== 'terminal' &&
      (wanted.length === 0 || wanted.includes(widget.id)) &&
      widget.type !== 'multiwindow'
  )

  if (widgets.length === 0) return <Empty>NO DETACHABLE WIDGETS</Empty>

  return (
    <div className="multiwindow">
      {widgets.map((widget) => (
        <button
          type="button"
          className="mw-row"
          key={widget.id}
          onClick={() => {
            void window.zshell.app.detachWidget(widget.id)
            setOpened(widget.id)
          }}
        >
          <span className="mw-type">{widget.type}</span>
          <span className="mono muted">{widget.id}</span>
          <span className="mw-open">{opened === widget.id ? 'OPEN' : 'DETACH'}</span>
        </button>
      ))}
    </div>
  )
}

export function SoundfxWidget({ options }: WidgetProps) {
  const [keypress, setKeypress] = useState(
    () => localStorage.getItem('zshell.sound.keypress') === '1'
  )
  const [alert, setAlert] = useState(
    () => localStorage.getItem('zshell.sound.alert') === '1'
  )
  const [volume, setVolume] = useState(() => {
    const raw = Number(localStorage.getItem('zshell.sound.volume') ?? options.volume ?? 0.3)
    return Number.isFinite(raw) ? raw : 0.3
  })

  const updateKeypress = (value: boolean): void => {
    setKeypress(value)
    setSound('keypress', value ? '1' : '0')
  }
  const updateAlert = (value: boolean): void => {
    setAlert(value)
    setSound('alert', value ? '1' : '0')
  }
  const updateVolume = (value: number): void => {
    setVolume(value)
    setSound('volume', String(value))
  }

  return (
    <div className="sound">
      <label className="te-row">
        <span>KEYPRESS</span>
        <input
          type="checkbox"
          checked={keypress}
          onChange={(event) => updateKeypress(event.target.checked)}
        />
        <span className="mono">{keypress ? 'ON' : 'OFF'}</span>
      </label>
      <label className="te-row">
        <span>ALERTS</span>
        <input
          type="checkbox"
          checked={alert}
          onChange={(event) => updateAlert(event.target.checked)}
        />
        <span className="mono">{alert ? 'ON' : 'OFF'}</span>
      </label>
      <label className="te-row">
        <span>VOLUME</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={volume}
          onChange={(event) => updateVolume(Number(event.target.value))}
        />
        <span className="mono">{volume.toFixed(2)}</span>
      </label>
      <div className="te-actions">
        <button type="button" className="mini-button" onClick={testSound}>
          TEST
        </button>
        <button type="button" className="mini-button" onClick={() => playAlert(true)}>
          ALERT
        </button>
      </div>
      <div className="hint-line">BROWSER AUDIO / LOCAL ONLY</div>
    </div>
  )
}
