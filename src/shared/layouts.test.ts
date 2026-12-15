import { describe, expect, it } from 'vitest'
import {
  LAYOUT_PRESETS,
  buildOnboardingConfig,
  getLayoutPreset,
  matchLayoutPreset
} from './layouts'
import { parseConfig } from './schema'
import classicTheme from '../../themes/classic.json'

describe('layout presets', () => {
  it('ships four valid onboarding layouts with a terminal widget', () => {
    expect(LAYOUT_PRESETS.map((preset) => preset.id)).toEqual([
      'programming',
      'networking',
      'monitoring',
      'minimal'
    ])
    for (const preset of LAYOUT_PRESETS) {
      const parsed = parseConfig({
        widgets: preset.widgets,
        layout: preset.layout
      })
      expect(parsed.errors, preset.id).toEqual([])
      expect(parsed.warnings, preset.id).toEqual([])
      expect(parsed.config?.widgets.some((widget) => widget.type === 'terminal')).toBe(true)
      expect(preset.widgets.some((widget) => widget.id === 'term')).toBe(true)
    }
  })

  it('matches an existing widget list to a layout preset', () => {
    const programming = getLayoutPreset('programming')
    expect(matchLayoutPreset(programming.widgets)).toBe('programming')
    expect(matchLayoutPreset(programming.widgets.slice(0, 2))).toBeNull()
  })

  it('builds a classic workspace config from the base config', () => {
    const parsed = parseConfig({
      widgets: [{ id: 'term', type: 'terminal', grid: { col: 1, row: 1, w: 6, h: 6 } }]
    })
    const base = parsed.config!
    const next = buildOnboardingConfig(base, {
      interface: 'classic',
      layoutId: 'networking'
    })
    expect(next.app.theme).toBe('classic')
    expect(next.app.effects).toEqual(base.app.effects)
    expect(next.widgets.map((widget) => widget.id)).toEqual(
      getLayoutPreset('networking').widgets.map((widget) => widget.id)
    )
    expect(next.widgets).not.toBe(base.widgets)
    expect(next.terminal).toBe(base.terminal)
  })

  it('builds a sci-fi workspace config with the selected theme', () => {
    const parsed = parseConfig({
      widgets: [{ id: 'term', type: 'terminal', grid: { col: 1, row: 1, w: 6, h: 6 } }]
    })
    const next = buildOnboardingConfig(parsed.config!, {
      interface: 'sci-fi',
      layoutId: 'minimal',
      sciFiTheme: 'blade'
    })
    expect(next.app.theme).toBe('blade')
    expect(next.app.effects).toEqual(parsed.config!.app.effects)
    expect(next.widgets.map((widget) => widget.id)).toEqual(['clock', 'term'])
  })

  it('keeps existing effect settings when switching to the classic interface', () => {
    const parsed = parseConfig({
      app: { effects: { glow: 0.85, scanlines: true, boot: true } },
      widgets: [{ id: 'term', type: 'terminal', grid: { col: 1, row: 1, w: 6, h: 6 } }]
    })
    const next = buildOnboardingConfig(parsed.config!, {
      interface: 'classic',
      layoutId: 'minimal'
    })
    expect(next.app.theme).toBe('classic')
    expect(next.app.effects).toEqual({ glow: 0.85, scanlines: true, boot: true })
  })

  it('defines the classic theme with the classic variant', () => {
    expect(classicTheme.name).toBe('classic')
    expect(classicTheme.variant).toBe('classic')
    expect(classicTheme.effects.scanlines).toBe(0)
    expect(classicTheme.terminal.palette).toHaveLength(16)
  })
})
