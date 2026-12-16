import type { GridRect, WidgetInstance } from './types'
import { WIDGETS } from './widget-defs'

export const MACRO_COLUMNS = 4
export const GRID_COLUMNS = 12
export const GRID_ROWS = 8
const QUARTER_COLUMNS = GRID_COLUMNS / MACRO_COLUMNS

export type AlignCol = 'left' | 'center' | 'right'
export type AlignRow = 'top' | 'middle' | 'bottom'

export type WidgetSizePreset = {
  id: string
  label: string
  /** Width in quarters of the 4-column screen grid. */
  w: number
  /** Height in rows of the 8-row grid. */
  h: number
}

export const COL_ALIGNMENTS: readonly AlignCol[] = ['left', 'center', 'right']
export const ROW_ALIGNMENTS: readonly AlignRow[] = ['top', 'middle', 'bottom']

export const COL_ALIGN_LABELS: Record<AlignCol, string> = {
  left: 'Left',
  center: 'Center',
  right: 'Right'
}

export const ROW_ALIGN_LABELS: Record<AlignRow, string> = {
  top: 'Top',
  middle: 'Middle',
  bottom: 'Bottom'
}

const small = (w: number, h: number): WidgetSizePreset => ({ id: 'small', label: 'Small', w, h })
const medium = (w: number, h: number): WidgetSizePreset => ({ id: 'medium', label: 'Medium', w, h })
const large = (w: number, h: number): WidgetSizePreset => ({ id: 'large', label: 'Large', w, h })

export const WIDGET_SIZE_PRESETS: Record<string, WidgetSizePreset[]> = {
  terminal: [
    { id: 'medium', label: 'Medium', w: 2, h: 6 },
    { id: 'large', label: 'Large', w: 2, h: 8 },
    { id: 'wide', label: 'Wide', w: 3, h: 8 },
    { id: 'full', label: 'Full', w: 4, h: 8 }
  ],
  clock: [small(1, 1), medium(2, 1), large(4, 1)],
  sysinfo: [small(1, 1), medium(2, 2), large(4, 2)],
  cpu: [small(1, 2), medium(2, 2), large(4, 2)],
  memory: [small(1, 2), medium(2, 2), large(4, 2)],
  processes: [small(1, 3), medium(2, 3), large(4, 4)],
  disk: [small(1, 2), medium(2, 2), large(4, 2)],
  network: [small(1, 2), medium(2, 2), large(4, 2)],
  filesystem: [small(1, 4), medium(2, 4), large(4, 4)],
  hardware: [small(1, 3), medium(2, 4), large(4, 4)],
  globe: [small(1, 3), medium(2, 4), large(4, 4)],
  connections: [small(1, 3), medium(2, 3), large(4, 4)],
  wifi: [small(1, 2), medium(2, 2), large(4, 2)],
  battery: [small(1, 2), medium(2, 2), large(4, 2)],
  thermal: [small(1, 2), medium(2, 2), large(4, 2)],
  gpu: [small(1, 2), medium(2, 2), large(4, 2)],
  git: [small(1, 3), medium(2, 4), large(4, 4)],
  probes: [small(1, 2), medium(2, 2), large(4, 3)],
  exec: [small(1, 2), medium(2, 2), large(4, 3)],
  logtail: [small(1, 3), medium(2, 3), large(4, 4)],
  notes: [small(1, 3), medium(2, 3), large(4, 4)],
  launcher: [small(1, 2), medium(2, 2), large(4, 2)],
  timer: [small(1, 2), medium(2, 2)],
  ambient: [small(1, 2), medium(2, 2), large(4, 3)],
  docker: [small(1, 2), medium(2, 2), large(4, 2)],
  weather: [small(1, 3), medium(2, 3), large(4, 3)],
  ticker: [small(1, 2), medium(2, 2), large(4, 2)],
  media: [small(1, 2), medium(2, 2), large(4, 2)],
  calendar: [small(1, 3), medium(2, 3), large(4, 4)],
  mail: [small(1, 1), medium(2, 1)],
  kubernetes: [small(1, 3), medium(2, 3), large(4, 3)],
  cloud: [small(1, 2), medium(2, 2), large(4, 2)],
  tailscale: [small(1, 3), medium(2, 3), large(4, 3)],
  homeassistant: [small(1, 3), medium(2, 3), large(4, 3)],
  keyboard: [medium(2, 3), large(4, 3)],
  themeeditor: [medium(2, 3), large(4, 3)],
  multiwindow: [small(1, 2), medium(2, 2), large(4, 2)],
  soundfx: [small(1, 2), medium(2, 2)],
  vault: [small(1, 5), medium(2, 6), large(4, 6)],
  portforward: [small(1, 5), medium(2, 6), large(4, 6)],
  serial: [small(1, 6), medium(2, 6), large(4, 6)]
}

