import type { GridRect, WidgetInstance } from './types'
import { WIDGETS } from './widget-defs'

export function findFreeCell(
  widgets: WidgetInstance[],
  columns: number,
  rows: number,
  w: number,
  h: number
): GridRect | null {
  if (w > columns || h > rows) return null
  const used = new Set<string>()

  for (const widget of widgets) {
    for (let col = widget.grid.col; col < widget.grid.col + widget.grid.w; col += 1) {
      for (let row = widget.grid.row; row < widget.grid.row + widget.grid.h; row += 1) {
        used.add(`${col},${row}`)
      }
    }
  }

  for (let row = 1; row <= rows - h + 1; row += 1) {
    for (let col = 1; col <= columns - w + 1; col += 1) {
      let free = true
      for (let c = col; c < col + w && free; c += 1) {
        for (let r = row; r < row + h; r += 1) {
          if (used.has(`${c},${r}`)) {
            free = false
            break
          }
        }
      }
      if (free) return { col, row, w, h }
    }
  }

  return null
}

export function nextWidgetId(type: string, widgets: WidgetInstance[]): string {
  const ids = new Set(widgets.map((widget) => widget.id))
  if (!ids.has(type)) return type
  let index = 2
  while (ids.has(`${type}-${index}`)) index += 1
  return `${type}-${index}`
}

export function placeWidget(
  widgets: WidgetInstance[],
  type: string,
  columns: number,
  rows: number
): { widgets: WidgetInstance[]; issue?: string } {
  const sizes: Array<[number, number]> = [
    [3, 2],
    [4, 2],
    [3, 1],
    [2, 2],
    [2, 1],
    [1, 1]
  ]

  for (const [w, h] of sizes) {
    const grid = findFreeCell(widgets, columns, rows, w, h)
    if (!grid) continue
    return {
      widgets: [
        ...widgets,
        {
          id: nextWidgetId(type, widgets),
          type,
          grid,
          options: structuredClone(WIDGETS[type]?.defaults ?? {})
        }
      ]
    }
  }

  return { widgets, issue: 'NO FREE GRID CELL FOR A NEW WIDGET' }
}
