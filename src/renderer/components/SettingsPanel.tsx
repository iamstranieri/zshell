import { useCallback, useEffect, useState, type ReactElement } from 'react'
import type {
  AppConfig,
  ConfigIssue,
  ConfigPayload,
  IncidentRule,
  Theme,
  WidgetInstance
} from '../../shared/types'
import { parseConfig, validateIncidents } from '../../shared/schema'
import { stripRuntimeConfig } from '../../shared/config-clean'
import { createWorkspace, duplicateWorkspace } from '../../shared/workspaces'
import { cx } from './ui'
import {
  CsvField,
  JsonArea,
  LinesArea,
  NumberInput,
  Select,
  SettingsField,
  TextInput,
  Toggle
} from './settings/controls'
import { WidgetsSection } from './settings/WidgetsSection'
import { WorkspacesSection } from './settings/WorkspacesSection'

const TABS = [
  ['app', 'APP'],
  ['topbar', 'TOPBAR'],
  ['layout', 'LAYOUT'],
  ['terminal', 'TERMINAL'],
  ['widgets', 'WIDGETS'],
  ['workspaces', 'WORKSPACES'],
  ['incidents', 'INCIDENTS']
] as const

export type SettingsTab = (typeof TABS)[number][0]

export function SettingsPanel({
  config,
  themes,
  path,
  initialTab,
  onClose,
  onOpenOnboarding,
  onSaved
}: {
  config: AppConfig
  themes: Theme[]
  path: string
  initialTab: SettingsTab
  onClose: () => void
  onOpenOnboarding?: () => void
  onSaved: (payload: ConfigPayload) => void
}): ReactElement {
  const [draft, setDraft] = useState<AppConfig>(() => structuredClone(config))
  const [tab, setTab] = useState<SettingsTab>(initialTab)
  const [revision, setRevision] = useState(0)
  const [widgetScope, setWidgetScope] = useState<number | null>(null)
  const [widgetsValid, setWidgetsValid] = useState(true)
  const [incidentsValid, setIncidentsValid] = useState(true)
  const [errors, setErrors] = useState<ConfigIssue[]>([])
  const [saving, setSaving] = useState(false)

  const dirty = JSON.stringify(draft) !== JSON.stringify(config)

  const requestClose = useCallback(() => {
    if (dirty && !window.confirm('Discard unsaved settings?')) return
    onClose()
  }, [dirty, onClose])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      requestClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [requestClose])

  useEffect(() => {
    if (widgetScope !== null && widgetScope >= draft.workspaces.length) setWidgetScope(null)
  }, [draft.workspaces.length, widgetScope])

  const patchApp = (value: Partial<AppConfig['app']>): void =>
    setDraft((current) => ({ ...current, app: { ...current.app, ...value } }))

  const patchEffects = (value: Partial<AppConfig['app']['effects']>): void =>
    setDraft((current) => ({
      ...current,
      app: { ...current.app, effects: { ...current.app.effects, ...value } }
    }))

  const patchTerminal = (value: Partial<AppConfig['terminal']>): void =>
    setDraft((current) => ({ ...current, terminal: { ...current.terminal, ...value } }))

  const setWorkspaceWidgets = (index: number, widgets: WidgetInstance[] | undefined): void => {
    setDraft((current) => ({
      ...current,
      workspaces: current.workspaces.map((workspace, currentIndex) =>
        currentIndex === index ? { ...workspace, widgets } : workspace
      )
    }))
  }

  const addWorkspace = (): void => {
    setDraft((current) => ({
      ...current,
      workspaces: [...current.workspaces, createWorkspace(current, current.workspaces)]
    }))
  }

  const duplicateWorkspaceAt = (index: number): void => {
    setDraft((current) => {
      const source = current.workspaces[index]
      if (!source) return current
      const copy = duplicateWorkspace(source, current.workspaces)
      return {
        ...current,
        workspaces: [
          ...current.workspaces.slice(0, index + 1),
          copy,
          ...current.workspaces.slice(index + 1)
        ]
      }
    })
    setWidgetScope((current) => (current !== null && current > index ? current + 1 : current))
  }

  const reset = (): void => {
    setDraft(structuredClone(config))
    setRevision((value) => value + 1)
    setWidgetScope(null)
    setErrors([])
    setWidgetsValid(true)
    setIncidentsValid(true)
  }

  const save = async (): Promise<void> => {
    if (!dirty) return
    if (!widgetsValid) {
      setTab('widgets')
      setErrors([
        {
          path: 'settings',
          message: 'Fix the invalid widget options JSON before saving.'
        }
      ])
      return
    }
    if (!incidentsValid) {
      setTab('incidents')
      setErrors([
        {
          path: 'settings',
          message: 'Fix the invalid incidents JSON before saving.'
        }
      ])
      return
    }

    const parsed = parseConfig(stripRuntimeConfig(draft))
    const blocking = parsed.warnings.filter(
      (warning) => warning.path.startsWith('workspaces.') || warning.path.startsWith('incidents.')
    )
    if (!parsed.config || parsed.errors.length > 0 || blocking.length > 0) {
      setErrors([...parsed.errors, ...blocking])
      return
    }

    setSaving(true)
    setErrors([])
    try {
      const result = await window.zshell.config.save(parsed.config)
      if (!result.ok) {
        setErrors(result.errors)
        return
      }
      onSaved(result.payload)
    } catch (error) {
      setErrors([
        {
          path: '(save)',
          message: error instanceof Error ? error.message : 'Cannot save config'
        }
      ])
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!event.metaKey || event.key.toLowerCase() !== 's') return
      event.preventDefault()
      void save()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [save])

  const workspace = widgetScope !== null ? draft.workspaces[widgetScope] : null
  const editorLayout = workspace?.layout ?? draft.layout
  const editorWidgets = workspace ? workspace.widgets ?? [] : draft.widgets
  const onWidgetsValidity = useCallback((valid: boolean) => setWidgetsValid(valid), [])
  const incidentIssues = (value: unknown): string | null => {
    const issues = validateIncidents(value)
    if (issues.length === 0) return null
    return `${issues[0].path}: ${issues[0].message}`
  }

  return (
    <div className="settings-overlay" role="dialog" aria-modal="true" aria-label="Settings">
      <div className="settings-panel">
        <header className="settings-head">
          <div>
            <div className="settings-kicker">CONFIGURATION</div>
            <div className="settings-sub">
              Validated with the same schema as the JSON file. Save rewrites the active config.
            </div>
          </div>
          <div className="settings-head-actions">
            <span className={dirty ? 'settings-dirty' : 'settings-note'}>
              {dirty ? 'UNSAVED' : 'SAVED'}
            </span>
            <button type="button" className="mini-button" onClick={requestClose}>
              CLOSE
            </button>
          </div>
        </header>

        <nav className="settings-tabs" aria-label="Settings sections">
          {TABS.map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={cx('settings-tab', tab === value && 'is-active')}
              aria-pressed={tab === value}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="settings-body" key={revision}>
          {tab === 'app' ? (
            <div className="settings-section">
              <div className="settings-grid">
                <SettingsField label="THEME">
                  <Select
                    value={draft.app.theme}
                    onChange={(value) => patchApp({ theme: value })}
                  >
                    {themes.map((theme) => (
                      <option value={theme.name} key={theme.name}>
                        {theme.label}
                      </option>
                    ))}
                    {themes.every((theme) => theme.name !== draft.app.theme) ? (
                      <option value={draft.app.theme}>
                        {draft.app.theme.toUpperCase()} (MISSING)
                      </option>
                    ) : null}
                  </Select>
                </SettingsField>
                <SettingsField label="FONT SCALE" hint="0.75 to 1.5">
                  <NumberInput
                    value={draft.app.fontScale}
                    min={0.75}
                    max={1.5}
                    step={0.05}
                    onChange={(value) => patchApp({ fontScale: value })}
                  />
                </SettingsField>
              </div>

              <div className="settings-grid">
                <SettingsField label="GLOW" hint="0 to 1">
                  <NumberInput
                    value={draft.app.effects.glow}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(value) => patchEffects({ glow: value })}
                  />
                </SettingsField>
                <div className="settings-checks">
                  <Toggle
                    label="SCANLINES"
                    checked={draft.app.effects.scanlines}
                    onChange={(value) => patchEffects({ scanlines: value })}
                  />
                  <Toggle
                    label="BOOT ANIMATION"
                    checked={draft.app.effects.boot}
                    onChange={(value) => patchEffects({ boot: value })}
                  />
                  <Toggle
                    label="PAUSE WHEN HIDDEN"
                    checked={draft.app.pauseWhenHidden}
                    onChange={(value) => patchApp({ pauseWhenHidden: value })}
                  />
                </div>
              </div>

              <div className="settings-grid settings-grid-4">
                <SettingsField label="WINDOW WIDTH">
                  <NumberInput
                    value={draft.app.window.width}
                    min={900}
                    max={8000}
                    onChange={(value) =>
                      patchApp({ window: { ...draft.app.window, width: value } })
                    }
                  />
                </SettingsField>
                <SettingsField label="WINDOW HEIGHT">
                  <NumberInput
                    value={draft.app.window.height}
                    min={600}
                    max={8000}
                    onChange={(value) =>
                      patchApp({ window: { ...draft.app.window, height: value } })
                    }
                  />
                </SettingsField>
                <div className="settings-checks">
                  <Toggle
                    label="FULLSCREEN"
                    checked={draft.app.window.fullscreen}
                    onChange={(value) =>
                      patchApp({ window: { ...draft.app.window, fullscreen: value } })
                    }
                  />
                </div>
              </div>
              <div className="settings-hint">
                Window size applies on next launch. Theme, topbar and effects apply after save.
              </div>
              {onOpenOnboarding ? (
                <div className="settings-card-row">
                  <span className="settings-label">SETUP</span>
                  <span className="settings-hint">
                    Re-run the first-run wizard to pick an interface and layout preset again.
                    Existing workspaces are kept.
                  </span>
                  <span className="settings-spacer" />
                  <button
                    type="button"
                    className="mini-button"
                    onClick={() => {
                      if (dirty && !window.confirm('Discard unsaved settings?')) return
                      onOpenOnboarding()
                    }}
                  >
                    SETUP WIZARD
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'topbar' ? (
            <div className="settings-section">
              <div className="settings-grid">
                <SettingsField label="BRAND">
                  <TextInput
                    value={draft.app.topbar.brand}
                    maxLength={40}
                    onChange={(value) =>
                      patchApp({ topbar: { ...draft.app.topbar, brand: value } })
                    }
                  />
                </SettingsField>
                <SettingsField
                  label="SEGMENTS"
                  hint="Comma separated. host, uptime, wifi, battery, clock, cpu, user, theme."
                >
                  <CsvField
                    value={draft.app.topbar.segments}
                    placeholder="host, uptime, wifi, battery, clock"
                    onChange={(value) =>
                      patchApp({ topbar: { ...draft.app.topbar, segments: value } })
                    }
                  />
                </SettingsField>
              </div>
              <div className="settings-note">
                Unknown segment names render as --. Reorder by changing the order in the list.
              </div>
            </div>
          ) : null}

          {tab === 'layout' ? (
            <div className="settings-section">
              <div className="settings-grid settings-grid-4">
                <SettingsField label="COLUMNS">
                  <NumberInput
                    value={draft.layout.columns}
                    min={1}
                    max={48}
                    onChange={(value) =>
                      setDraft((current) => ({
                        ...current,
                        layout: { ...current.layout, columns: value }
                      }))
                    }
                  />
                </SettingsField>
                <SettingsField label="ROWS">
                  <NumberInput
                    value={draft.layout.rows}
                    min={1}
                    max={48}
                    onChange={(value) =>
                      setDraft((current) => ({
                        ...current,
                        layout: { ...current.layout, rows: value }
                      }))
                    }
                  />
                </SettingsField>
                <SettingsField label="GAP">
                  <NumberInput
                    value={draft.layout.gap}
                    min={0}
                    max={48}
                    onChange={(value) =>
                      setDraft((current) => ({
                        ...current,
                        layout: { ...current.layout, gap: value }
                      }))
                    }
                  />
                </SettingsField>
                <SettingsField label="PADDING">
                  <NumberInput
                    value={draft.layout.padding}
                    min={0}
                    max={48}
                    onChange={(value) =>
                      setDraft((current) => ({
                        ...current,
                        layout: { ...current.layout, padding: value }
                      }))
                    }
                  />
                </SettingsField>
              </div>
              <div className="settings-hint">
                The grid is {draft.layout.columns} columns by {draft.layout.rows} rows. Widget
                positions use 1-based cells.
              </div>
            </div>
          ) : null}

          {tab === 'terminal' ? (
            <div className="settings-section">
              <div className="settings-grid">
                <SettingsField label="SHELL">
                  <TextInput
                    value={draft.terminal.shell}
                    mono
                    onChange={(value) => patchTerminal({ shell: value })}
                  />
                </SettingsField>
                <SettingsField label="START CWD">
                  <TextInput
                    value={draft.terminal.cwd}
                    mono
                    onChange={(value) => patchTerminal({ cwd: value })}
                  />
                </SettingsField>
                <SettingsField label="FONT FAMILY">
                  <TextInput
                    value={draft.terminal.fontFamily}
                    onChange={(value) => patchTerminal({ fontFamily: value })}
                  />
                </SettingsField>
                <SettingsField label="FONT SIZE">
                  <NumberInput
                    value={draft.terminal.fontSize}
                    min={8}
                    max={32}
                    onChange={(value) => patchTerminal({ fontSize: value })}
                  />
                </SettingsField>
                <SettingsField label="LINE HEIGHT">
                  <NumberInput
                    value={draft.terminal.lineHeight}
                    min={0.9}
                    max={2}
                    step={0.05}
                    onChange={(value) => patchTerminal({ lineHeight: value })}
                  />
                </SettingsField>
                <SettingsField label="SCROLLBACK">
                  <NumberInput
                    value={draft.terminal.scrollback}
                    min={1000}
                    max={200000}
                    step={1000}
                    onChange={(value) => patchTerminal({ scrollback: value })}
                  />
                </SettingsField>
                <SettingsField label="CURSOR">
                  <Select
                    value={draft.terminal.cursorStyle}
                    onChange={(value) =>
                      patchTerminal({ cursorStyle: value as typeof draft.terminal.cursorStyle })
                    }
                  >
                    <option value="block">Block</option>
                    <option value="underline">Underline</option>
                    <option value="bar">Bar</option>
                  </Select>
                </SettingsField>
                <SettingsField label="RENDERER">
                  <Select
                    value={draft.terminal.renderer}
                    onChange={(value) =>
                      patchTerminal({ renderer: value as typeof draft.terminal.renderer })
                    }
                  >
                    <option value="webgl">WebGL</option>
                    <option value="canvas">Canvas</option>
                    <option value="dom">DOM</option>
                  </Select>
                </SettingsField>
                <SettingsField label="ARGS" hint="One argument per line. Applied to new tabs.">
                  <LinesArea
                    value={draft.terminal.args}
                    rows={3}
                    onChange={(value) => patchTerminal({ args: value })}
                  />
                </SettingsField>
              </div>
              <div className="settings-checks">
                <Toggle
                  label="CURSOR BLINK"
                  checked={draft.terminal.cursorBlink}
                  onChange={(value) => patchTerminal({ cursorBlink: value })}
                />
                <Toggle
                  label="OPTION AS META"
                  checked={draft.terminal.macOptionIsMeta}
                  onChange={(value) => patchTerminal({ macOptionIsMeta: value })}
                />
                <Toggle
                  label="SHELL INTEGRATION"
                  checked={draft.terminal.shellIntegration}
                  onChange={(value) => patchTerminal({ shellIntegration: value })}
                />
              </div>
              <div className="settings-hint">
                Terminal changes apply to new tabs. The current session keeps its settings.
              </div>
            </div>
          ) : null}

          <div className={cx('settings-tab-panel', tab !== 'widgets' && 'settings-hidden')}>
            <div className="settings-section">
              <div className="settings-target">
                <span className="settings-label">TARGET</span>
                <Select
                  value={widgetScope === null ? 'base' : String(widgetScope)}
                  onChange={(value) => setWidgetScope(value === 'base' ? null : Number(value))}
                >
                  <option value="base">BASE CONFIG</option>
                  {draft.workspaces.map((entry, index) => (
                    <option value={String(index)} key={`${entry.name}-${index}`}>
                      {entry.label || entry.name}
                    </option>
                  ))}
                </Select>
                <span className="settings-note">
                  {workspace ? `${workspace.label || workspace.name} WIDGETS` : 'BASE WIDGETS'}
                </span>
              </div>

              {workspace && !workspace.widgets ? (
                <div className="settings-empty">
                  <div>THIS WORKSPACE INHERITS THE BASE WIDGETS.</div>
                  <button
                    type="button"
                    className="mini-button"
                    onClick={() => {
                      const index = widgetScope as number
                      setDraft((current) => ({
                        ...current,
                        workspaces: current.workspaces.map((entry, currentIndex) =>
                          currentIndex === index
                            ? {
                                ...entry,
                                widgets: structuredClone(current.widgets),
                                layout: entry.layout ?? structuredClone(current.layout)
                              }
                            : entry
                        )
                      }))
                    }}
                  >
                    COPY BASE WIDGETS
                  </button>
                </div>
              ) : (
                <WidgetsSection
                  key={`${widgetScope ?? 'base'}-${revision}`}
                  widgets={editorWidgets}
                  layout={editorLayout}
                  revision={revision}
                  onChange={(widgets) => {
                    if (workspace) setWorkspaceWidgets(widgetScope as number, widgets)
                    else setDraft((current) => ({ ...current, widgets }))
                  }}
                  onValidityChange={onWidgetsValidity}
                />
              )}
            </div>
          </div>

          {tab === 'workspaces' ? (
            <WorkspacesSection
              key={revision}
              workspaces={draft.workspaces}
              themes={themes}
              baseWidgets={draft.widgets}
              baseLayout={draft.layout}
              baseEffects={draft.app.effects}
              baseTheme={draft.app.theme}
              revision={revision}
              onChange={(workspaces) => setDraft((current) => ({ ...current, workspaces }))}
              onAdd={addWorkspace}
              onDuplicate={duplicateWorkspaceAt}
              onEditWidgets={(index) => {
                setWidgetScope(index)
                setTab('widgets')
              }}
              onDeleted={(index) => {
                setWidgetScope((current) => {
                  if (current === null) return null
                  if (current === index) return null
                  return current > index ? current - 1 : current
                })
              }}
            />
          ) : null}

          <div className={cx('settings-tab-panel', tab !== 'incidents' && 'settings-hidden')}>
            <div className="settings-section">
              <JsonArea
                value={draft.incidents}
                rows={20}
                validate={incidentIssues}
                onChange={(value) =>
                  setDraft((current) => ({ ...current, incidents: value as IncidentRule[] }))
                }
                onError={(message) => setIncidentsValid(!message)}
                hint="Array of incident rules. Evaluated locally against sampled metrics, probes and processes."
              />
            </div>
          </div>
        </div>

        {errors.length > 0 ? (
          <div className="settings-errors">
            {errors.map((error, index) => (
              <div className="settings-error-item" key={`${error.path}-${index}`}>
                <span className="mono tone-danger">{error.path}</span>
                <span>{error.message}</span>
              </div>
            ))}
          </div>
        ) : null}

        <footer className="settings-foot">
          <span className="settings-path mono" title={path}>
            {path}
          </span>
          <div className="settings-actions">
            <button
              type="button"
              className="mini-button"
              onClick={() => void window.zshell.config.open()}
            >
              OPEN JSON
            </button>
            <button type="button" className="mini-button" onClick={reset} disabled={!dirty}>
              REVERT
            </button>
            <button
              type="button"
              className="mini-button settings-save"
              onClick={() => void save()}
              disabled={saving || !dirty}
            >
              {saving ? 'SAVING' : 'SAVE'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
