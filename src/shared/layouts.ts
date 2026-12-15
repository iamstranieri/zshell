import type { AppConfig, LayoutSettings, WidgetInstance } from './types'

export type InterfaceChoice = 'sci-fi' | 'classic'

export type LayoutPresetId = 'programming' | 'networking' | 'monitoring' | 'minimal'

export type LayoutPreset = {
  id: LayoutPresetId
  label: string
  description: string
  layout: LayoutSettings
  widgets: WidgetInstance[]
}

const BASE_LAYOUT: LayoutSettings = {
  columns: 12,
  rows: 8,
  gap: 10,
  padding: 14
}

function widget(
  id: string,
  type: string,
  col: number,
  row: number,
  w: number,
  h: number,
  options: Record<string, unknown> = {}
): WidgetInstance {
  return {
    id,
    type,
    grid: { col, row, w, h },
    options
  }
}

export const LAYOUT_PRESETS: LayoutPreset[] = [
  {
    id: 'programming',
    label: 'Programming focus',
    description: 'A wide terminal next to Git, files and your SSH vault.',
    layout: { ...BASE_LAYOUT },
    widgets: [
      widget('clock', 'clock', 1, 1, 3, 1, {
        seconds: true,
        format24: true,
        showDate: true,
        zones: []
      }),
      widget('git', 'git', 1, 2, 3, 3, {
        followTerminal: true,
        repoPath: '',
        showRemote: true,
        showLastCommit: true,
        showActions: true,
        showTree: true,
        treeLimit: 40
      }),
      widget('filesystem', 'filesystem', 1, 5, 3, 4, {
        followTerminal: true,
        maxEntries: 12,
        showHidden: false
      }),
      widget('term', 'terminal', 4, 1, 6, 8, {}),
      widget('vault', 'vault', 10, 1, 3, 5, { tab: 'hosts', showSidebar: true }),
      widget('notes', 'notes', 10, 6, 3, 3, {
        file: 'notes.md',
        fontSize: 12,
        wrap: true
      })
    ]
  },
  {
    id: 'networking',
    label: 'Networking focus',
    description: 'Connections, interface traffic, WiFi and your SSH vault around the terminal.',
    layout: { ...BASE_LAYOUT },
    widgets: [
      widget('clock', 'clock', 1, 1, 3, 1, {
        seconds: true,
        format24: true,
        showDate: true,
        zones: []
      }),
      widget('connections', 'connections', 1, 2, 3, 3, {
        limit: 8,
        states: ['ESTABLISHED'],
        resolveNames: false,
        interval: 5000
      }),
      widget('network', 'network', 1, 5, 3, 2, {
        interface: 'auto',
        unit: 'bytes',
        showIP: true,
        history: 60,
        interval: 1500
      }),
      widget('wifi', 'wifi', 1, 7, 3, 2, { interface: 'auto', interval: 15000 }),
      widget('term', 'terminal', 4, 1, 5, 8, {}),
      widget('vault', 'vault', 9, 1, 4, 8, { tab: 'hosts', showSidebar: true })
    ]
  },
  {
    id: 'monitoring',
    label: 'System monitor',
    description: 'CPU, memory, processes and disk with a central terminal.',
    layout: { ...BASE_LAYOUT },
    widgets: [
      widget('sysinfo', 'sysinfo', 1, 1, 3, 1, {
        sections: ['host', 'os', 'uptime', 'model'],
        showUser: true
      }),
      widget('cpu', 'cpu', 1, 2, 3, 2, {
        perCore: true,
        showTemp: true,
        showFreq: true,
        history: 60,
        warnAt: 70,
        interval: 1500
      }),
      widget('memory', 'memory', 1, 4, 3, 2, {
        showSwap: true,
        showBreakdown: true,
        history: 60,
        interval: 2000
      }),
      widget('battery', 'battery', 1, 6, 3, 2, {
        showHealth: true,
        showCycles: true,
        showTime: true,
        interval: 15000
      }),
      widget('term', 'terminal', 4, 1, 5, 8, {}),
      widget('processes', 'processes', 9, 1, 4, 4, {
        sortBy: 'cpu',
        limit: 6,
        filter: '',
        interval: 5000
      }),
      widget('disk', 'disk', 9, 5, 4, 2, {
        showIO: true,
        warnAt: 85,
        mounts: [],
        interval: 3000
      }),
      widget('network', 'network', 9, 7, 4, 2, {
        interface: 'auto',
        unit: 'bytes',
        showIP: false,
        history: 60,
        interval: 1500
      })
    ]
  },
  {
    id: 'minimal',
    label: 'Minimal terminal',
    description: 'A full-width terminal with a clock. Add widgets whenever you need them.',
    layout: { ...BASE_LAYOUT },
    widgets: [
      widget('clock', 'clock', 1, 1, 4, 1, {
        seconds: true,
        format24: true,
        showDate: true,
        zones: []
      }),
      widget('term', 'terminal', 1, 2, 12, 7, {})
    ]
  }
]

export function getLayoutPreset(id: LayoutPresetId): LayoutPreset {
  return LAYOUT_PRESETS.find((preset) => preset.id === id) ?? LAYOUT_PRESETS[0]
}

export function matchLayoutPreset(widgets: WidgetInstance[]): LayoutPresetId | null {
  for (const preset of LAYOUT_PRESETS) {
    if (preset.widgets.length !== widgets.length) continue
    const matches = preset.widgets.every(
      (entry, index) =>
        entry.id === widgets[index].id && entry.type === widgets[index].type
    )
    if (matches) return preset.id
  }
  return null
}

export function buildOnboardingConfig(
  base: AppConfig,
  options: {
    interface: InterfaceChoice
    layoutId: LayoutPresetId
    sciFiTheme?: string
  }
): AppConfig {
  const preset = getLayoutPreset(options.layoutId)
  const classic = options.interface === 'classic'
  const fallbackSciFi =
    base.app.theme && base.app.theme !== 'classic' ? base.app.theme : 'tron'
  const sciFiTheme =
    options.sciFiTheme && options.sciFiTheme !== 'classic'
      ? options.sciFiTheme
      : fallbackSciFi
  const theme = classic ? 'classic' : sciFiTheme
  const effects = classic
    ? { ...base.app.effects, glow: 0, scanlines: false }
    : {
        ...base.app.effects,
        glow: base.app.effects.glow > 0 ? base.app.effects.glow : 0.55,
        scanlines: true
      }

  return {
    ...base,
    app: { ...base.app, theme, effects },
    layout: { ...preset.layout },
    widgets: structuredClone(preset.widgets)
  }
}
