import type { GridRect, WidgetInstance } from './types'
import { WIDGETS } from './widget-defs'

const WIDGET_SIZES: Record<string, [number, number]> = {
  terminal: [6, 6],
  clock: [3, 1],
  sysinfo: [3, 1],
  cpu: [3, 2],
  memory: [3, 2],
  processes: [3, 4],
  disk: [3, 2],
  network: [3, 2],
  filesystem: [3, 4],
  hardware: [3, 3],
  globe: [3, 4],
  connections: [3, 3],
  wifi: [3, 2],
  battery: [3, 2],
  thermal: [3, 2],
  gpu: [3, 2],
  git: [3, 3],
  probes: [4, 2],
  exec: [4, 2],
  logtail: [4, 3],
  notes: [3, 3],
  launcher: [3, 2],
  timer: [3, 2],
  ambient: [3, 2],
  docker: [3, 2],
  weather: [3, 3],
  ticker: [3, 2],
  media: [3, 2],
  calendar: [3, 3],
  mail: [3, 1],
  kubernetes: [3, 3],
  cloud: [3, 2],
  tailscale: [3, 3],
  homeassistant: [3, 3],
  keyboard: [4, 3],
  themeeditor: [4, 3],
  multiwindow: [3, 2],
  soundfx: [3, 2],
  vault: [4, 5],
  portforward: [3, 5],
  serial: [4, 5]
}

const FALLBACK_SIZES: Array<[number, number]> = [
  [3, 2],
  [4, 2],
  [3, 1],
  [2, 2],
  [2, 1],
  [1, 2],
  [1, 1]
]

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

export function preferredSizes(
  type: string,
  current?: { w: number; h: number }
): Array<[number, number]> {
  const candidates: Array<[number, number]> = []
  const preferred = WIDGET_SIZES[type]
  if (preferred) candidates.push(preferred)
  if (current) candidates.push([current.w, current.h])
  candidates.push(...FALLBACK_SIZES)
  const seen = new Set<string>()
  return candidates.filter(([w, h]) => {
    const key = `${w}x${h}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function placeWidget(
  widgets: WidgetInstance[],
  type: string,
  columns: number,
  rows: number
): { widgets: WidgetInstance[]; issue?: string } {
  for (const [w, h] of preferredSizes(type)) {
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

export function autoPlaceWidget(
  widgets: WidgetInstance[],
  index: number,
  columns: number,
  rows: number
): { widgets: WidgetInstance[]; issue?: string } {
  const widget = widgets[index]
  if (!widget) return { widgets, issue: 'WIDGET NOT FOUND' }

  const others = widgets.filter((_entry, current) => current !== index)
  for (const [w, h] of preferredSizes(widget.type, widget.grid)) {
    const grid = findFreeCell(others, columns, rows, w, h)
    if (!grid) continue
    return {
      widgets: widgets.map((entry, current) =>
        current === index ? { ...entry, grid, issue: undefined } : entry
      )
    }
  }

  return { widgets, issue: 'NO FREE GRID SPACE FOR THIS WIDGET' }
}
