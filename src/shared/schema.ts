import { z } from 'zod'
import type {
  AppConfig,
  AppSettings,
  ConfigIssue,
  LayoutSettings,
  TerminalSettings,
  WidgetInstance
} from './types'
import { WIDGETS } from './widget-defs'

export const DEFAULT_APP: AppSettings = {
  theme: 'tron',
  fontScale: 1,
  window: { width: 1600, height: 1000, fullscreen: false },
  topbar: {
    brand: 'ZSHELL',
    segments: ['host', 'uptime', 'wifi', 'battery', 'clock']
  },
  effects: { glow: 0.55, scanlines: true, boot: true },
  pauseWhenHidden: true
}

export const DEFAULT_TERMINAL: TerminalSettings = {
  shell: '/bin/zsh',
  args: ['-l'],
  cwd: '~',
  fontFamily: 'Fira Mono',
  fontSize: 14,
  lineHeight: 1.2,
  cursorStyle: 'block',
  cursorBlink: true,
  scrollback: 10000,
  renderer: 'webgl',
  macOptionIsMeta: true,
  shellIntegration: true
}

export const DEFAULT_LAYOUT: LayoutSettings = {
  columns: 12,
  rows: 8,
  gap: 10,
  padding: 14
}

const GridSchema = z
  .object({
    col: z.number().int().min(1),
    row: z.number().int().min(1),
    w: z.number().int().min(1),
    h: z.number().int().min(1)
  })
  .strict()

const WidgetSchema = z
  .object({
    id: z.string().min(1).optional(),
    type: z.string().min(1),
    grid: GridSchema,
    options: z.record(z.string(), z.unknown()).optional()
  })
  .strict()

const WindowSchema = z
  .object({
    width: z.number().int().min(900).max(8000),
    height: z.number().int().min(600).max(8000),
    fullscreen: z.boolean()
  })
  .strict()

const TopbarSchema = z
  .object({
    brand: z.string().min(1).max(40),
    segments: z.array(z.string())
  })
  .strict()

const EffectsSchema = z
  .object({
    glow: z.number().min(0).max(1),
    scanlines: z.boolean(),
    boot: z.boolean()
  })
  .strict()

const AppSchema = z
  .object({
    theme: z.string().min(1),
    fontScale: z.number().min(0.75).max(1.5),
    window: WindowSchema,
    topbar: TopbarSchema,
    effects: EffectsSchema,
    pauseWhenHidden: z.boolean()
  })
  .strict()

const TerminalSchema = z
  .object({
    shell: z.string().min(1),
    args: z.array(z.string()),
    cwd: z.string().min(1),
    fontFamily: z.string().min(1),
    fontSize: z.number().min(8).max(32),
    lineHeight: z.number().min(0.9).max(2),
    cursorStyle: z.enum(['block', 'underline', 'bar']),
    cursorBlink: z.boolean(),
    scrollback: z.number().int().min(1000).max(200000),
    renderer: z.enum(['webgl', 'canvas', 'dom']),
    macOptionIsMeta: z.boolean(),
    shellIntegration: z.boolean()
  })
  .strict()

const LayoutSchema = z
  .object({
    columns: z.number().int().min(1).max(48),
    rows: z.number().int().min(1).max(48),
    gap: z.number().int().min(0).max(48),
    padding: z.number().int().min(0).max(48)
  })
  .strict()

const ConfigSchema = z
  .object({
    version: z.number().int().min(1),
    preset: z.string().optional(),
    app: AppSchema,
    terminal: TerminalSchema,
    layout: LayoutSchema,
    widgets: z.array(WidgetSchema).min(1)
  })
  .strict()

export type ParseResult = {
  config: AppConfig | null
  errors: ConfigIssue[]
  warnings: ConfigIssue[]
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function mergeConfig(base: unknown, override: unknown): unknown {
  if (Array.isArray(base)) return override === undefined ? base : override
  if (!isPlainObject(base) || !isPlainObject(override)) {
    return override === undefined ? base : override
  }

  const out: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue
    if (key === 'widgets' && Array.isArray(value)) {
      out.widgets = value
      continue
    }
    out[key] = isPlainObject(value) && isPlainObject(out[key]) ? mergeConfig(out[key], value) : value
  }
  return out
}

export function normalizeConfig(raw: unknown): unknown {
  const source = isPlainObject(raw) ? raw : {}
  return {
    version: source.version ?? 1,
    preset: source.preset,
    app: mergeConfig(DEFAULT_APP, source.app ?? {}),
    terminal: mergeConfig(DEFAULT_TERMINAL, source.terminal ?? {}),
    layout: mergeConfig(DEFAULT_LAYOUT, source.layout ?? {}),
    widgets: source.widgets
  }
}

function zodIssues(error: z.ZodError, prefix = ''): ConfigIssue[] {
  return error.issues.map((issue) => ({
    path: [prefix, issue.path.join('.')].filter(Boolean).join('.') || '(root)',
    message: issue.message
  }))
}

export function parseConfig(raw: unknown): ParseResult {
  const normalized = normalizeConfig(raw)
  const parsed = ConfigSchema.safeParse(normalized)

  if (!parsed.success) {
    return { config: null, errors: zodIssues(parsed.error), warnings: [] }
  }

  const errors: ConfigIssue[] = []
  const warnings: ConfigIssue[] = []
  const base = parsed.data
  const widgets: WidgetInstance[] = []
  const ids = new Set<string>()
  const cells = new Map<string, string>()

  base.widgets.forEach((widget, index) => {
    const id = widget.id ?? `${widget.type}-${index + 1}`
    const path = `widgets.${index}`

    if (ids.has(id)) {
      errors.push({ path: `${path}.id`, message: `Duplicate widget id "${id}"` })
      return
    }
    ids.add(id)

    const { col, row, w, h } = widget.grid
    if (col + w - 1 > base.layout.columns || row + h - 1 > base.layout.rows) {
      errors.push({
        path: `${path}.grid`,
        message: `Widget "${id}" is outside the ${base.layout.columns}x${base.layout.rows} grid`
      })
      return
    }

    for (let c = col; c < col + w; c += 1) {
      for (let r = row; r < row + h; r += 1) {
        const key = `${c},${r}`
        const other = cells.get(key)
        if (other) {
          errors.push({
            path: `${path}.grid`,
            message: `Widget "${id}" overlaps "${other}" at column ${c}, row ${r}`
          })
          return
        }
        cells.set(key, id)
      }
    }

    const definition = WIDGETS[widget.type]
    if (!definition) {
      warnings.push({
        path: `${path}.type`,
        message: `Unknown widget type "${widget.type}". The slot will render an error card.`
      })
      widgets.push({
        id,
        type: widget.type,
        grid: widget.grid,
        options: {},
        issue: `Unknown widget type "${widget.type}"`
      })
      return
    }

    const options = widget.options ?? {}
    const optionsParsed = definition.schema.safeParse(options)

    if (!optionsParsed.success) {
      warnings.push(...zodIssues(optionsParsed.error, `${path}.options`))
      widgets.push({
        id,
        type: widget.type,
        grid: widget.grid,
        options: { ...definition.defaults },
        issue: `Invalid options for "${widget.type}". See the config overlay.`
      })
      return
    }

    widgets.push({
      id,
      type: widget.type,
      grid: widget.grid,
      options: { ...definition.defaults, ...(optionsParsed.data as Record<string, unknown>) }
    })
  })

  if (errors.length > 0) {
    return { config: null, errors, warnings }
  }

  return {
    config: { ...base, widgets },
    errors: [],
    warnings
  }
}
