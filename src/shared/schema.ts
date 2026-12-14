import { z } from 'zod'
import type {
  AppConfig,
  AppSettings,
  ConfigIssue,
  IncidentRule,
  LayoutSettings,
  TerminalSettings,
  WidgetInstance,
  Workspace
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

const WorkspaceSchema = z
  .object({
    name: z.string().min(1).max(40),
    label: z.string().min(1).max(40).optional(),
    match: z
      .object({
        cwd: z.array(z.string().min(1)).min(1)
      })
      .strict()
      .optional(),
    theme: z.string().min(1).optional(),
    effects: EffectsSchema.partial().optional(),
    layout: LayoutSchema.optional(),
    widgets: z.array(WidgetSchema).min(1).optional()
  })
  .strict()

const IncidentActionSchema = z
  .object({
    label: z.string().min(1).max(40),
    command: z.string().min(1).max(2000),
    confirm: z.boolean().optional()
  })
  .strict()

const IncidentProbeSchema = z
  .object({
    name: z.string().min(1).max(60).optional(),
    url: z.string().min(4).max(2000),
    expect: z.number().int().min(100).max(599).optional()
  })
  .strict()

const IncidentSchema = z
  .object({
    id: z.string().min(1).max(60),
    label: z.string().min(1).max(80),
    severity: z.enum(['warn', 'danger']).default('warn'),
    metric: z.enum(['cpu', 'mem', 'disk', 'battery']).optional(),
    above: z.number().optional(),
    below: z.number().optional(),
    process: z.string().min(1).max(120).optional(),
    running: z.boolean().optional(),
    probe: IncidentProbeSchema.optional(),
    for: z.number().min(0).max(3600).optional(),
    message: z.string().max(280).optional(),
    actions: z.array(IncidentActionSchema).max(5).optional()
  })
  .strict()
  .superRefine((value, ctx) => {
    const kinds = [value.metric, value.probe, value.process].filter(Boolean).length
    if (kinds !== 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'Use exactly one of metric, probe or process',
        path: ['metric']
      })
    }
    if (value.metric && value.above === undefined && value.below === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'A metric rule needs above or below',
        path: ['above']
      })
    }
    if (!value.metric && (value.above !== undefined || value.below !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'above and below only apply to metric rules',
        path: ['above']
      })
    }
    if (value.above !== undefined && value.below !== undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'Use above or below, not both',
        path: ['above']
      })
    }
    if (value.running !== undefined && !value.process) {
      ctx.addIssue({
        code: 'custom',
        message: 'running only applies to process rules',
        path: ['running']
      })
    }
  })

const ConfigSchema = z
  .object({
    version: z.number().int().min(1),
    preset: z.string().optional(),
    app: AppSchema,
    terminal: TerminalSchema,
    layout: LayoutSchema,
    widgets: z.array(WidgetSchema).min(1),
    workspaces: z.array(z.unknown()).optional(),
    incidents: z.array(z.unknown()).optional()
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
    widgets: source.widgets,
    workspaces: source.workspaces,
    incidents: source.incidents
  }
}

function zodIssues(error: z.ZodError, prefix = ''): ConfigIssue[] {
  return error.issues.map((issue) => ({
    path: [prefix, issue.path.join('.')].filter(Boolean).join('.') || '(root)',
    message: issue.message
  }))
}

