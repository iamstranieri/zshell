import { describe, expect, it } from 'vitest'
import type { WidgetInstance } from './types'
import { WIDGET_LIST } from './widget-defs'
import {
  GRID_COLUMNS,
  GRID_ROWS,
  MACRO_COLUMNS,
  addStandardWidget,
  alignedRect,
  autoPlaceStandardWidget,
  canAddWidget,
  defaultPresetFor,
  findAddPlacement,
  matchAlignment,
  matchSizePreset,
  placementOptions,
  sizePresetsFor
} from './widget-layout'

function widget(
  id: string,
  type: string,
  col: number,
  row: number,
  w: number,
  h: number
): WidgetInstance {
  return { id, type, grid: { col, row, w, h }, options: {} }
}

describe('widget size presets', () => {
  it('defines valid fixed size presets for every widget type', () => {
    expect(MACRO_COLUMNS).toBe(4)
    expect(GRID_COLUMNS).toBe(12)
    expect(GRID_ROWS).toBe(8)
    for (const definition of WIDGET_LIST) {
      const presets = sizePresetsFor(definition.type)
      expect(presets.length, definition.type).toBeGreaterThan(0)
      const ids = new Set<string>()
      for (const preset of presets) {
        expect(preset.id, `${definition.type} id`).toBeTruthy()
        expect(ids.has(preset.id), `${definition.type} duplicate ${preset.id}`).toBe(false)
        ids.add(preset.id)
        expect(preset.w, `${definition.type} width`).toBeGreaterThanOrEqual(1)
        expect(preset.w, `${definition.type} width`).toBeLessThanOrEqual(4)
        expect(preset.h, `${definition.type} height`).toBeGreaterThanOrEqual(1)
        expect(preset.h, `${definition.type} height`).toBeLessThanOrEqual(8)
      }
      expect(
        presets.some((preset) => preset.id === defaultPresetFor(definition.type).id),
        `${definition.type} default`
      ).toBe(true)
    }
  })

  it('keeps terminal at half width or wider, mid height or full height', () => {
    const presets = sizePresetsFor('terminal')
    expect(presets.map((preset) => `${preset.w}x${preset.h}`)).toEqual([
      '2x6',
      '2x8',
      '3x8',
      '4x8'
    ])
    expect(defaultPresetFor('terminal').id).toBe('medium')
    expect(defaultPresetFor('clock').id).toBe('small')
  })
})

describe('fixed 4-column placement', () => {
  it('maps alignments to quarter columns and standard rows', () => {
    const medium = sizePresetsFor('terminal').find((preset) => preset.id === 'medium')!
    expect(alignedRect(medium, 'left', 'top')).toEqual({ col: 1, row: 1, w: 6, h: 6 })
    expect(alignedRect(medium, 'center', 'top')).toEqual({ col: 4, row: 1, w: 6, h: 6 })
    expect(alignedRect(medium, 'right', 'top')).toEqual({ col: 7, row: 1, w: 6, h: 6 })
    expect(alignedRect(medium, 'left', 'middle')).toEqual({ col: 1, row: 2, w: 6, h: 6 })
    expect(alignedRect(medium, 'center', 'bottom')).toEqual({ col: 4, row: 3, w: 6, h: 6 })
  })

  it('disables alignments that are not exact for the size', () => {
    const quarter = sizePresetsFor('clock').find((preset) => preset.id === 'small')!
    expect(alignedRect(quarter, 'left', 'top')).toEqual({ col: 1, row: 1, w: 3, h: 1 })
    expect(alignedRect(quarter, 'right', 'top')).toEqual({ col: 10, row: 1, w: 3, h: 1 })
    expect(alignedRect(quarter, 'right', 'bottom')).toEqual({ col: 10, row: 8, w: 3, h: 1 })
    expect(alignedRect(quarter, 'center', 'top')).toBeNull()
    expect(alignedRect(quarter, 'left', 'middle')).toBeNull()

    const full = sizePresetsFor('terminal').find((preset) => preset.id === 'full')!
    expect(alignedRect(full, 'left', 'top')).toEqual({ col: 1, row: 1, w: 12, h: 8 })
    expect(alignedRect(full, 'center', 'top')).toBeNull()
    expect(alignedRect(full, 'right', 'top')).toBeNull()
    expect(alignedRect(full, 'left', 'middle')).toBeNull()
    expect(alignedRect(full, 'left', 'bottom')).toBeNull()

    const threeQuarter = sizePresetsFor('terminal').find((preset) => preset.id === 'wide')!
    expect(alignedRect(threeQuarter, 'left', 'top')).toEqual({ col: 1, row: 1, w: 9, h: 8 })
    expect(alignedRect(threeQuarter, 'right', 'top')).toEqual({ col: 4, row: 1, w: 9, h: 8 })
    expect(alignedRect(threeQuarter, 'center', 'top')).toBeNull()
  })

  it('enables all three columns and rows for a 2x2 widget', () => {
    const preset = sizePresetsFor('cpu').find((entry) => entry.id === 'medium')!
    expect(alignedRect(preset, 'left', 'top')).toEqual({ col: 1, row: 1, w: 6, h: 2 })
    expect(alignedRect(preset, 'center', 'top')).toEqual({ col: 4, row: 1, w: 6, h: 2 })
    expect(alignedRect(preset, 'right', 'top')).toEqual({ col: 7, row: 1, w: 6, h: 2 })
    expect(alignedRect(preset, 'left', 'middle')).toEqual({ col: 1, row: 4, w: 6, h: 2 })
    expect(alignedRect(preset, 'left', 'bottom')).toEqual({ col: 1, row: 7, w: 6, h: 2 })
  })
})