export const FALLBACK_PRESETS: WidgetSizePreset[] = [
  small(1, 1),
  medium(2, 2),
  large(4, 3)
]

export function sizePresetsFor(type: string): WidgetSizePreset[] {
  return WIDGET_SIZE_PRESETS[type] ?? FALLBACK_PRESETS
}

export function defaultPresetFor(type: string): WidgetSizePreset {
  const presets = sizePresetsFor(type)
  if (type === 'terminal' || type === 'keyboard' || type === 'themeeditor') {
    return presets.find((preset) => preset.id === 'medium') ?? presets[0]
  }
  return presets.find((preset) => preset.id === 'small') ?? presets[0]
}

export function colStartQuarter(preset: WidgetSizePreset, align: AlignCol): number | null {
  if (preset.w < 1 || preset.w > MACRO_COLUMNS) return null
  if (align === 'left') return 0
  if (align === 'right') return preset.w === MACRO_COLUMNS ? null : MACRO_COLUMNS - preset.w
  const diff = MACRO_COLUMNS - preset.w
  if (diff % 2 !== 0) return null
  const start = diff / 2
  if (start === 0 || start === MACRO_COLUMNS - preset.w) return null
  return start
}

export function rowStartIndex(preset: WidgetSizePreset, align: AlignRow): number | null {
  if (preset.h < 1 || preset.h > GRID_ROWS) return null
  if (align === 'top') return 0
  if (align === 'bottom') return preset.h === GRID_ROWS ? null : GRID_ROWS - preset.h
  const diff = GRID_ROWS - preset.h
  if (diff % 2 !== 0) return null
  const start = diff / 2
  if (start === 0 || start === GRID_ROWS - preset.h) return null
  return start
}

export function alignedRect(
  preset: WidgetSizePreset,
  colAlign: AlignCol,
  rowAlign: AlignRow
): GridRect | null {
  const startCol = colStartQuarter(preset, colAlign)
  const startRow = rowStartIndex(preset, rowAlign)
  if (startCol === null || startRow === null) return null
  return {
    col: startCol * QUARTER_COLUMNS + 1,
    row: startRow + 1,
    w: preset.w * QUARTER_COLUMNS,
    h: preset.h
  }
}

export function rectsOverlap(a: GridRect, b: GridRect): boolean {
  return (
    a.col < b.col + b.w &&
    a.col + a.w > b.col &&
    a.row < b.row + b.h &&
    a.row + a.h > b.row
  )
}

export function rectCollides(
  rect: GridRect,
  widgets: WidgetInstance[],
  ignoreIndex = -1
): boolean {
  return widgets.some(
    (widget, index) => index !== ignoreIndex && rectsOverlap(rect, widget.grid)
  )
}

export function placementsForPreset(preset: WidgetSizePreset): Array<{
  col: AlignCol
  row: AlignRow
  grid: GridRect
}> {
  const placements: Array<{ col: AlignCol; row: AlignRow; grid: GridRect }> = []
  for (const row of ROW_ALIGNMENTS) {
    for (const col of COL_ALIGNMENTS) {
      const grid = alignedRect(preset, col, row)
      if (grid) placements.push({ col, row, grid })
    }
  }
  return placements
}

export function placementOptions(
  preset: WidgetSizePreset,
  widgets: WidgetInstance[],
  ignoreIndex = -1
): {
  col: Record<AlignCol, boolean>
  row: Record<AlignRow, boolean>
  any: boolean
} {
  const col: Record<AlignCol, boolean> = { left: false, center: false, right: false }
  const row: Record<AlignRow, boolean> = { top: false, middle: false, bottom: false }
  let any = false
  for (const placement of placementsForPreset(preset)) {
    if (rectCollides(placement.grid, widgets, ignoreIndex)) continue
    col[placement.col] = true
    row[placement.row] = true
    any = true
  }
  return { col, row, any }
}