function parseWidgets(
  rawWidgets: Array<z.infer<typeof WidgetSchema>>,
  layout: LayoutSettings,
  prefix: string
): { widgets: WidgetInstance[]; errors: ConfigIssue[]; warnings: ConfigIssue[] } {
  const errors: ConfigIssue[] = []
  const warnings: ConfigIssue[] = []
  const widgets: WidgetInstance[] = []
  const ids = new Set<string>()
  const cells = new Map<string, string>()

  rawWidgets.forEach((widget, index) => {
    const id = widget.id ?? `${widget.type}-${index + 1}`
    const path = `${prefix}.${index}`

    if (ids.has(id)) {
      errors.push({ path: `${path}.id`, message: `Duplicate widget id "${id}"` })
      return
    }
    ids.add(id)

    const { col, row, w, h } = widget.grid
    if (col + w - 1 > layout.columns || row + h - 1 > layout.rows) {
      errors.push({
        path: `${path}.grid`,
        message: `Widget "${id}" is outside the ${layout.columns}x${layout.rows} grid`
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

  return { widgets, errors, warnings }
}

function parseIncidents(raw: unknown[] | undefined): {
  incidents: IncidentRule[]
  warnings: ConfigIssue[]
} {
  const warnings: ConfigIssue[] = []
  const incidents: IncidentRule[] = []
  const ids = new Set<string>()

  ;(raw ?? []).forEach((entry, index) => {
    const parsed = IncidentSchema.safeParse(entry)
    if (!parsed.success) {
      warnings.push(...zodIssues(parsed.error, `incidents.${index}`))
      return
    }
    if (ids.has(parsed.data.id)) {
      warnings.push({
        path: `incidents.${index}.id`,
        message: `Duplicate incident id "${parsed.data.id}"`
      })
      return
    }
    ids.add(parsed.data.id)
    incidents.push(parsed.data as IncidentRule)
  })

  return { incidents, warnings }
}

export function validateIncidents(raw: unknown): ConfigIssue[] {
  if (!Array.isArray(raw)) {
    return [{ path: 'incidents', message: 'Incidents must be an array' }]
  }
  return parseIncidents(raw).warnings
}

export function parseConfig(raw: unknown): ParseResult {
  const normalized = normalizeConfig(raw)
  const parsed = ConfigSchema.safeParse(normalized)

  if (!parsed.success) {
    return { config: null, errors: zodIssues(parsed.error), warnings: [] }
  }

  const base = parsed.data
  const widgetResult = parseWidgets(base.widgets, base.layout, 'widgets')
  if (widgetResult.errors.length > 0) {
    return { config: null, errors: widgetResult.errors, warnings: widgetResult.warnings }
  }

  const warnings: ConfigIssue[] = [...widgetResult.warnings]
  const baseWidgets = widgetResult.widgets
  const baseTerminal = baseWidgets.find((widget) => widget.type === 'terminal')
  const workspaces: Workspace[] = []
  const workspaceNames = new Set<string>()

  ;(base.workspaces ?? []).forEach((entry, index) => {
    const parsedWorkspace = WorkspaceSchema.safeParse(entry)
    if (!parsedWorkspace.success) {
      warnings.push(...zodIssues(parsedWorkspace.error, `workspaces.${index}`))
      return
    }

    const data = parsedWorkspace.data
    if (workspaceNames.has(data.name)) {
      warnings.push({
        path: `workspaces.${index}.name`,
        message: `Duplicate workspace name "${data.name}"`
      })
      return
    }
    workspaceNames.add(data.name)

    let widgets: WidgetInstance[]
    if (data.widgets) {
      const parsedWidgets = parseWidgets(
        data.widgets,
        data.layout ?? base.layout,
        `workspaces.${index}.widgets`
      )
      warnings.push(...parsedWidgets.warnings)
      if (parsedWidgets.errors.length > 0) {
        warnings.push(...parsedWidgets.errors)
        return
      }
      const terminal = parsedWidgets.widgets.find((widget) => widget.type === 'terminal')
      if (!terminal) {
        warnings.push({
          path: `workspaces.${index}.widgets`,
          message: `Workspace "${data.name}" needs a terminal widget`
        })
        return
      }
      if (
        baseTerminal &&
        terminal.id !== baseTerminal.id &&
        !parsedWidgets.widgets.some(
          (widget) => widget !== terminal && widget.id === baseTerminal.id
        )
      ) {
        terminal.id = baseTerminal.id
      }
      widgets = parsedWidgets.widgets
    } else {
      // A workspace without its own widgets starts as a full snapshot of the base layout.
      widgets = baseWidgets.map((widget) => structuredClone(widget))
    }

    workspaces.push({
      name: data.name,
      label: data.label ?? data.name,
      match: data.match,
      theme: data.theme ?? base.app.theme,
      effects: { ...base.app.effects, ...(data.effects ?? {}) },
      layout: data.layout ?? structuredClone(base.layout),
      widgets
    })
  })

  const incidentResult = parseIncidents(base.incidents)
  warnings.push(...incidentResult.warnings)

  return {
    config: {
      ...base,
      widgets: widgetResult.widgets,
      workspaces,
      incidents: incidentResult.incidents
    },
    errors: [],
    warnings
  }
}
