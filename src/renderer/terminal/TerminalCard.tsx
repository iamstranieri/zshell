import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactElement
} from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebglAddon } from '@xterm/addon-webgl'
import { WebLinksAddon } from '@xterm/addon-web-links'
import type { PtyRemoteInfo, TerminalSettings } from '../../shared/types'
import { useTheme, xtermTheme } from '../theme'
import { CornerTicks } from '../components/frame'
import { cx } from '../components/ui'
import {
  clearActiveTerminalSession,
  registerTabLabelSetter,
  registerTabOpener,
  registerTabSessionOpener,
  registerWriter,
  publishTerminalOutput,
  setActiveCwd,
  setActiveTerminalSession,
  type OpenTerminalTabOptions
} from '../terminal'
import { registerEditTarget } from '../edit-commands'
import { baseName, quotePath, shortPath } from '../format'
import { playKey } from '../sound'

type Tab = {
  id: string
  title: string
  cwd: string
  startCwd?: string
  remoteLabel?: string
  remoteSource?: 'vault' | 'process'
}

let tabCounter = 0

function nextTab(options?: OpenTerminalTabOptions): Tab {
  tabCounter += 1
  const tab: Tab = { id: `tab-${tabCounter}`, title: 'zsh', cwd: '' }
  if (options?.cwd) tab.startCwd = options.cwd
  if (options?.label) {
    tab.remoteLabel = options.label
    tab.remoteSource = 'vault'
    tab.title = options.label
  }
  return tab
}

function tabTitle(cwd: string, remoteLabel: string | undefined, home: string): string {
  if (remoteLabel) return remoteLabel
  if (!cwd) return 'zsh'
  return cwd === home ? '~' : baseName(cwd) || 'zsh'
}