export function findPlacementForPreset(
  preset: WidgetSizePreset,
  widgets: WidgetInstance[],
  ignoreIndex = -1,
  preferred?: { col?: AlignCol | null; row?: AlignRow | null }
): { col: AlignCol; row: AlignRow; grid: GridRect } | null {
  const preferredCol = preferred?.col ?? null
  const preferredRow = preferred?.row ?? null
  if (preferredCol && preferredRow) {
    const grid = alignedRect(preset, preferredCol, preferredRow)
    if (grid && !rectCollides(grid, widgets, ignoreIndex)) {
      return { col: preferredCol, row: preferredRow, grid }
    }
  }
  for (const placement of placementsForPreset(preset)) {
    if (preferredCol && placement.col !== preferredCol) continue
    if (preferredRow && placement.row !== preferredRow) continue
    if (!rectCollides(placement.grid, widgets, ignoreIndex)) return placement
  }
  for (const placement of placementsForPreset(preset)) {
    if (rectCollides(placement.grid, widgets, ignoreIndex)) continue
    return placement
  }
  return null
}

export function matchSizePreset(type: string, grid: GridRect): WidgetSizePreset | null {
  return (
    sizePresetsFor(type).find(
      (preset) => preset.w * QUARTER_COLUMNS === grid.w && preset.h === grid.h
    ) ?? null
  )
}

export function matchAlignment(
  preset: WidgetSizePreset,
  grid: GridRect
): { col: AlignCol | null; row: AlignRow | null } {
  let col: AlignCol | null = null
  const offset = grid.col - 1
  if (offset >= 0 && offset % QUARTER_COLUMNS === 0) {
    const quarter = offset / QUARTER_COLUMNS
    col =
      COL_ALIGNMENTS.find((align) => colStartQuarter(preset, align) === quarter) ?? null
  }
  let row: AlignRow | null = null
  const rowStart = grid.row - 1
  row = ROW_ALIGNMENTS.find((align) => rowStartIndex(preset, align) === rowStart) ?? null
  return { col, row }
}

function orderedPresetsForAdd(type: string): WidgetSizePreset[] {
  const presets = sizePresetsFor(type)
  const fallback = defaultPresetFor(type)
  return [fallback, ...presets.filter((preset) => preset.id !== fallback.id)]
}

export function findAddPlacement(
  widgets: WidgetInstance[],
  type: string
): { preset: WidgetSizePreset; col: AlignCol; row: AlignRow; grid: GridRect } | null {
  for (const preset of orderedPresetsForAdd(type)) {
    const placement = findPlacementForPreset(preset, widgets, -1)
    if (placement) return { preset, ...placement }
  }
  return null
}

export function addStandardWidget(
  widgets: WidgetInstance[],
  type: string
): {
  widgets: WidgetInstance[]
  issue?: string
  addedId?: string
  preset?: WidgetSizePreset
  placement?: { col: AlignCol; row: AlignRow; grid: GridRect }
} {
  const found = findAddPlacement(widgets, type)
  if (!found) return { widgets, issue: 'NO FREE STANDARD POSITION FOR THIS WIDGET' }
  const ids = new Set(widgets.map((widget) => widget.id))
  let id = type
  let index = 2
  while (ids.has(id)) {
    id = `${type}-${index}`
    index += 1
  }
  const widget: WidgetInstance = {
    id,
    type,
    grid: found.grid,
    options: structuredClone(WIDGETS[type]?.defaults ?? {})
  }
  return {
    widgets: [...widgets, widget],
    addedId: id,
    preset: found.preset,
    placement: { col: found.col, row: found.row, grid: found.grid }
  }
}

export function autoPlaceStandardWidget(
  widgets: WidgetInstance[],
  index: number
): { widgets: WidgetInstance[]; issue?: string } {
  const widget = widgets[index]
  if (!widget) return { widgets, issue: 'WIDGET NOT FOUND' }
  const preset = matchSizePreset(widget.type, widget.grid) ?? defaultPresetFor(widget.type)
  const placement = findPlacementForPreset(preset, widgets, index)
  if (!placement) return { widgets, issue: 'NO FREE STANDARD POSITION FOR THIS WIDGET' }
  return {
    widgets: widgets.map((entry, current) =>
      current === index ? { ...entry, grid: placement.grid, issue: undefined } : entry
    )
  }
}

export function canAddWidget(widgets: WidgetInstance[], type: string): boolean {
  return findAddPlacement(widgets, type) !== null
}
