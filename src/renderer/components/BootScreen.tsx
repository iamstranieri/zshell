import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { AppConfig, AppInfo, Theme } from '../../shared/types'
import { GRID_ROWS, MACRO_COLUMNS } from '../../shared/widget-layout'

export function BootScreen({
  info,
  config,
  configPath,
  theme,
  onDone
}: {
  info: AppInfo
  config: AppConfig
  configPath: string
  theme: Theme
  onDone: () => void
}): ReactElement {
  const [lines, setLines] = useState<string[]>([])
  const doneRef = useRef(false)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  const accent = theme.colors.accent

  useEffect(() => {
    const items = [
      `RENDERER   ELECTRON ${info.electron}`,
      `NODE       ${info.node}`,
      `SHELL      ${config.terminal.shell}`,
      `THEME      ${theme.label.toUpperCase()}`,
      `GRID       ${MACRO_COLUMNS} x ${GRID_ROWS} / ${config.widgets.length} WIDGETS`,
      `CONFIG     ${configPath}`
    ]

    const finish = (): void => {
      if (doneRef.current) return
      doneRef.current = true
      onDoneRef.current()
    }

    let index = 0
    const timer = setInterval(() => {
      setLines((previous) => [...previous, items[index]])
      index += 1
      if (index >= items.length) {
        clearInterval(timer)
        setTimeout(finish, 480)
      }
    }, 110)

    const skip = (): void => finish()
    window.addEventListener('keydown', skip)
    window.addEventListener('mousedown', skip)
    const safety = setTimeout(finish, 2600)

    return () => {
      clearInterval(timer)
      clearTimeout(safety)
      window.removeEventListener('keydown', skip)
      window.removeEventListener('mousedown', skip)
    }
  }, [config, configPath, info.electron, info.node, theme.label])

  return (
    <div className="boot" role="status" aria-label="Starting ZShell">
      <div className="boot-grid" />
      <div className="boot-inner">
        <div className="boot-brand" style={{ color: accent }}>
          ZSHELL
        </div>
        <div className="boot-sub">
          {theme.variant === 'classic' ? 'TERMINAL / SYSTEM MONITOR' : 'SCI-FI TERMINAL / SYSTEM CONSOLE'}
        </div>
        <div className="boot-log">
          {lines.map((line, index) => (
            <div className="boot-line" key={`${index}-${line}`}>
              <span className="boot-ok">OK</span>
              <span className="mono">{line}</span>
            </div>
          ))}
          <div className="boot-cursor">_</div>
        </div>
        <div className="boot-progress">
          <span style={{ width: `${Math.min(100, (lines.length / 6) * 100)}%` }} />
        </div>
        <div className="boot-skip">PRESS ANY KEY TO SKIP</div>
      </div>
    </div>
  )
}
