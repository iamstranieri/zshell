import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { AppConfig, Theme } from '../../shared/types'
import {
  LAYOUT_PRESETS,
  matchLayoutPreset,
  type InterfaceChoice,
  type LayoutPreset,
  type LayoutPresetId
} from '../../shared/layouts'
import { applyTheme } from '../theme'
import { cx } from './ui'

export type OnboardingChoices = {
  interface: InterfaceChoice
  layoutId: LayoutPresetId
  sciFiTheme: string
}

type SaveResult = {
  ok: boolean
  error?: string
}

export function Onboarding({
  config,
  themes,
  fresh,
  onComplete,
  onCancel
}: {
  config: AppConfig
  themes: Theme[]
  fresh: boolean
  onComplete: (choices: OnboardingChoices) => Promise<SaveResult>
  onCancel: () => void
}): ReactElement {
  const panelRef = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState<0 | 1>(0)
  const initialInterface: InterfaceChoice =
    config.app.theme === 'classic' ? 'classic' : 'sci-fi'
  const initialSciFi =
    config.app.theme !== 'classic' &&
    themes.some((theme) => theme.name === config.app.theme)
      ? config.app.theme
      : 'tron'
  const [interfaceChoice, setInterfaceChoice] =
    useState<InterfaceChoice>(initialInterface)
  const [sciFiTheme] = useState(initialSciFi)
  const [layoutId, setLayoutId] = useState<LayoutPresetId>(
    () => matchLayoutPreset(config.widgets) ?? 'programming'
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    panelRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || saving) return
      event.preventDefault()
      onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel, saving])

  useEffect(() => {
    const activeThemeName =
      interfaceChoice === 'classic' ? 'classic' : sciFiTheme
    const theme =
      themes.find((entry) => entry.name === activeThemeName) ??
      themes.find((entry) => entry.name === 'tron') ??
      themes[0]
    if (!theme) return
    const classic = interfaceChoice === 'classic'
    applyTheme(theme, {
      glow: classic ? 0 : config.app.effects.glow > 0 ? config.app.effects.glow : 0.55,
      scanlines: classic ? false : true,
      fontScale: config.app.fontScale
    })
  }, [config.app.effects.glow, config.app.fontScale, interfaceChoice, sciFiTheme, themes])

  const sciFiLabel =
    themes.find((theme) => theme.name === sciFiTheme)?.label ?? 'Tron'

  const finish = async (): Promise<void> => {
    if (saving) return
    setSaving(true)
    setError('')
    const result = await onComplete({ interface: interfaceChoice, layoutId, sciFiTheme })
    if (!result.ok) {
      setError(result.error || 'Could not save setup.')
      setSaving(false)
    }
  }

  return (
    <div className="onboarding-root">
      <div
        ref={panelRef}
        className="onboarding-panel"
        role="dialog"
        aria-modal="true"
        aria-label="ZShell setup"
        tabIndex={-1}
      >
        <header className="onboarding-head">
          <div className="onboarding-brand">
            <span className="onboarding-mark" aria-hidden="true">
              Z
            </span>
            <span className="onboarding-brand-name">ZSHELL</span>
            <span className="onboarding-fresh">{fresh ? 'FIRST RUN SETUP' : 'SETUP WIZARD'}</span>
          </div>
          <div className="onboarding-head-right">
            <div className="onboarding-steps" aria-label="Setup progress">
              <button
                type="button"
                className={cx('onboarding-step', step === 0 && 'is-active', step > 0 && 'is-done')}
                aria-current={step === 0 ? 'step' : undefined}
                onClick={() => setStep(0)}
              >
                <span>1</span>
                Interface
              </button>
              <span className="onboarding-step-line" aria-hidden="true" />
              <button
                type="button"
                className={cx('onboarding-step', step === 1 && 'is-active')}
                aria-current={step === 1 ? 'step' : undefined}
                onClick={() => {
                  if (step === 1) return
                  setStep(1)
                }}
              >
                <span>2</span>
                Layout
              </button>
            </div>
            <button
              type="button"
              className="onboarding-close"
              aria-label="Close setup"
              disabled={saving}
              onClick={onCancel}
            >
              Close
            </button>
          </div>
        </header>

        {step === 0 ? (
          <div className="onboarding-body">
            <div className="onboarding-heading">
              <h1>Choose your interface</h1>
              <p>
                Pick the look that fits how you work. You can switch themes and effects anytime
                in Settings.
              </p>
            </div>

            <div className="onboarding-grid onboarding-grid-2">
              <button
                type="button"
                className={cx(
                  'onboarding-choice',
                  interfaceChoice === 'sci-fi' && 'is-selected'
                )}
                aria-pressed={interfaceChoice === 'sci-fi'}
                onClick={() => setInterfaceChoice('sci-fi')}
              >
                <InterfacePreview variant="sci-fi" />
                <span className="onboarding-choice-head">
                  <span className="onboarding-choice-title">Sci-fi interface</span>
                  <span className="onboarding-choice-tag">SCI-FI CONSOLE</span>
                </span>
                <span className="onboarding-choice-copy">
                  Neon grid, scanlines and glow with a sci-fi console palette. The
                  terminal-first look ZShell started with.
                </span>
                <span className="onboarding-choice-meta">Theme: {sciFiLabel}</span>
              </button>

              <button
                type="button"
                className={cx(
                  'onboarding-choice',
                  interfaceChoice === 'classic' && 'is-selected'
                )}
                aria-pressed={interfaceChoice === 'classic'}
                onClick={() => setInterfaceChoice('classic')}
              >
                <InterfacePreview variant="classic" />
                <span className="onboarding-choice-head">
                  <span className="onboarding-choice-title">Classic interface</span>
                  <span className="onboarding-choice-tag">CLEAN WORKSPACE</span>
                </span>
                <span className="onboarding-choice-copy">
                  Clean dark panels, rounded cards and system typography. A familiar SSH
                  workspace without the sci-fi chrome.
                </span>
                <span className="onboarding-choice-meta">Theme: Classic</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="onboarding-body">
            <div className="onboarding-heading">
              <h1>Pick your starting layout</h1>
              <p>
                We will build this preset into your default workspace. Every widget, position
                and option stays editable later.
              </p>
            </div>

            <div className="onboarding-grid onboarding-grid-2 onboarding-layouts">
              {LAYOUT_PRESETS.map((preset) => (
                <LayoutChoice
                  key={preset.id}
                  preset={preset}
                  selected={layoutId === preset.id}
                  onSelect={() => setLayoutId(preset.id)}
                />
              ))}
            </div>
          </div>
        )}

        {error ? (
          <div className="onboarding-error" role="alert">
            {error}
          </div>
        ) : null}

        <footer className="onboarding-foot">
          <button
            type="button"
            className="onboarding-button"
            disabled={step === 0 || saving}
            onClick={() => setStep(0)}
          >
            Back
          </button>
          <span className="onboarding-foot-note" aria-live="polite">
            {saving
              ? 'Building your workspace...'
              : 'Interface, layout and widgets can be changed later in Settings.'}
          </span>
          {step === 0 ? (
            <button
              type="button"
              className="onboarding-button is-primary"
              onClick={() => setStep(1)}
            >
              Continue
            </button>
          ) : (
            <button
              type="button"
              className="onboarding-button is-primary"
              disabled={saving}
              aria-busy={saving}
              onClick={() => void finish()}
            >
              {saving ? 'Building workspace...' : 'Build workspace'}
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}

function InterfacePreview({ variant }: { variant: InterfaceChoice }): ReactElement {
  if (variant === 'sci-fi') {
    return (
      <span className="onboarding-preview preview-scifi" aria-hidden="true">
        <span className="preview-scifi-top">
          <i />
          <i />
          <i />
        </span>
        <span className="preview-scifi-body">
          <span className="preview-scifi-side">
            <i />
            <i />
            <i />
          </span>
          <span className="preview-scifi-term">
            <b />
            <b />
            <b />
            <em />
          </span>
          <span className="preview-scifi-panel">
            <i />
            <i />
          </span>
        </span>
      </span>
    )
  }

  return (
    <span className="onboarding-preview preview-classic" aria-hidden="true">
      <span className="preview-classic-side">
        <i className="is-logo" />
        <i />
        <i />
        <i />
        <i />
      </span>
      <span className="preview-classic-main">
        <span className="preview-classic-bar">
          <i />
          <i />
        </span>
        <span className="preview-classic-tiles">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="preview-classic-term">
          <b />
          <b />
          <b />
        </span>
      </span>
    </span>
  )
}

function LayoutChoice({
  preset,
  selected,
  onSelect
}: {
  preset: LayoutPreset
  selected: boolean
  onSelect: () => void
}): ReactElement {
  const types = preset.widgets.map((widget) => widget.type)
  const summary = types.join(' / ')
  return (
    <button
      type="button"
      className={cx('onboarding-choice onboarding-layout-choice', selected && 'is-selected')}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <LayoutPreview preset={preset} />
      <span className="onboarding-choice-head">
        <span className="onboarding-choice-title">{preset.label}</span>
        <span className="onboarding-choice-tag">
          {preset.widgets.length} WIDGETS
        </span>
      </span>
      <span className="onboarding-choice-copy">{preset.description}</span>
      <span className="onboarding-layout-widgets">{summary}</span>
    </button>
  )
}

function LayoutPreview({ preset }: { preset: LayoutPreset }): ReactElement {
  const { columns, rows } = preset.layout
  return (
    <span
      className="onboarding-layout-preview"
      aria-hidden="true"
      style={{
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`
      }}
    >
      {preset.widgets.map((widget) => (
        <span
          key={widget.id}
          className={cx(
            'onboarding-layout-block',
            widget.type === 'terminal' && 'is-terminal',
            widget.type === 'vault' && 'is-vault'
          )}
          style={{
            gridColumn: `${widget.grid.col} / span ${widget.grid.w}`,
            gridRow: `${widget.grid.row} / span ${widget.grid.h}`
          }}
        >
          {widget.grid.w >= 3 && widget.grid.h >= 2 ? widget.type : ''}
        </span>
      ))}
    </span>
  )
}
