import { describe, expect, it } from 'vitest'
import { autoPlaceWidget, findFreeCell, nextWidgetId, placeWidget } from './grid'
import type { WidgetInstance } from './types'

function widget(
  id: string,
  col: number,
  row: number,
  w: number,
  h: number,
  type = 'clock'
): WidgetInstance {
  return { id, type, grid: { col, row, w, h }, options: {} }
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

  it('places a widget with its preferred size and default options', () => {
    const result = placeWidget([], 'git', 12, 8)
    expect(result.issue).toBeUndefined()
    expect(result.widgets).toHaveLength(1)
    expect(result.widgets[0]).toMatchObject({
      type: 'git',
      grid: { col: 1, row: 1, w: 3, h: 3 }
    })
    expect(result.widgets[0].options).toMatchObject({ showTree: true })
  })

  it('falls back to a smaller size when the preferred size does not fit', () => {
    const widgets = [widget('blocker', 1, 1, 2, 8)]
    const result = placeWidget(widgets, 'vault', 4, 8)
    expect(result.issue).toBeUndefined()
    expect(result.widgets).toHaveLength(2)
    expect(result.widgets[1].type).toBe('vault')
    expect(result.widgets[1].grid).toMatchObject({ col: 3, row: 1, w: 2, h: 2 })
  })

  it('autoplaces a widget into empty space using its preferred size', () => {
    const widgets = [widget('clock', 1, 1, 3, 1), widget('term', 1, 1, 6, 6, 'terminal')]
    const result = autoPlaceWidget(widgets, 1, 12, 8)
    expect(result.issue).toBeUndefined()
    expect(result.widgets[1].grid).toEqual({ col: 4, row: 1, w: 6, h: 6 })
    expect(result.widgets[0].grid).toEqual({ col: 1, row: 1, w: 3, h: 1 })
  })

  it('autoplaces a smaller widget into the first free gap', () => {
    const widgets = [
      widget('clock', 1, 1, 3, 1),
      widget('cpu', 4, 1, 3, 2, 'cpu'),
      widget('mem', 7, 1, 3, 2, 'memory')
    ]
    const result = autoPlaceWidget(widgets, 1, 12, 4)
    expect(result.issue).toBeUndefined()
    expect(result.widgets[1].grid).toEqual({ col: 4, row: 1, w: 3, h: 2 })
  })

  it('reports when there is no room for autoplace', () => {
    const widgets = [widget('full', 1, 1, 2, 2), widget('small', 1, 1, 1, 1)]
    const result = autoPlaceWidget(widgets, 1, 2, 2)
    expect(result.issue).toMatch(/NO FREE GRID SPACE/)
    expect(result.widgets).toBe(widgets)
  })
})