describe('collision-aware options', () => {
  it('disables occupied column choices while keeping free alternatives', () => {
    const medium = sizePresetsFor('terminal').find((preset) => preset.id === 'medium')!
    const blocker = widget('blocker', 'notes', 1, 1, 3, 8)
    const options = placementOptions(medium, [blocker])
    expect(options.col.left).toBe(false)
    expect(options.col.center).toBe(true)
    expect(options.col.right).toBe(true)
    expect(options.row.top).toBe(true)
  })

  it('reports no placement for a size when every anchor is blocked', () => {
    const small = sizePresetsFor('clock').find((preset) => preset.id === 'small')!
    const blockers = [
      widget('a', 'clock', 1, 1, 3, 1),
      widget('b', 'clock', 10, 1, 3, 1),
      widget('c', 'clock', 1, 8, 3, 1),
      widget('d', 'clock', 10, 8, 3, 1)
    ]
    expect(placementOptions(small, blockers).any).toBe(false)
    expect(placementOptions(small, blockers.slice(0, 3)).any).toBe(true)
  })
})

describe('standard widget placement', () => {
  it('reads existing presets and custom legacy grids', () => {
    const medium = sizePresetsFor('terminal').find((preset) => preset.id === 'medium')!
    expect(matchSizePreset('terminal', { col: 4, row: 1, w: 6, h: 6 })?.id).toBe('medium')
    expect(matchAlignment(medium, { col: 4, row: 1, w: 6, h: 6 })).toEqual({
      col: 'center',
      row: 'top'
    })
    expect(matchSizePreset('clock', { col: 4, row: 1, w: 3, h: 1 })?.id).toBe('small')
    expect(matchAlignment(sizePresetsFor('clock')[0], { col: 4, row: 1, w: 3, h: 1 })).toEqual({
      col: null,
      row: 'top'
    })
    expect(matchSizePreset('cpu', { col: 1, row: 1, w: 4, h: 2 })).toBeNull()
  })

  it('adds widgets at the first free standard position', () => {
    const first = addStandardWidget([], 'clock')
    expect(first.issue).toBeUndefined()
    expect(first.widgets[0].grid).toEqual({ col: 1, row: 1, w: 3, h: 1 })
    expect(first.widgets[0].options).toMatchObject({ seconds: true, format24: true })

    const second = addStandardWidget(first.widgets, 'clock')
    expect(second.widgets[1].grid).toEqual({ col: 10, row: 1, w: 3, h: 1 })

    const terminal = findAddPlacement([], 'terminal')
    expect(terminal?.preset.id).toBe('medium')
    expect(terminal?.grid).toEqual({ col: 1, row: 1, w: 6, h: 6 })
  })

  it('refuses to add when no standard spot remains and can report availability', () => {
    const full = [widget('term', 'terminal', 1, 1, 12, 8)]
    expect(canAddWidget(full, 'clock')).toBe(false)
    const result = addStandardWidget(full, 'clock')
    expect(result.issue).toMatch(/NO FREE STANDARD POSITION/)
    expect(result.widgets).toBe(full)
  })

  it('autoplaces a widget to the first free standard position', () => {
    const widgets = [widget('clock', 'clock', 4, 1, 3, 1)]
    const result = autoPlaceStandardWidget(widgets, 0)
    expect(result.issue).toBeUndefined()
    expect(result.widgets[0].grid).toEqual({ col: 1, row: 1, w: 3, h: 1 })
  })
})
