import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react'
import type { AppInfo, ConfigPayload, Theme, WidgetInstance } from '../shared/types'
import { WIDGETS } from '../shared/widget-defs'
import { applyWorkspace, pickWorkspace } from '../shared/workspaces'
import { buildOnboardingConfig } from '../shared/layouts'
import { ThemeProvider, applyTheme } from './theme'
import { ConfigProvider, InfoProvider, WidgetConfigProvider } from './app-context'
import { initMetrics } from './metrics'
import { useTerminalCwd } from './terminal'
import { Topbar } from './components/Topbar'
import { BootScreen } from './components/BootScreen'
import { FirstRunToast } from './components/FirstRunToast'
import { WorkspaceSwitcher } from './components/WorkspaceSwitcher'
import { SettingsPanel, type SettingsTab } from './components/SettingsPanel'
import { Onboarding, type OnboardingChoices } from './components/Onboarding'
import { IncidentMonitor } from './components/IncidentMonitor'
import { Empty, cx } from './components/ui'
import { WidgetErrorBoundary, WidgetFrame, ErrorState } from './components/frame'
import { WidgetConfigPopover } from './components/WidgetConfigPopover'
import { getWidgetConfigFields } from '../shared/widget-config'
import { WIDGET_COMPONENTS } from './widgets/registry'
import { TerminalCard } from './terminal/TerminalCard'
import { handleEditCommand } from './edit-commands'

