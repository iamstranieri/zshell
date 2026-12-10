import { describe, expect, it } from 'vitest'
import { findFreeCell, nextWidgetId, placeWidget } from './grid'
import type { WidgetInstance } from './types'

function widget(id: string, col: number, row: number, w: number, h: number): WidgetInstance {
  return { id, type: 'clock', grid: { col, row, w, h }, options: {} }
}

describe('grid placement', () => {
  it('finds the first free cell in reading order', () => {
    const widgets = [widget('a', 1, 1, 2, 1)]
    expect(findFreeCell(widgets, 4, 2, 1, 1)).toEqual({ col: 3, row: 1, w: 1, h: 1 })
  })

  it('returns null when no cell fits', () => {
    const widgets = [widget('a', 1, 1, 2, 2)]
    expect(findFreeCell(widgets, 2, 2, 1, 1)).toBeNull()
  })

  it('generates unique ids', () => {
    expect(nextWidgetId('clock', [])).toBe('clock')
    expect(nextWidgetId('clock', [widget('clock', 1, 1, 1, 1)])).toBe('clock-2')
    expect(
      nextWidgetId('clock', [widget('clock', 1, 1, 1, 1), widget('clock-2', 2, 1, 1, 1)])
    ).toBe('clock-3')
  })

  it('places a widget with its default options', () => {
    const result = placeWidget([], 'git', 12, 8)
    expect(result.issue).toBeUndefined()
    expect(result.widgets).toHaveLength(1)
    expect(result.widgets[0]).toMatchObject({
      type: 'git',
      grid: { col: 1, row: 1, w: 3, h: 2 }
    })
    expect(result.widgets[0].options).toMatchObject({ showTree: true })
  })
})
