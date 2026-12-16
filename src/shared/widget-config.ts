import {
  SERIAL_BAUD_RATES,
  SERIAL_CHARSETS,
  SERIAL_DATA_BITS,
  SERIAL_FLOW_CONTROLS,
  SERIAL_PARITIES,
  SERIAL_STOP_BITS
} from './serial'

export type ConfigOption = {
  value: string
  label: string
}

export type ItemFieldSpec = {
  kind: 'text' | 'number' | 'toggle' | 'select'
  key: string
  label: string
  placeholder?: string
  mono?: boolean
  min?: number
  max?: number
  step?: number
  options?: ConfigOption[]
  optional?: boolean
  numeric?: boolean
}

export type ConfigFieldSpec =
  | { kind: 'toggle'; key: string; label: string; hint?: string }
  | {
      kind: 'number'
      key: string
      label: string
      min?: number
      max?: number
      step?: number
      placeholder?: string
      hint?: string
    }
  | {
      kind: 'text'
      key: string
      label: string
      placeholder?: string
      mono?: boolean
      hint?: string
      maxLength?: number
    }
  | {
      kind: 'select'
      key: string
      label: string
      options: ConfigOption[]
      numeric?: boolean
      hint?: string
    }
  | {
      kind: 'tags'
      key: string
      label: string
      placeholder?: string
      addLabel?: string
      hint?: string
      mono?: boolean
    }
  | {
      kind: 'checklist'
      key: string
      label: string
      options: ConfigOption[]
      hint?: string
    }
  | {
      kind: 'items'
      key: string
      label: string
      hint?: string
      addLabel?: string
      emptyText?: string
      itemLabelKey?: string
      newItem: Record<string, unknown>
      fields: ItemFieldSpec[]
    }

function options(values: string[]): ConfigOption[] {
  return values.map((value) => ({
    value,
    label: value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, ' ')
  }))
}