export function TerminalCard({
  config,
  fontSize,
  home
}: {
  config: TerminalSettings
  fontSize: number
  home: string
}): ReactElement {
  const [tabs, setTabs] = useState<Tab[]>(() => [nextTab()])
  const [activeId, setActiveId] = useState(() => tabs[0]?.id ?? 'tab-1')
  const activeIdRef = useRef(activeId)
  activeIdRef.current = activeId
  const homeRef = useRef(home)
  homeRef.current = home
  const pendingSessionsRef = useRef(new Map<string, (sessionId: string | null) => void>())

  const openTab = useCallback((startCwd?: string) => {
    const tab = nextTab(startCwd ? { cwd: startCwd } : undefined)
    setTabs((previous) => [...previous, tab])
    setActiveId(tab.id)
  }, [])

  const openTabSession = useCallback(
    (options: OpenTerminalTabOptions = {}): Promise<string | null> => {
      const tab = nextTab(options)
      return new Promise((resolve) => {
        let settled = false
        let timer = 0
        const finish = (sessionId: string | null): void => {
          if (settled) return
          settled = true
          window.clearTimeout(timer)
          pendingSessionsRef.current.delete(tab.id)
          resolve(sessionId)
        }
        pendingSessionsRef.current.set(tab.id, finish)
        timer = window.setTimeout(() => finish(null), 5000)
        setTabs((previous) => [...previous, tab])
        setActiveId(tab.id)
      })
    },
    []
  )

  const handleSession = useCallback((id: string, sessionId: string) => {
    const finish = pendingSessionsRef.current.get(id)
    if (finish) finish(sessionId)
  }, [])

  useEffect(() => {
    return registerTabOpener((startCwd) => {
      openTab(startCwd)
      return true
    })
  }, [openTab])

  useEffect(() => {
    return registerTabSessionOpener((options) => openTabSession(options))
  }, [openTabSession])

  useEffect(() => {
    const pending = pendingSessionsRef.current
    return () => {
      for (const finish of [...pending.values()]) finish(null)
    }
  }, [])

  useEffect(() => {
    return registerTabLabelSetter((label) => {
      const targetId = activeIdRef.current
      setTabs((previous) =>
        previous.map((tab) =>
          tab.id === targetId
            ? {
                ...tab,
                remoteLabel: label ?? undefined,
                remoteSource: label ? 'vault' : undefined,
                title: tabTitle(tab.cwd, label ?? undefined, homeRef.current)
              }
            : tab
        )
      )
      return true
    })
  }, [])

  const closeTab = useCallback(
    (id: string) => {
      if (tabs.length <= 1) return
      const pending = pendingSessionsRef.current.get(id)
      if (pending) pending(null)
      const index = tabs.findIndex((tab) => tab.id === id)
      const next = tabs.filter((tab) => tab.id !== id)
      setTabs(next)
      if (activeId === id) {
        setActiveId(next[Math.max(0, index - 1)]?.id ?? next[0].id)
      }
    },
    [tabs, activeId]
  )

  const updateCwd = useCallback(
    (id: string, cwd: string) => {
      setTabs((previous) =>
        previous.map((tab) =>
          tab.id === id
            ? {
                ...tab,
                cwd,
                title: tabTitle(cwd, tab.remoteLabel, home)
              }
            : tab
        )
      )
      if (id === activeId) setActiveCwd(cwd)
    },
    [activeId, home]
  )

  const updateRemote = useCallback(
    (id: string, info: PtyRemoteInfo | null) => {
      setTabs((previous) => {
        let changed = false
        const next = previous.map((tab) => {
          if (tab.id !== id) return tab
          if (info) {
            if (tab.remoteSource === 'vault' && tab.remoteLabel) return tab
            if (tab.remoteSource === 'process' && tab.remoteLabel === info.label) return tab
            changed = true
            return {
              ...tab,
              remoteLabel: info.label,
              remoteSource: 'process' as const,
              title: tabTitle(tab.cwd, info.label, home)
            }
          }
          if (!tab.remoteLabel) return tab
          changed = true
          return {
            ...tab,
            remoteLabel: undefined,
            remoteSource: undefined,
            title: tabTitle(tab.cwd, undefined, home)
          }
        })
        return changed ? next : previous
      })
    },
    [home]
  )

  const activeTab = tabs.find((tab) => tab.id === activeId)

  useEffect(() => {
    if (activeTab?.cwd) setActiveCwd(activeTab.cwd)
  }, [activeTab?.id, activeTab?.cwd])

  return (
    <section className="card terminal-card" aria-label="Terminal">
      <CornerTicks />
      <header className="term-head">
        <span className="card-title">Terminal</span>
        <div className="term-tabs" role="tablist">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              role="tab"
              tabIndex={0}
              aria-selected={tab.id === activeId}
              className={cx('term-tab', tab.id === activeId && 'is-active')}
              title={tab.remoteLabel ? `SSH: ${tab.remoteLabel}` : tab.cwd || tab.title}
              onClick={() => setActiveId(tab.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') setActiveId(tab.id)
              }}
            >
              <span className="term-tab-title">{tab.title}</span>
              {tabs.length > 1 ? (
                <button
                  type="button"
                  className="term-tab-close"
                  aria-label="Close tab"
                  onClick={(event) => {
                    event.stopPropagation()
                    closeTab(tab.id)
                  }}
                >
                  x
                </button>
              ) : null}
            </div>
          ))}
          <button type="button" className="term-tab-new" aria-label="New tab" onClick={() => openTab()}>
            +
          </button>
        </div>
        <span className="card-meta">
          {activeTab?.cwd ? shortPath(activeTab.cwd, home) : config.shell.split('/').pop()}
        </span>
      </header>

      <div className="term-body">
        {tabs.map((tab) => (
          <TerminalPane
            key={tab.id}
            tabId={tab.id}
            active={tab.id === activeId}
            startCwd={tab.startCwd}
            config={config}
            fontSize={fontSize}
            onCwd={updateCwd}
            onRemote={updateRemote}
            onSession={handleSession}
            onNewTab={openTab}
            onCloseTab={closeTab}
            onActivate={() => setActiveId(tab.id)}
          />
        ))}
      </div>
    </section>
  )
}

