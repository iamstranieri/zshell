import { describe, expect, it } from 'vitest'
import { mergeConfig, parseConfig } from './schema'
import { WIDGET_LIST } from './widget-defs'
import tronPreset from '../../presets/tron.json'
import exampleConfig from '../../config.example.json'

function base() {
  return {
    widgets: [
      {
        id: 'clock',
        type: 'clock',
        grid: { col: 1, row: 1, w: 2, h: 1 }
      }
    ]
  }
}

describe('config parsing', () => {
  it('applies defaults', () => {
    const result = parseConfig(base())
    expect(result.errors).toEqual([])
    expect(result.config).not.toBeNull()
    const config = result.config!
    expect(config.app.theme).toBe('tron')
    expect(config.terminal.shell).toBe('/bin/zsh')
    expect(config.terminal.shellIntegration).toBe(true)
    expect(config.layout.columns).toBe(12)
    const clock = config.widgets[0]
    expect(clock.options.seconds).toBe(true)
    expect(clock.options.format24).toBe(true)
  })

  it('parses the shipped tron preset without errors or warnings', () => {
    const result = parseConfig(tronPreset)
    expect(result.errors).toEqual([])
    expect(result.warnings).toEqual([])
    expect(result.config?.widgets.length).toBe(tronPreset.widgets.length)
  })

  it('parses the example config with workspaces and incidents', () => {
    const result = parseConfig(exampleConfig)
    expect(result.errors).toEqual([])
    expect(result.warnings).toEqual([])
    expect(result.config?.workspaces).toHaveLength(2)
    expect(result.config?.incidents).toHaveLength(3)
    expect(result.config?.workspaces[0].widgets).toHaveLength(11)
    expect(result.config?.workspaces[1].theme).toBe('ghost')
  })

  it('accepts a CPU interval', () => {
    const result = parseConfig({
      widgets: [
        {
          type: 'cpu',
          grid: { col: 1, row: 1, w: 3, h: 2 },
          options: { interval: 1500, perCore: false }
        }
      ]
    })
    expect(result.errors).toEqual([])
    expect(result.warnings).toEqual([])
    expect(result.config?.widgets[0].options.interval).toBe(1500)
    expect(result.config?.widgets[0].options.perCore).toBe(false)
  })

  it('keeps an unknown widget type as a warning with an issue card', () => {
    const result = parseConfig({
      widgets: [
        {
          type: 'does-not-exist',
          grid: { col: 1, row: 1, w: 2, h: 1 }
        }
      ]
    })
    expect(result.errors).toEqual([])
    expect(result.warnings.length).toBe(1)
    expect(result.config?.widgets[0].issue).toMatch(/Unknown widget type/)
  })

  it('degrades invalid options to defaults with a warning', () => {
    const result = parseConfig({
      widgets: [
        {
          type: 'cpu',
          grid: { col: 1, row: 1, w: 3, h: 2 },
          options: { perCore: 'yes', surprise: true }
        }
      ]
    })
    expect(result.errors).toEqual([])
    expect(result.warnings.length).toBeGreaterThan(0)
    expect(result.config?.widgets[0].issue).toMatch(/Invalid options/)
    expect(result.config?.widgets[0].options.perCore).toBe(true)
  })

  it('rejects overlapping widgets', () => {
    const result = parseConfig({
      widgets: [
        { id: 'a', type: 'clock', grid: { col: 1, row: 1, w: 2, h: 2 } },
        { id: 'b', type: 'cpu', grid: { col: 2, row: 2, w: 2, h: 2 } }
      ]
    })
    expect(result.config).toBeNull()
    expect(result.errors[0].message).toMatch(/overlaps/)
  })

  it('rejects widgets outside the grid', () => {
    const result = parseConfig({
      widgets: [{ id: 'a', type: 'clock', grid: { col: 12, row: 8, w: 2, h: 1 } }]
    })
    expect(result.config).toBeNull()
    expect(result.errors[0].message).toMatch(/outside/)
  })

  it('rejects duplicate ids', () => {
    const result = parseConfig({
      widgets: [
        { id: 'same', type: 'clock', grid: { col: 1, row: 1, w: 1, h: 1 } },
        { id: 'same', type: 'cpu', grid: { col: 2, row: 1, w: 1, h: 1 } }
      ]
    })
    expect(result.config).toBeNull()
    expect(result.errors[0].message).toMatch(/Duplicate/)
  })

  it('merges a preset without dropping nested defaults', () => {
    const merged = mergeConfig(
      { app: { theme: 'tron', effects: { glow: 0.5, scanlines: true } }, widgets: [] },
      { app: { effects: { glow: 0.8 } }, widgets: [{ type: 'clock' }] }
    ) as any
    expect(merged.app.theme).toBe('tron')
    expect(merged.app.effects.glow).toBe(0.8)
    expect(merged.app.effects.scanlines).toBe(true)
    expect(merged.widgets).toHaveLength(1)
  })

  it('has 38 unique widget types with defaults and schemas', () => {
    expect(WIDGET_LIST).toHaveLength(38)
    expect(new Set(WIDGET_LIST.map((widget) => widget.type)).size).toBe(38)
    for (const widget of WIDGET_LIST) {
      expect(widget.defaults).toBeTypeOf('object')
      expect(widget.schema.safeParse({}).success).toBe(true)
    }
  })
})