export const WIDGET_CONFIG_SPECS: Record<string, ConfigFieldSpec[]> = {
  clock: [
    { kind: 'toggle', key: 'seconds', label: 'Show seconds' },
    { kind: 'toggle', key: 'format24', label: '24 hour clock' },
    { kind: 'toggle', key: 'showDate', label: 'Show date' },
    {
      kind: 'tags',
      key: 'zones',
      label: 'Time zones',
      placeholder: 'Europe/Rome',
      addLabel: 'ADD ZONE',
      hint: 'IANA time zone names such as Europe/Rome or America/New_York. Up to four are shown.'
    }
  ],
  sysinfo: [
    {
      kind: 'checklist',
      key: 'sections',
      label: 'Sections',
      options: options(['host', 'os', 'kernel', 'uptime', 'model', 'arch', 'user'])
    }
  ],
  cpu: [
    { kind: 'toggle', key: 'perCore', label: 'Per-core load' },
    { kind: 'toggle', key: 'showTemp', label: 'Show temperature' },
    { kind: 'toggle', key: 'showFreq', label: 'Show frequency' },
    { kind: 'number', key: 'warnAt', label: 'Warning threshold', min: 1, max: 100, step: 1, hint: 'Percent' },
    { kind: 'number', key: 'history', label: 'History points', min: 10, max: 240, step: 10 },
    { kind: 'number', key: 'interval', label: 'Refresh interval', min: 250, max: 10000, step: 250, hint: 'Milliseconds' }
  ],
  memory: [
    { kind: 'toggle', key: 'showSwap', label: 'Show swap' },
    { kind: 'toggle', key: 'showBreakdown', label: 'Show active and cached memory' },
    { kind: 'number', key: 'history', label: 'History points', min: 10, max: 240, step: 10 },
    { kind: 'number', key: 'interval', label: 'Refresh interval', min: 250, max: 10000, step: 250, hint: 'Milliseconds' }
  ],
  processes: [
    {
      kind: 'select',
      key: 'sortBy',
      label: 'Sort by',
      options: [
        { value: 'cpu', label: 'CPU' },
        { value: 'mem', label: 'Memory' }
      ]
    },
    { kind: 'number', key: 'limit', label: 'Max rows', min: 3, max: 20, step: 1 },
    { kind: 'text', key: 'filter', label: 'Filter', placeholder: 'php, node, nginx', mono: true },
    { kind: 'number', key: 'interval', label: 'Refresh interval', min: 1000, max: 60000, step: 500, hint: 'Milliseconds' }
  ],
  disk: [
    { kind: 'toggle', key: 'showIO', label: 'Show read and write throughput' },
    { kind: 'number', key: 'warnAt', label: 'Warning threshold', min: 1, max: 100, step: 1, hint: 'Percent' },
    {
      kind: 'tags',
      key: 'mounts',
      label: 'Mounts',
      placeholder: '/Volumes/Data',
      addLabel: 'ADD MOUNT',
      hint: 'Leave empty to show the three largest volumes. Add mount points to pin specific ones.',
      mono: true
    },
    { kind: 'number', key: 'interval', label: 'Refresh interval', min: 500, max: 30000, step: 500, hint: 'Milliseconds' }
  ],
  network: [
    { kind: 'text', key: 'interface', label: 'Interface', placeholder: 'auto or en0', mono: true },
    {
      kind: 'select',
      key: 'unit',
      label: 'Rate unit',
      options: [
        { value: 'bytes', label: 'Bytes per second' },
        { value: 'bits', label: 'Bits per second' }
      ]
    },
    { kind: 'toggle', key: 'showIP', label: 'Show local IPv4 address' },
    { kind: 'number', key: 'history', label: 'History points', min: 10, max: 240, step: 10 },
    { kind: 'number', key: 'interval', label: 'Refresh interval', min: 500, max: 10000, step: 250, hint: 'Milliseconds' }
  ],
  filesystem: [
    { kind: 'number', key: 'maxEntries', label: 'Max entries', min: 3, max: 30, step: 1 },
    { kind: 'toggle', key: 'showHidden', label: 'Show hidden files' }
  ],
  hardware: [
    {
      kind: 'checklist',
      key: 'sections',
      label: 'Sections',
      options: options(['cpu', 'gpu', 'displays', 'memory', 'disks', 'battery', 'network'])
    },
    { kind: 'toggle', key: 'compact', label: 'Compact layout' }
  ],
  globe: [
    {
      kind: 'items',
      key: 'markers',
      label: 'Markers',
      addLabel: 'ADD MARKER',
      emptyText: 'No markers yet. Add a label and coordinates.',
      itemLabelKey: 'label',
      newItem: { label: '', lat: 0, lon: 0 },
      fields: [
        { kind: 'text', key: 'label', label: 'Label', placeholder: 'Dubai' },
        { kind: 'number', key: 'lat', label: 'Latitude', min: -90, max: 90, step: 0.1 },
        { kind: 'number', key: 'lon', label: 'Longitude', min: -180, max: 180, step: 0.1 }
      ]
    },
    { kind: 'number', key: 'speed', label: 'Rotation speed', min: 0, max: 2, step: 0.05 },
    { kind: 'number', key: 'density', label: 'Dot density', min: 0.4, max: 2, step: 0.1 },
    { kind: 'toggle', key: 'showLocal', label: 'Show local marker' },
    { kind: 'toggle', key: 'showGrid', label: 'Show grid' }
  ],
  connections: [
    { kind: 'number', key: 'limit', label: 'Max rows', min: 3, max: 30, step: 1 },
    {
      kind: 'checklist',
      key: 'states',
      label: 'Connection states',
      options: options([
        'ESTABLISHED',
        'LISTEN',
        'SYN_SENT',
        'SYN_RECV',
        'FIN_WAIT_1',
        'FIN_WAIT_2',
        'CLOSE_WAIT',
        'CLOSING',
        'LAST_ACK',
        'TIME_WAIT',
        'CLOSED'
      ]),
      hint: 'Leave all unchecked to show every state.'
    },
    { kind: 'number', key: 'interval', label: 'Refresh interval', min: 2000, max: 60000, step: 1000, hint: 'Milliseconds' }
  ],
  wifi: [
    { kind: 'text', key: 'interface', label: 'Interface', placeholder: 'auto or en0', mono: true },
    { kind: 'number', key: 'interval', label: 'Refresh interval', min: 2000, max: 120000, step: 1000, hint: 'Milliseconds' }
  ],
  battery: [
    { kind: 'toggle', key: 'showHealth', label: 'Show health' },
    { kind: 'toggle', key: 'showCycles', label: 'Show cycle count' },
    { kind: 'toggle', key: 'showTime', label: 'Show time remaining' },
    { kind: 'number', key: 'interval', label: 'Refresh interval', min: 2000, max: 120000, step: 1000, hint: 'Milliseconds' }
  ],
  thermal: [
    { kind: 'number', key: 'warnAt', label: 'Warning threshold', min: 30, max: 110, step: 1, hint: 'Degrees Celsius' },
    { kind: 'number', key: 'interval', label: 'Refresh interval', min: 1000, max: 60000, step: 1000, hint: 'Milliseconds' }
  ],
  gpu: [
    { kind: 'toggle', key: 'showVram', label: 'Show VRAM' },
    { kind: 'toggle', key: 'showUtil', label: 'Show utilization' }
  ],
  git: [
    {
      kind: 'text',
      key: 'repoPath',
      label: 'Repository path',
      placeholder: '~/Sites/app or leave empty to follow the terminal',
      mono: true,
      hint: 'Leave empty to use the active terminal working directory.'
    },
    { kind: 'toggle', key: 'showRemote', label: 'Show remote state' },
    { kind: 'toggle', key: 'showLastCommit', label: 'Show last commit' },
    { kind: 'toggle', key: 'showActions', label: 'Show action buttons' },
    { kind: 'toggle', key: 'showTree', label: 'Show working tree' },
    { kind: 'number', key: 'treeLimit', label: 'Tree row limit', min: 5, max: 200, step: 5 }
  ],
  probes: [
    {
      kind: 'items',
      key: 'targets',
      label: 'Probe targets',
      addLabel: 'ADD TARGET',
      emptyText: 'No targets yet. Add an HTTP endpoint to monitor.',
      itemLabelKey: 'name',
      newItem: { name: '', url: '', expect: 200 },
      fields: [
        { kind: 'text', key: 'name', label: 'Name', placeholder: 'API' },
        { kind: 'text', key: 'url', label: 'URL', placeholder: 'https://example.com/health', mono: true },
        { kind: 'number', key: 'expect', label: 'Expected status', min: 100, max: 599, step: 1, optional: true }
      ]
    },
    { kind: 'number', key: 'timeout', label: 'Timeout', min: 500, max: 15000, step: 500, hint: 'Milliseconds' }
  ],
  exec: [
    { kind: 'text', key: 'command', label: 'Command', placeholder: 'git status --short', mono: true },
    { kind: 'text', key: 'cwd', label: 'Working directory', placeholder: 'Leave empty to follow the terminal', mono: true },
    { kind: 'number', key: 'interval', label: 'Refresh interval', min: 2000, max: 3600000, step: 1000, hint: 'Milliseconds' },
    {
      kind: 'select',
      key: 'format',
      label: 'Output format',
      options: [
        { value: 'text', label: 'Plain text' },
        { value: 'json', label: 'JSON with path' }
      ]
    },
    { kind: 'text', key: 'jsonPath', label: 'JSON path', placeholder: 'data.status', mono: true, hint: 'Dot notation, only used for JSON output.' },
    { kind: 'number', key: 'maxLines', label: 'Max lines', min: 1, max: 200, step: 1 }
  ],
  logtail: [
    { kind: 'text', key: 'path', label: 'Log file path', placeholder: '/var/log/system.log', mono: true },
    { kind: 'number', key: 'maxLines', label: 'Max lines', min: 1, max: 200, step: 1 },
    { kind: 'text', key: 'filter', label: 'Filter', placeholder: 'ERROR', mono: true }
  ],
  notes: [
    { kind: 'text', key: 'file', label: 'Note key', placeholder: 'notes.md', mono: true },
    { kind: 'number', key: 'fontSize', label: 'Font size', min: 9, max: 24, step: 1 },
    { kind: 'toggle', key: 'wrap', label: 'Wrap lines' }
  ],
  launcher: [
    { kind: 'toggle', key: 'confirm', label: 'Confirm every command before running' },
    {
      kind: 'items',
      key: 'buttons',
      label: 'Buttons',
      addLabel: 'ADD BUTTON',
      emptyText: 'No buttons yet. Add a label and a command.',
      itemLabelKey: 'label',
      newItem: { label: '', command: '', confirm: false },
      fields: [
        { kind: 'text', key: 'label', label: 'Label', placeholder: 'GIT STATUS' },
        { kind: 'text', key: 'command', label: 'Command', placeholder: 'git status', mono: true },
        { kind: 'toggle', key: 'confirm', label: 'Confirm this button' }
      ]
    }
  ],
  timer: [
    {
      kind: 'select',
      key: 'mode',
      label: 'Mode',
      options: [
        { value: 'countdown', label: 'Countdown' },
        { value: 'stopwatch', label: 'Stopwatch' }
      ]
    },
    { kind: 'number', key: 'duration', label: 'Countdown duration', min: 10, max: 86400, step: 10, hint: 'Seconds' }
  ],
  ambient: [
    {
      kind: 'select',
      key: 'effect',
      label: 'Effect',
      options: [
        { value: 'matrix', label: 'Matrix rain' },
        { value: 'starfield', label: 'Starfield' },
        { value: 'wave', label: 'Waveform' }
      ]
    },
    { kind: 'number', key: 'intensity', label: 'Intensity', min: 0.1, max: 1, step: 0.05 }
  ],
  docker: [
    { kind: 'toggle', key: 'all', label: 'Show stopped containers' },
    { kind: 'number', key: 'limit', label: 'Max rows', min: 3, max: 20, step: 1 }
  ],
  weather: [
    { kind: 'text', key: 'label', label: 'Place label', placeholder: 'Dubai' },
    { kind: 'number', key: 'lat', label: 'Latitude', min: -90, max: 90, step: 0.0001 },
    { kind: 'number', key: 'lon', label: 'Longitude', min: -180, max: 180, step: 0.0001 },
    {
      kind: 'select',
      key: 'units',
      label: 'Units',
      options: [
        { value: 'metric', label: 'Metric' },
        { value: 'imperial', label: 'Imperial' }
      ]
    },
    { kind: 'number', key: 'days', label: 'Forecast days', min: 1, max: 7, step: 1 }
  ],
  ticker: [
    {
      kind: 'select',
      key: 'provider',
      label: 'Provider',
      options: [
        { value: 'coingecko', label: 'CoinGecko' },
        { value: 'custom', label: 'Custom JSON endpoint' }
      ]
    },
    {
      kind: 'tags',
      key: 'symbols',
      label: 'CoinGecko ids',
      placeholder: 'bitcoin',
      addLabel: 'ADD SYMBOL',
      hint: 'Coin ids such as bitcoin or ethereum, used with the CoinGecko provider.',
      mono: true
    },
    { kind: 'text', key: 'currency', label: 'Currency', placeholder: 'usd', mono: true },
    { kind: 'text', key: 'url', label: 'Custom endpoint URL', placeholder: 'https://api.example.com/prices', mono: true, hint: 'Only used with the custom provider.' },
    { kind: 'text', key: 'jsonPath', label: 'Custom JSON path', placeholder: 'data.prices', mono: true, hint: 'Dot notation for the custom provider.' }
  ],
  media: [
    {
      kind: 'select',
      key: 'player',
      label: 'Player',
      options: [
        { value: 'spotify', label: 'Spotify' },
        { value: 'music', label: 'Apple Music' }
      ]
    },
    { kind: 'toggle', key: 'showControls', label: 'Show playback controls' }
  ],
  calendar: [
    { kind: 'text', key: 'source', label: 'ICS feed URL', placeholder: 'https://example.com/calendar.ics', mono: true },
    { kind: 'number', key: 'days', label: 'Days ahead', min: 1, max: 60, step: 1 },
    { kind: 'number', key: 'max', label: 'Max events', min: 1, max: 20, step: 1 }
  ],
  mail: [
    { kind: 'text', key: 'account', label: 'Mail account', placeholder: 'Leave empty for all inboxes', hint: 'Apple Mail account name. Letters, numbers, spaces, dots, dashes and underscores only.' },
    { kind: 'number', key: 'max', label: 'Max accounts', min: 1, max: 10, step: 1 }
  ],
  kubernetes: [
    { kind: 'text', key: 'context', label: 'Context', placeholder: 'Leave empty for current context', mono: true },
    { kind: 'text', key: 'namespace', label: 'Namespace', placeholder: 'default', mono: true },
    { kind: 'number', key: 'limit', label: 'Max pods', min: 3, max: 30, step: 1 }
  ],
  cloud: [
    {
      kind: 'select',
      key: 'provider',
      label: 'Provider',
      options: [
        { value: 'cloudflare', label: 'Cloudflare' },
        { value: 'digitalocean', label: 'DigitalOcean' }
      ]
    },
    { kind: 'text', key: 'tokenRef', label: 'Token environment variable', placeholder: 'CLOUDFLARE_API_TOKEN', mono: true, hint: 'Name of the environment variable that holds the API token.' },
    { kind: 'text', key: 'accountId', label: 'Account id', placeholder: 'Optional', mono: true }
  ],
  tailscale: [
    { kind: 'toggle', key: 'showPeers', label: 'Show peers' },
    { kind: 'number', key: 'limit', label: 'Max peers', min: 3, max: 30, step: 1 }
  ],
  homeassistant: [
    { kind: 'text', key: 'url', label: 'Instance URL', placeholder: 'http://homeassistant.local:8123', mono: true },
    { kind: 'text', key: 'tokenRef', label: 'Token environment variable', placeholder: 'HASS_TOKEN', mono: true },
    {
      kind: 'tags',
      key: 'entities',
      label: 'Entity ids',
      placeholder: 'sensor.temperature',
      addLabel: 'ADD ENTITY',
      hint: 'Leave empty to show the first entities returned by Home Assistant.',
      mono: true
    },
    { kind: 'number', key: 'limit', label: 'Max entities', min: 1, max: 20, step: 1 }
  ],
  themeeditor: [{ kind: 'toggle', key: 'showExport', label: 'Show theme export hint' }],
  multiwindow: [
    {
      kind: 'tags',
      key: 'widgets',
      label: 'Detachable widget ids',
      placeholder: 'cpu',
      addLabel: 'ADD WIDGET ID',
      hint: 'Leave empty to allow detaching every detachable widget.',
      mono: true
    }
  ],
  soundfx: [
    { kind: 'number', key: 'volume', label: 'Default volume', min: 0, max: 1, step: 0.05 },
    {
      kind: 'checklist',
      key: 'events',
      label: 'Default sound events',
      options: [
        { value: 'keypress', label: 'Keypress' },
        { value: 'alert', label: 'Alert' }
      ]
    }
  ],
  serial: [
    { kind: 'text', key: 'port', label: 'Default serial port', placeholder: '/dev/cu.usbserial-0001', mono: true },
    {
      kind: 'select',
      key: 'baudRate',
      label: 'Baud rate',
      numeric: true,
      options: SERIAL_BAUD_RATES.map((rate) => ({ value: String(rate), label: `${rate} baud` }))
    },
    { kind: 'select', key: 'charset', label: 'Charset', options: SERIAL_CHARSETS.map((entry) => ({ value: entry.value, label: entry.label })) },
    { kind: 'select', key: 'dataBits', label: 'Data bits', numeric: true, options: SERIAL_DATA_BITS.map((bits) => ({ value: String(bits), label: `${bits} data bits` })) },
    { kind: 'select', key: 'stopBits', label: 'Stop bits', numeric: true, options: SERIAL_STOP_BITS.map((bits) => ({ value: String(bits), label: `${bits} stop bit${bits === 1 ? '' : 's'}` })) },
    { kind: 'select', key: 'flowControl', label: 'Flow control', options: SERIAL_FLOW_CONTROLS.map((entry) => ({ value: entry.value, label: entry.label })) },
    { kind: 'select', key: 'parity', label: 'Parity', options: SERIAL_PARITIES.map((entry) => ({ value: entry.value, label: entry.label })) }
  ],
  vault: [
    {
      kind: 'select',
      key: 'tab',
      label: 'Default tab',
      options: [
        { value: 'hosts', label: 'Hosts' },
        { value: 'keys', label: 'Keys' },
        { value: 'snippets', label: 'Snippets' },
        { value: 'known', label: 'Known hosts' }
      ]
    },
    { kind: 'toggle', key: 'showSidebar', label: 'Show sidebar navigation' }
  ]
}