function TerminalPane({
  tabId,
  active,
  startCwd,
  config,
  fontSize,
  onCwd,
  onRemote,
  onSession,
  onNewTab,
  onCloseTab,
  onActivate
}: {
  tabId: string
  active: boolean
  startCwd?: string
  config: TerminalSettings
  fontSize: number
  onCwd: (id: string, cwd: string) => void
  onRemote: (id: string, info: PtyRemoteInfo | null) => void
  onSession: (id: string, sessionId: string) => void
  onNewTab: () => void
  onCloseTab: (id: string) => void
  onActivate: () => void
}): ReactElement {
  const theme = useTheme()
  const containerRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const sessionRef = useRef<string | null>(null)
  const pendingRef = useRef<string[]>([])
  const activeRef = useRef(active)
  activeRef.current = active
  const [error, setError] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)

  const callbacksRef = useRef({ onCwd, onRemote, onSession, onNewTab, onCloseTab })
  callbacksRef.current = { onCwd, onRemote, onSession, onNewTab, onCloseTab }
  const scheduleRemoteRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const term = new Terminal({
      fontFamily: `${config.fontFamily}, "SFMono-Regular", Menlo, monospace`,
      fontSize,
      lineHeight: config.lineHeight,
      cursorStyle: config.cursorStyle,
      cursorBlink: config.cursorBlink,
      scrollback: config.scrollback,
      macOptionIsMeta: config.macOptionIsMeta,
      allowTransparency: false,
      theme: xtermTheme(theme)
    })

    termRef.current = term
    const fit = new FitAddon()
    fitRef.current = fit
    term.loadAddon(fit)

    let webgl: WebglAddon | null = null
    if (config.renderer === 'webgl') {
      try {
        webgl = new WebglAddon()
        term.loadAddon(webgl)
        webgl.onContextLoss(() => {
          try {
            webgl?.dispose()
          } catch {
            // Already disposed.
          }
          webgl = null
        })
      } catch {
        webgl = null
      }
    }

    term.loadAddon(
      new WebLinksAddon((event, uri) => {
        event.preventDefault()
        void window.zshell.app.openExternal(uri)
      })
    )

    term.open(container)
    const unregisterEdit = registerEditTarget({
      root: container,
      copy: () => (term.hasSelection() ? term.getSelection() : null),
      paste: (text) => term.paste(text),
      selectAll: () => term.selectAll()
    })
    requestAnimationFrame(() => {
      try {
        fit.fit()
      } catch {
        // Container not measurable yet.
      }
    })

    let disposed = false
    const early = new Map<string, string>()
    const remoteTimers = new Set<number>()
    let remoteSeq = 0

    const checkRemote = (): void => {
      const session = sessionRef.current
      if (!session || disposed || !activeRef.current) return
      const seq = ++remoteSeq
      void window.zshell.pty
        .remoteInfo(session)
        .then((info) => {
          if (disposed || seq !== remoteSeq || sessionRef.current !== session) return
          callbacksRef.current.onRemote(tabId, info)
        })
        .catch(() => undefined)
    }

    const scheduleRemoteCheck = (): void => {
      if (disposed || !activeRef.current) return
      for (const timer of remoteTimers) {
        window.clearTimeout(timer)
        remoteTimers.delete(timer)
      }
      for (const delay of [350, 1100]) {
        const timer = window.setTimeout(() => {
          remoteTimers.delete(timer)
          checkRemote()
        }, delay)
        remoteTimers.add(timer)
      }
    }
    scheduleRemoteRef.current = scheduleRemoteCheck

    let idleRemoteTimer: number | null = null
    const queueIdleRemoteCheck = (): void => {
      if (disposed || !activeRef.current) return
      if (idleRemoteTimer !== null) window.clearTimeout(idleRemoteTimer)
      idleRemoteTimer = window.setTimeout(() => {
        idleRemoteTimer = null
        checkRemote()
      }, 250)
    }

    const dataOff = window.zshell.pty.onData((event) => {
      if (event.id === sessionRef.current) {
        publishTerminalOutput(event.id, event.data)
        term.write(event.data)
        queueIdleRemoteCheck()
        return
      }
      const current = early.get(event.id) ?? ''
      if (current.length < 128 * 1024) {
        early.set(event.id, current + event.data)
      }
    })

    const exitOff = window.zshell.pty.onExit((event) => {
      if (event.id !== sessionRef.current) return
      term.write(`\r\n\x1b[2m[process exited ${event.exitCode}]\x1b[0m\r\n`)
    })

    const cwdOff = window.zshell.pty.onCwd((event) => {
      if (event.id !== sessionRef.current) return
      callbacksRef.current.onCwd(tabId, event.cwd)
    })

    const inputDisposable = term.onData((data) => {
      playKey()
      if (sessionRef.current) window.zshell.pty.input(sessionRef.current, data)
      else pendingRef.current.push(data)
    })

    const resizeDisposable = term.onResize(({ cols, rows }) => {
      if (sessionRef.current) window.zshell.pty.resize(sessionRef.current, cols, rows)
    })

    const osc = term.parser.registerOscHandler(7, (data) => {
      const match = /^file:\/\/[^/]*(\/.*)$/.exec(data)
      if (match) {
        try {
          callbacksRef.current.onCwd(tabId, decodeURIComponent(match[1]))
        } catch {
          // Malformed OSC 7 payload.
        }
      }
      return false
    })

    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown') return true
      const key = event.key.toLowerCase()

      if (event.metaKey && key === 'k') {
        term.clear()
        event.preventDefault()
        return false
      }

      if (event.metaKey && key === 't') {
        event.preventDefault()
        callbacksRef.current.onNewTab()
        return false
      }

      if (event.metaKey && key === 'w') {
        event.preventDefault()
        callbacksRef.current.onCloseTab(tabId)
        return false
      }

      return true
    })

    const observer = new ResizeObserver(() => {
      if (!activeRef.current) return
      try {
        fit.fit()
      } catch {
        // Hidden pane.
      }
    })
    observer.observe(container)

    void window.zshell.pty
      .create({
        shell: config.shell,
        args: config.args,
        cwd: startCwd || config.cwd,
        cols: term.cols,
        rows: term.rows,
        shellIntegration: config.shellIntegration
      })
      .then((session) => {
        if (disposed) {
          window.zshell.pty.dispose(session.id)
          return
        }
        sessionRef.current = session.id
        if (activeRef.current) setActiveTerminalSession(session.id)
        callbacksRef.current.onSession(tabId, session.id)
        callbacksRef.current.onCwd(tabId, session.cwd)
        const buffered = early.get(session.id)
        if (buffered) term.write(buffered)
        early.clear()
        for (const chunk of pendingRef.current) {
          window.zshell.pty.input(session.id, chunk)
        }
        pendingRef.current = []
      })
      .catch((reason: unknown) => {
        if (!disposed) setError(reason instanceof Error ? reason.message : String(reason))
      })

    return () => {
      disposed = true
      for (const timer of remoteTimers) window.clearTimeout(timer)
      remoteTimers.clear()
      if (idleRemoteTimer !== null) window.clearTimeout(idleRemoteTimer)
      idleRemoteTimer = null
      scheduleRemoteRef.current = null
      dataOff()
      exitOff()
      cwdOff()
      inputDisposable.dispose()
      resizeDisposable.dispose()
      osc.dispose()
      observer.disconnect()
      unregisterEdit()
      try {
        webgl?.dispose()
      } catch {
        // Already disposed.
      }
      term.dispose()
      termRef.current = null
      if (sessionRef.current) {
        clearActiveTerminalSession(sessionRef.current)
        window.zshell.pty.dispose(sessionRef.current)
        sessionRef.current = null
      }
    }
    // The terminal session is created once per tab. Config changes apply to new tabs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (termRef.current) termRef.current.options.theme = xtermTheme(theme)
  }, [theme])

  useEffect(() => {
    const term = termRef.current
    if (!term) return
    term.options.fontSize = fontSize
    requestAnimationFrame(() => {
      try {
        fitRef.current?.fit()
      } catch {
        // Hidden pane.
      }
    })
  }, [fontSize])

  useEffect(() => {
    if (!active) return
    setActiveTerminalSession(sessionRef.current)
    requestAnimationFrame(() => {
      try {
        fitRef.current?.fit()
      } catch {
        // Not measurable yet.
      }
      termRef.current?.focus()
    })

    scheduleRemoteRef.current?.()
    const write = (data: string): void => {
      if (sessionRef.current) window.zshell.pty.input(sessionRef.current, data)
      else pendingRef.current.push(data)
    }
    const unregisterWriter = registerWriter(write, () => termRef.current?.clear())
    return () => {
      unregisterWriter()
      if (sessionRef.current) clearActiveTerminalSession(sessionRef.current)
    }
  }, [active])

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    const file = event.dataTransfer.files[0]
    if (!file) return
    const filePath = window.zshell.app.getPathForFile(file)
    if (!filePath) return
    termRef.current?.paste(quotePath(filePath))
    termRef.current?.focus()
  }

  const copySelection = (): void => {
    const term = termRef.current
    if (!term?.hasSelection()) return
    void window.zshell.app.clipboardWrite(term.getSelection())
    setMenu(null)
  }

  const paste = (): void => {
    void window.zshell.app.clipboardRead().then((text) => {
      if (text) termRef.current?.paste(text)
    })
    setMenu(null)
  }

  return (
    <div
      className={cx('term-pane', active && 'is-active')}
      onMouseDown={onActivate}
      onContextMenu={(event) => {
        event.preventDefault()
        setMenu({ x: event.clientX, y: event.clientY })
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={handleDrop}
    >
      <div ref={containerRef} className="term-xterm" />
      {error ? (
        <div className="term-error">
          <div className="error-label">PTY FAULT</div>
          <p>{error}</p>
        </div>
      ) : null}
      {menu ? (
        <>
          <div className="term-menu-backdrop" onClick={() => setMenu(null)} />
          <div className="term-menu" style={{ left: menu.x, top: menu.y }}>
            <button type="button" onClick={copySelection} disabled={!termRef.current?.hasSelection()}>
              Copy
            </button>
            <button type="button" onClick={paste}>
              Paste
            </button>
            <button
              type="button"
              onClick={() => {
                termRef.current?.selectAll()
                setMenu(null)
              }}
            >
              Select all
            </button>
            <button
              type="button"
              onClick={() => {
                termRef.current?.clear()
                setMenu(null)
              }}
            >
              Clear
            </button>
          </div>
        </>
      ) : null}
    </div>
  )
}