export function App(): ReactElement {
  const [payload, setPayload] = useState<ConfigPayload | null>(null)
  const [themes, setThemes] = useState<Theme[]>([])
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [focusMode, setFocusMode] = useState(
    () => new URLSearchParams(window.location.search).get('focus') === '1'
  )
  const [fontSize, setFontSize] = useState(14)
  const [bootDone, setBootDone] = useState(
    () => sessionStorage.getItem('zshell.booted') === '1'
  )
  const [showWarnings, setShowWarnings] = useState(false)
  const [showIntro, setShowIntro] = useState(
    () => !localStorage.getItem('zshell.introSeen')
  )
  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  const [workspaceWipe, setWorkspaceWipe] = useState(0)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('app')
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [onboardingFresh, setOnboardingFresh] = useState(false)
  const [configTarget, setConfigTarget] = useState<{
    widget: WidgetInstance
    scope: 'effective' | 'base'
  } | null>(null)
  const fontInitialized = useRef(false)
  const cwd = useTerminalCwd()

  const detachedId = new URLSearchParams(window.location.search).get('detached')

  useEffect(() => {
    let active = true
    initMetrics()

    void Promise.all([
      window.zshell.config.get(),
      window.zshell.themes.list(),
      window.zshell.app.info(),
      window.zshell.app.onboarding()
    ]).then(([nextPayload, nextThemes, nextInfo, nextOnboarding]) => {
      if (!active) return
      setPayload(nextPayload)
      setThemes(nextThemes)
      setInfo(nextInfo)
      if (!detachedId && nextOnboarding.shouldShow) {
        setOnboardingFresh(nextOnboarding.fresh)
        setShowOnboarding(true)
      }
    })

    const offConfig = window.zshell.config.onChanged((nextPayload) => {
      if (!active) return
      setPayload(nextPayload)
      void window.zshell.themes.list().then((nextThemes) => {
        if (active) setThemes(nextThemes)
      })
    })

    const offFocus = window.zshell.app.onFocusToggle(() => {
      setFocusMode((value) => !value)
    })

    const offWorkspace = window.zshell.app.onWorkspacePicker(() => {
      setWorkspaceOpen((value) => !value)
    })

    const offSettings = window.zshell.app.onSettings(() => {
      setSettingsTab('app')
      setSettingsOpen(true)
    })

    const offOnboarding = window.zshell.app.onOpenOnboarding(() => {
      setSettingsOpen(false)
      setWorkspaceOpen(false)
      setOnboardingFresh(false)
      setShowOnboarding(true)
    })

    const offEdit = window.zshell.app.onEditCommand((command) => {
      handleEditCommand(command)
    })

    return () => {
      active = false
      offConfig()
      offFocus()
      offWorkspace()
      offSettings()
      offOnboarding()
      offEdit()
    }
  }, [])

  useEffect(() => {
    if (!payload || fontInitialized.current) return
    fontInitialized.current = true
    setFontSize(payload.config.terminal.fontSize)
  }, [payload])

  const manualWorkspace =
    payload?.workspace?.manual &&
    payload.config.workspaces.some(
      (workspace) => workspace.name === payload.workspace.manual
    )
      ? payload.workspace.manual
      : null

  const activeWorkspace = useMemo(
    () =>
      payload
        ? pickWorkspace(
            payload.config.workspaces,
            cwd.cwd,
            info?.home ?? '',
            manualWorkspace
          )
        : null,
    [payload, cwd.cwd, info?.home, manualWorkspace]
  )

  const config = useMemo(
    () => (payload ? applyWorkspace(payload.config, activeWorkspace) : null),
    [payload, activeWorkspace]
  )

  const workspaceKey = activeWorkspace?.name ?? 'base'
  const previousWorkspace = useRef(workspaceKey)

  useEffect(() => {
    if (previousWorkspace.current === workspaceKey) return
    previousWorkspace.current = workspaceKey
    setWorkspaceWipe((value) => value + 1)
  }, [workspaceKey])

  const theme = payload
    ? themes.find((entry) => entry.name === (config?.app.theme ?? payload.config.app.theme)) ??
      payload.theme
    : null

  useEffect(() => {
    if (!config || !theme || showOnboarding) return
    const classic = theme.variant === 'classic'
    applyTheme(theme, {
      glow: classic ? 0 : config.app.effects.glow,
      scanlines: classic ? false : config.app.effects.scanlines,
      fontScale: config.app.fontScale
    })
  }, [config, theme, showOnboarding])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!event.metaKey) return
      if (event.shiftKey && (event.key === 'p' || event.key === 'P')) {
        event.preventDefault()
        setWorkspaceOpen((value) => !value)
      } else if (event.key === '=' || event.key === '+') {
        event.preventDefault()
        setFontSize((value) => Math.min(32, value + 1))
      } else if (event.key === '-') {
        event.preventDefault()
        setFontSize((value) => Math.max(8, value - 1))
      } else if (event.key === '0') {
        event.preventDefault()
        setFontSize(payload?.config.terminal.fontSize ?? 14)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [payload])

  if (!payload || !info || !theme || !config) {
    return (
      <div className="boot-fallback">
        <div className="boot-brand">ZSHELL</div>
        <div className="boot-sub">LOADING CONFIG</div>
      </div>
    )
  }

  const persistWidgetOptions = async (
    widgetId: string,
    nextOptions: Record<string, unknown>,
    scope: 'effective' | 'base'
  ): Promise<{ ok: boolean; error?: string }> => {
    type Outcome = { status: 'ok' | 'missing' | 'error'; error?: string }
    const applyToList = (list: WidgetInstance[]): Outcome => {
      const index = list.findIndex((entry) => entry.id === widgetId)
      if (index < 0) return { status: 'missing' }
      const target = list[index]
      const definition = WIDGETS[target.type]
      if (!definition) return { status: 'error', error: `UNKNOWN WIDGET TYPE ${target.type}` }
      const parsed = definition.schema.safeParse(nextOptions)
      if (!parsed.success) {
        const issue = parsed.error.issues[0]
        return {
          status: 'error',
          error: `${issue.path.join('.') || 'options'}: ${issue.message}`.toUpperCase()
        }
      }
      list[index] = { ...target, options: { ...nextOptions } }
      return { status: 'ok' }
    }

    const next = structuredClone(payload.config)
    let outcome: Outcome = { status: 'missing' }

    if (scope === 'effective' && activeWorkspace && Array.isArray(activeWorkspace.widgets)) {
      const workspace = next.workspaces.find((entry) => entry.name === activeWorkspace.name)
      if (workspace && Array.isArray(workspace.widgets)) {
        const direct = applyToList(workspace.widgets)
        if (direct.status === 'error') return { ok: false, error: direct.error }
        if (direct.status === 'ok') outcome = direct
      }
    }
    if (outcome.status !== 'ok') outcome = applyToList(next.widgets)
    if (outcome.status === 'missing') return { ok: false, error: 'WIDGET NOT FOUND IN CONFIG' }
    if (outcome.status === 'error') return { ok: false, error: outcome.error }

    try {
      const result = await window.zshell.config.save(next)
      if (!result.ok) {
        return { ok: false, error: result.errors[0]?.message || 'CANNOT SAVE CONFIG' }
      }
      setPayload(result.payload)
      return { ok: true }
    } catch (reason) {
      return {
        ok: false,
        error: reason instanceof Error ? reason.message : 'CANNOT SAVE CONFIG'
      }
    }
  }

  const renderWidget = (
    widget: WidgetInstance,
    scope: 'effective' | 'base' = 'effective'
  ): ReactElement => {
    const definition = WIDGETS[widget.type]
    const title = definition?.title ?? widget.type.toUpperCase()
    const configFields = getWidgetConfigFields(widget.type)
    const configure = configFields ? () => setConfigTarget({ widget, scope }) : undefined

    if (widget.type === 'terminal') {
      return <TerminalCard config={config.terminal} fontSize={fontSize} home={info.home} />
    }

    if (widget.issue) {
      return (
        <WidgetFrame title={title} onConfigure={configure}>
          <ErrorState message={widget.issue} />
        </WidgetFrame>
      )
    }

    const Component = WIDGET_COMPONENTS[widget.type]
    if (!Component) {
      return (
        <WidgetFrame title={title} onConfigure={configure}>
          <ErrorState message={`No component registered for "${widget.type}"`} />
        </WidgetFrame>
      )
    }

    const flush = [
      'globe',
      'ambient',
      'notes',
      'logtail',
      'exec',
      'vault',
      'portforward'
    ].includes(widget.type)

    return (
      <WidgetErrorBoundary title={title}>
        <WidgetFrame
          title={title}
          bodyClassName={flush ? 'flush' : undefined}
          onConfigure={configure}
        >
          <WidgetConfigProvider value={configure ?? null}>
            <Component
              instance={widget}
              options={widget.options}
              onUpdateOptions={(nextOptions) =>
                persistWidgetOptions(widget.id, nextOptions, scope)
              }
            />
          </WidgetConfigProvider>
        </WidgetFrame>
      </WidgetErrorBoundary>
    )
  }

  const configFields = configTarget ? getWidgetConfigFields(configTarget.widget.type) : null
  const configScopeLabel =
    configTarget?.scope === 'base'
      ? 'BASE CONFIG'
      : activeWorkspace &&
          Array.isArray(activeWorkspace.widgets) &&
          activeWorkspace.widgets.some((entry) => entry.id === configTarget?.widget.id)
        ? `WORKSPACE ${(activeWorkspace.label || activeWorkspace.name).toUpperCase()}`
        : 'BASE CONFIG'
  const configPopover =
    configTarget && configFields ? (
      <WidgetConfigPopover
        key={`${configTarget.widget.id}:${configTarget.widget.type}`}
        widget={configTarget.widget}
        fields={configFields}
        scopeLabel={configScopeLabel}
        configPath={payload.path}
        onClose={() => setConfigTarget(null)}
        onSave={(nextOptions) =>
          persistWidgetOptions(configTarget.widget.id, nextOptions, configTarget.scope)
        }
      />
    ) : null

  if (detachedId) {
    const baseConfig = payload.config
    const widget = baseConfig.widgets.find((entry) => entry.id === detachedId)
    return (
      <ThemeProvider value={theme}>
        <InfoProvider value={info}>
          <ConfigProvider value={baseConfig}>
            <div className="detached-shell">
              <header className="detached-bar">
                <span>{widget ? WIDGETS[widget.type]?.title ?? widget.type : 'DETACHED'}</span>
                <button
                  type="button"
                  className="mini-button"
                  onClick={() => window.zshell.window.close()}
                >
                  CLOSE
                </button>
              </header>
              <div className="detached-body">
                {!widget ? (
                  <Empty>WIDGET "{detachedId}" NOT FOUND</Empty>
                ) : widget.type === 'terminal' ? (
                  <Empty>TERMINAL DETACH IS NOT SUPPORTED</Empty>
                ) : (
                  renderWidget(widget, 'base')
                )}
              </div>
            </div>
            {configPopover}
          </ConfigProvider>
        </InfoProvider>
      </ThemeProvider>
    )
  }

  const terminalWidgets = config.widgets.filter((widget) => widget.type === 'terminal')
  const widgets = focusMode ? terminalWidgets : config.widgets
  const columns = focusMode ? 1 : config.layout.columns
  const rows = focusMode ? Math.max(1, terminalWidgets.length) : config.layout.rows

  const gridStyle: CSSProperties = {
    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
    gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
    gap: config.layout.gap,
    padding: config.layout.padding
  }

  const showBoot =
    !bootDone &&
    !focusMode &&
    config.app.effects.boot &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const completeOnboarding = async (
    choices: OnboardingChoices
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!payload) return { ok: false, error: 'Config is not ready.' }
    const next = buildOnboardingConfig(payload.config, {
      interface: choices.interface,
      layoutId: choices.layoutId,
      sciFiTheme: choices.sciFiTheme
    })
    if (onboardingFresh) {
      next.workspaces = []
      next.incidents = []
    }
    try {
      const saved = await window.zshell.config.save(next)
      if (!saved.ok) {
        return {
          ok: false,
          error: saved.errors[0]?.message || 'Could not save the workspace config.'
        }
      }
      await window.zshell.app.completeOnboarding()
      setThemes(await window.zshell.themes.list())
      setPayload(saved.payload)
      setOnboardingFresh(false)
      setShowOnboarding(false)
      localStorage.setItem('zshell.introSeen', '1')
      setShowIntro(false)
      return { ok: true }
    } catch (reason) {
      return {
        ok: false,
        error: reason instanceof Error ? reason.message : 'Could not save the workspace config.'
      }
    }
  }

  if (showOnboarding && !showBoot) {
    return (
      <ThemeProvider value={theme}>
        <InfoProvider value={info}>
          <Onboarding
            config={payload.config}
            themes={themes}
            fresh={onboardingFresh}
            onComplete={completeOnboarding}
            onCancel={() => {
              setShowOnboarding(false)
              setOnboardingFresh(false)
            }}
          />
        </InfoProvider>
      </ThemeProvider>
    )
  }

  const selectWorkspace = (name: string | null): void => {
    void window.zshell.workspace.activate(name).then((next) => {
      setPayload(next)
      setWorkspaceOpen(false)
    })
  }

  return (
    <ThemeProvider value={theme}>
      <InfoProvider value={info}>
        <ConfigProvider value={config}>
          <div className={cx('app', focusMode && 'is-focus')}>
            <Topbar
              config={config}
              info={info}
              theme={theme}
              focusMode={focusMode}
              workspace={activeWorkspace}
              onOpenWorkspaces={() => setWorkspaceOpen(true)}
              onOpenSettings={() => {
                setSettingsTab('app')
                setSettingsOpen(true)
              }}
              onToggleFocus={() => setFocusMode((value) => !value)}
            />

            <IncidentMonitor rules={config.incidents} />

            {payload.warnings.length > 0 ? (
              <div
                className={cx('warning-bar', showWarnings && 'is-open')}
                onClick={() => setShowWarnings((value) => !value)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') setShowWarnings((value) => !value)
                }}
              >
                <span className="warning-count">
                  {payload.warnings.length} CONFIG WARNING{payload.warnings.length === 1 ? '' : 'S'}
                </span>
                <span className="warning-preview">
                  {payload.warnings[0].path}: {payload.warnings[0].message}
                </span>
                <span className="warning-toggle">{showWarnings ? 'HIDE' : 'DETAILS'}</span>
                {showWarnings ? (
                  <div className="warning-list">
                    {payload.warnings.map((warning, index) => (
                      <div className="warning-item" key={`${warning.path}-${index}`}>
                        <span className="mono">{warning.path}</span>
                        <span>{warning.message}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            <main className="grid" style={gridStyle}>
              {widgets.length === 0 ? (
                <Empty>NO TERMINAL WIDGET IN CONFIG</Empty>
              ) : (
                widgets.map((widget, index) => {
                  const slotStyle: CSSProperties = focusMode
                    ? { gridColumn: '1 / -1', gridRow: `${index + 1} / span 1` }
                    : {
                        gridColumn: `${widget.grid.col} / span ${widget.grid.w}`,
                        gridRow: `${widget.grid.row} / span ${widget.grid.h}`
                      }
                  const slotKey =
                    widget.type === 'terminal'
                      ? widget.id
                      : `${workspaceKey}:${widget.id}`
                  return (
                    <div className="slot" style={slotStyle} key={slotKey}>
                      {renderWidget(widget)}
                    </div>
                  )
                })
              )}
            </main>

            {showIntro && !focusMode ? (
              <FirstRunToast
                configPath={payload.path}
                home={info.home}
                onClose={() => {
                  localStorage.setItem('zshell.introSeen', '1')
                  setShowIntro(false)
                }}
              />
            ) : null}

            <div className="scanline-overlay" aria-hidden="true" />
            <div className="vignette" aria-hidden="true" />

            {workspaceWipe > 0 ? (
              <div className="workspace-wipe" key={workspaceWipe} aria-hidden="true" />
            ) : null}

            {workspaceOpen ? (
              <WorkspaceSwitcher
                workspaces={config.workspaces}
                manual={manualWorkspace}
                active={activeWorkspace}
                onSelect={selectWorkspace}
                onClose={() => setWorkspaceOpen(false)}
                onManage={() => {
                  setWorkspaceOpen(false)
                  setSettingsTab('workspaces')
                  setSettingsOpen(true)
                }}
              />
            ) : null}

            {settingsOpen ? (
              <SettingsPanel
                config={payload.config}
                themes={themes}
                path={payload.path}
                initialTab={settingsTab}
                onClose={() => setSettingsOpen(false)}
                onOpenOnboarding={() => {
                  setSettingsOpen(false)
                  setOnboardingFresh(false)
                  setShowOnboarding(true)
                }}
                onSaved={(next) => {
                  setPayload(next)
                  setSettingsOpen(false)
                }}
              />
            ) : null}

            {showBoot ? (
              <BootScreen
                info={info}
                config={config}
                configPath={payload.path}
                theme={theme}
                onDone={() => {
                  sessionStorage.setItem('zshell.booted', '1')
                  setBootDone(true)
                }}
              />
            ) : null}

            {payload.errors.length > 0 ? (
              <ConfigOverlay
                payload={payload}
                onReload={() => {
                  void window.zshell.config.reload().then(setPayload)
                }}
              />
            ) : null}

            {configPopover}
          </div>
        </ConfigProvider>
      </InfoProvider>
    </ThemeProvider>
  )
}

function ConfigOverlay({
  payload,
  onReload
}: {
  payload: ConfigPayload
  onReload: () => void
}): ReactElement {
  return (
    <div className="overlay" role="alert">
      <div className="overlay-panel">
        <div className="overlay-title">CONFIG FAULT</div>
        <p className="overlay-copy">
          ZShell is running the last valid configuration. Fix the file and reload.
        </p>
        <div className="overlay-path mono">{payload.path}</div>
        <div className="overlay-list">
          {payload.errors.map((error, index) => (
            <div className="overlay-item" key={`${error.path}-${index}`}>
              <span className="mono tone-danger">{error.path}</span>
              <span>{error.message}</span>
            </div>
          ))}
        </div>
        <div className="overlay-actions">
          <button type="button" className="mini-button" onClick={() => void window.zshell.config.open()}>
            OPEN CONFIG
          </button>
          <button type="button" className="mini-button" onClick={onReload}>
            RELOAD
          </button>
        </div>
      </div>
    </div>
  )
}