export function getWidgetConfigFields(type: string): ConfigFieldSpec[] | null {
  const fields = WIDGET_CONFIG_SPECS[type]
  return fields && fields.length > 0 ? fields : null
}

function sanitizeItem(
  fields: ItemFieldSpec[],
  input: Record<string, unknown>
): Record<string, unknown> {
  const item: Record<string, unknown> = { ...input }
  for (const field of fields) {
    const value = item[field.key]
    const empty =
      value === undefined ||
      value === null ||
      (typeof value === 'string' && value.trim() === '')

    if (empty) {
      if (field.optional) delete item[field.key]
      else if (typeof value === 'string') item[field.key] = value.trim()
      continue
    }

    if (field.kind === 'text' || field.kind === 'select') {
      if (field.numeric) {
        const parsed = typeof value === 'number' ? value : Number(value)
        if (Number.isFinite(parsed)) item[field.key] = parsed
      } else if (typeof value === 'string') {
        item[field.key] = value.trim()
      }
    } else if (field.kind === 'number') {
      const parsed = typeof value === 'number' ? value : Number(String(value).trim())
      if (Number.isFinite(parsed)) item[field.key] = parsed
      else if (field.optional) delete item[field.key]
    }
  }
  return item
}

export function sanitizeWidgetOptions(
  fields: ConfigFieldSpec[],
  input: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...input }

  for (const field of fields) {
    const value = result[field.key]

    if (field.kind === 'tags') {
      if (value === undefined) continue
      const list = Array.isArray(value) ? value : []
      result[field.key] = list
        .map((entry) => String(entry ?? '').trim())
        .filter((entry) => entry.length > 0)
      continue
    }

    if (field.kind === 'items') {
      if (value === undefined) continue
      const list = Array.isArray(value) ? value : []
      result[field.key] = list
        .filter(
          (entry): entry is Record<string, unknown> =>
            !!entry && typeof entry === 'object' && !Array.isArray(entry)
        )
        .map((entry) => sanitizeItem(field.fields, entry))
      continue
    }

    if (field.kind === 'select' && field.numeric) {
      if (value === undefined || value === null || value === '') continue
      const parsed = typeof value === 'number' ? value : Number(value)
      if (Number.isFinite(parsed)) result[field.key] = parsed
      continue
    }

    if (field.kind === 'number') {
      if (value === undefined || value === null || value === '') {
        delete result[field.key]
        continue
      }
      if (typeof value === 'string') {
        const parsed = Number(value.trim())
        if (Number.isFinite(parsed)) result[field.key] = parsed
        else delete result[field.key]
      }
    }
  }

  return result
}
