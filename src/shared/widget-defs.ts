import { z } from 'zod'
import type { Domain } from './types'
import {
  SERIAL_DEFAULTS,
  isSerialBaudRate,
  isSerialCharset,
  isSerialDataBits,
  isSerialFlowControl,
  isSerialParity,
  isSerialStopBits
} from './serial'
import { PortForwardRuleSchema } from './forward'

const opt = <T extends z.ZodRawShape>(shape: T) => z.object(shape).partial().strict()

const Marker = z
  .object({
    label: z.string(),
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180)
  })
  .strict()

const ProbeTarget = z
  .object({
    name: z.string(),
    url: z.string(),
    expect: z.number().int().min(100).max(599).optional()
  })
  .strict()

const LauncherButton = z
  .object({
    label: z.string(),
    command: z.string(),
    confirm: z.boolean().optional()
  })
  .strict()

export type WidgetDefinition = {
  type: string
  title: string
  description: string
  defaults: Record<string, unknown>
  schema: z.ZodTypeAny
  domains: Domain[]
}

export const WIDGET_LIST: WidgetDefinition[] = [
  {
    type: 'terminal',
    title: 'Terminal',
    description: 'A real Zsh session with tabs, powered by node-pty and xterm.js.',
    defaults: {},
    schema: opt({}),
    domains: []
  },
  {
    type: 'clock',
    title: 'Clock',
    description: 'Local time, date and up to four secondary time zones.',
    defaults: { seconds: true, format24: true, showDate: true, zones: [] },
    schema: opt({
      seconds: z.boolean(),
      format24: z.boolean(),
      showDate: z.boolean(),
      zones: z.array(z.string())
    }),
    domains: []
  },
  {
    type: 'sysinfo',
    title: 'System',
    description: 'Host, OS, kernel, uptime and machine model.',
    defaults: { sections: ['host', 'os', 'uptime', 'model'], showUser: true },
    schema: opt({
      sections: z.array(z.enum(['host', 'os', 'kernel', 'uptime', 'model', 'arch', 'user'])),
      showUser: z.boolean()
    }),
    domains: ['static']
  },
  {
    type: 'cpu',
    title: 'CPU',
    description: 'Total and per-core load, frequency, load average and temperature when exposed.',
    defaults: { perCore: true, showTemp: true, showFreq: true, history: 60, warnAt: 70, interval: 1500 },
    schema: opt({
      perCore: z.boolean(),
      showTemp: z.boolean(),
      showFreq: z.boolean(),
      history: z.number().int().min(10).max(240),
      warnAt: z.number().min(1).max(100),
      interval: z.number().int().min(250).max(10000)
    }),
    domains: ['load', 'cpuSpeed', 'temp']
  },
  {
    type: 'memory',
    title: 'Memory',
    description: 'Used and total memory, active and available, swap and a live sparkline.',
    defaults: { showSwap: true, showBreakdown: true, history: 60, interval: 2000 },
    schema: opt({
      showSwap: z.boolean(),
      showBreakdown: z.boolean(),
      history: z.number().int().min(10).max(240),
      interval: z.number().int().min(250).max(10000)
    }),
    domains: ['mem']
  },
  {
    type: 'processes',
    title: 'Processes',
    description: 'Top processes sorted by CPU or memory.',
    defaults: { sortBy: 'cpu', limit: 6, filter: '', interval: 5000 },
    schema: opt({
      sortBy: z.enum(['cpu', 'mem']),
      limit: z.number().int().min(3).max(20),
      filter: z.string(),
      interval: z.number().int().min(1000).max(60000)
    }),
    domains: ['procs']
  },
  {
    type: 'disk',
    title: 'Disk',
    description: 'Volume usage and read or write throughput.',
    defaults: { showIO: true, warnAt: 85, mounts: [], interval: 3000 },
    schema: opt({
      showIO: z.boolean(),
      warnAt: z.number().min(1).max(100),
      mounts: z.array(z.string()),
      interval: z.number().int().min(500).max(30000)
    }),
    domains: ['fs']
  },
  {
    type: 'network',
    title: 'Network',
    description: 'Interface throughput, totals and local address.',
    defaults: { interface: 'auto', unit: 'bytes', showIP: false, history: 60, interval: 1500 },
    schema: opt({
      interface: z.string(),
      unit: z.enum(['bytes', 'bits']),
      showIP: z.boolean(),
      history: z.number().int().min(10).max(240),
      interval: z.number().int().min(500).max(10000)
    }),
    domains: ['net']
  },
  {
    type: 'filesystem',
    title: 'Filesystem',
    description: 'Directory view that follows the terminal working directory. The pencil icon opens a file editor.',
    defaults: { followTerminal: true, maxEntries: 8, showHidden: false },
    schema: opt({
      followTerminal: z.boolean(),
      maxEntries: z.number().int().min(3).max(30),
      showHidden: z.boolean()
    }),
    domains: []
  },
  {
    type: 'hardware',
    title: 'Hardware',
    description: 'CPU, GPU, displays, memory modules, disks and battery health.',
    defaults: {
      sections: ['cpu', 'gpu', 'displays', 'memory', 'disks', 'battery'],
      compact: true
    },
    schema: opt({
      sections: z.array(
        z.enum(['cpu', 'gpu', 'displays', 'memory', 'disks', 'battery', 'network'])
      ),
      compact: z.boolean()
    }),
    domains: ['static']
  },
  {
    type: 'globe',
    title: 'Globe',
    description: 'Rotating dot globe with markers you define in JSON.',
    defaults: { markers: [], speed: 0.15, density: 1, showLocal: false, showGrid: true },
    schema: opt({
      markers: z.array(Marker),
      speed: z.number().min(0).max(2),
      density: z.number().min(0.4).max(2),
      showLocal: z.boolean(),
      showGrid: z.boolean()
    }),
    domains: []
  },
  {
    type: 'connections',
    title: 'Connections',
    description: 'Active TCP connections with state and owning process.',
    defaults: { limit: 6, states: ['ESTABLISHED'], resolveNames: false, interval: 5000 },
    schema: opt({
      limit: z.number().int().min(3).max(30),
      states: z.array(z.string()),
      resolveNames: z.boolean(),
      interval: z.number().int().min(2000).max(60000)
    }),
    domains: ['connections']
  },
  {
    type: 'wifi',
    title: 'WiFi',
    description: 'SSID, signal, channel, security and link rate when macOS exposes them.',
    defaults: { interface: 'auto', interval: 15000 },
    schema: opt({
      interface: z.string(),
      interval: z.number().int().min(2000).max(120000)
    }),
    domains: ['wifi']
  },
  {
    type: 'battery',
    title: 'Battery',
    description: 'Charge, power state, cycles, health and time remaining.',
    defaults: { showHealth: true, showCycles: true, showTime: true, interval: 15000 },
    schema: opt({
      showHealth: z.boolean(),
      showCycles: z.boolean(),
      showTime: z.boolean(),
      interval: z.number().int().min(2000).max(120000)
    }),
    domains: ['battery']
  },
  {
    type: 'thermal',
    title: 'Thermal',
    description: 'CPU temperature and per-core sensors when the OS exposes them.',
    defaults: { warnAt: 80, interval: 5000 },
    schema: opt({
      warnAt: z.number().min(30).max(110),
      interval: z.number().int().min(1000).max(60000)
    }),
    domains: ['temp']
  },
  {
    type: 'gpu',
    title: 'GPU',
    description: 'Graphics adapter, VRAM and utilization.',
    defaults: { showVram: true, showUtil: true },
    schema: opt({ showVram: z.boolean(), showUtil: z.boolean() }),
    domains: ['static']
  },
  {
    type: 'git',
    title: 'Git',
    description: 'Branch, dirty files, ahead and behind, quick actions and a drawn working tree.',
    defaults: {
      followTerminal: true,
      repoPath: '',
      showRemote: true,
      showLastCommit: true,
      showActions: true,
      showTree: true,
      treeLimit: 40
    },
    schema: opt({
      followTerminal: z.boolean(),
      repoPath: z.string(),
      showRemote: z.boolean(),
      showLastCommit: z.boolean(),
      showActions: z.boolean(),
      showTree: z.boolean(),
      treeLimit: z.number().int().min(5).max(200)
    }),
    domains: []
  },
  {
    type: 'probes',
    title: 'Probes',
    description: 'HTTP endpoints with status and latency.',
    defaults: { targets: [], timeout: 3000 },
    schema: opt({
      targets: z.array(ProbeTarget),
      timeout: z.number().int().min(500).max(15000)
    }),
    domains: []
  },
  {
    type: 'exec',
    title: 'Command',
    description: 'Runs one configured command on an interval and prints its output.',
    defaults: {
      command: '',
      cwd: '',
      interval: 5000,
      format: 'text',
      maxLines: 12
    },
    schema: opt({
      command: z.string(),
      cwd: z.string(),
      interval: z.number().int().min(2000).max(3600000),
      format: z.enum(['text', 'json']),
      jsonPath: z.string(),
      maxLines: z.number().int().min(1).max(200)
    }),
    domains: []
  },
  {
    type: 'logtail',
    title: 'Log Tail',
    description: 'Last lines of a file with optional filter.',
    defaults: { path: '', maxLines: 12, filter: '' },
    schema: opt({
      path: z.string(),
      maxLines: z.number().int().min(1).max(200),
      filter: z.string()
    }),
    domains: []
  },
  {
    type: 'notes',
    title: 'Notes',
    description: 'A local scratchpad saved in the browser profile.',
    defaults: { file: 'notes.md', fontSize: 13, wrap: true },
    schema: opt({
      file: z.string(),
      fontSize: z.number().int().min(9).max(24),
      wrap: z.boolean()
    }),
    domains: []
  },
  {
    type: 'launcher',
    title: 'Launcher',
    description: 'Buttons that type a command into the active terminal.',
    defaults: { buttons: [], confirm: false },
    schema: opt({
      buttons: z.array(LauncherButton),
      confirm: z.boolean()
    }),
    domains: []
  },
  {
    type: 'timer',
    title: 'Timer',
    description: 'Countdown or stopwatch with an optional alert.',
    defaults: { mode: 'countdown', duration: 1500 },
    schema: opt({
      mode: z.enum(['countdown', 'stopwatch']),
      duration: z.number().int().min(10).max(86400)
    }),
    domains: []
  },
  {
    type: 'ambient',
    title: 'Ambient',
    description: 'Matrix rain, starfield or waveform background.',
    defaults: { effect: 'matrix', intensity: 0.6 },
    schema: opt({
      effect: z.enum(['matrix', 'starfield', 'wave']),
      intensity: z.number().min(0.1).max(1)
    }),
    domains: []
  },
  {
    type: 'docker',
    title: 'Docker',
    description: 'Running containers, state and image.',
    defaults: { all: false, limit: 6 },
    schema: opt({
      all: z.boolean(),
      limit: z.number().int().min(3).max(20)
    }),
    domains: []
  },
  {
    type: 'weather',
    title: 'Weather',
    description: 'Current conditions and a short forecast from Open-Meteo.',
    defaults: { lat: 25.2048, lon: 55.2708, units: 'metric', days: 3, label: 'Dubai' },
    schema: opt({
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
      units: z.enum(['metric', 'imperial']),
      days: z.number().int().min(1).max(7),
      label: z.string()
    }),
    domains: []
  },
  {
    type: 'ticker',
    title: 'Ticker',
    description: 'Crypto or custom JSON quotes.',
    defaults: {
      provider: 'coingecko',
      symbols: ['bitcoin', 'ethereum'],
      currency: 'usd',
      url: '',
      jsonPath: ''
    },
    schema: opt({
      provider: z.enum(['coingecko', 'custom']),
      symbols: z.array(z.string()),
      currency: z.string(),
      url: z.string(),
      jsonPath: z.string()
    }),
    domains: []
  },
  {
    type: 'media',
    title: 'Media',
    description: 'Now playing from Spotify or Apple Music, with controls.',
    defaults: { player: 'spotify', showControls: true },
    schema: opt({
      player: z.enum(['spotify', 'music']),
      showControls: z.boolean()
    }),
    domains: []
  },
  {
    type: 'calendar',
    title: 'Calendar',
    description: 'Upcoming events from an ICS feed.',
    defaults: { source: '', days: 7, max: 5 },
    schema: opt({
      source: z.string(),
      days: z.number().int().min(1).max(60),
      max: z.number().int().min(1).max(20)
    }),
    domains: []
  },
  {
    type: 'mail',
    title: 'Mail',
    description: 'Unread count from Apple Mail.',
    defaults: { account: '', max: 1 },
    schema: opt({
      account: z.string(),
      max: z.number().int().min(1).max(10)
    }),
    domains: []
  },
  {
    type: 'kubernetes',
    title: 'Kubernetes',
    description: 'Current context, namespace and pod health.',
    defaults: { context: '', namespace: 'default', limit: 8 },
    schema: opt({
      context: z.string(),
      namespace: z.string(),
      limit: z.number().int().min(3).max(30)
    }),
    domains: []
  },
  {
    type: 'cloud',
    title: 'Cloud',
    description: 'Cloudflare zones or DigitalOcean account status.',
    defaults: { provider: 'cloudflare', tokenRef: 'CLOUDFLARE_API_TOKEN', accountId: '' },
    schema: opt({
      provider: z.enum(['cloudflare', 'digitalocean']),
      tokenRef: z.string(),
      accountId: z.string()
    }),
    domains: []
  },
  {
    type: 'tailscale',
    title: 'Tailscale',
    description: 'VPN status and peers from the Tailscale CLI.',
    defaults: { showPeers: true, limit: 8 },
    schema: opt({
      showPeers: z.boolean(),
      limit: z.number().int().min(3).max(30)
    }),
    domains: []
  },
  {
    type: 'homeassistant',
    title: 'Home Assistant',
    description: 'Entity states from a Home Assistant instance.',
    defaults: { url: '', tokenRef: 'HASS_TOKEN', entities: [], limit: 6 },
    schema: opt({
      url: z.string(),
      tokenRef: z.string(),
      entities: z.array(z.string()),
      limit: z.number().int().min(1).max(20)
    }),
    domains: []
  },
  {
    type: 'keyboard',
    title: 'Keyboard',
    description: 'On-screen keyboard that writes into the active terminal.',
    defaults: { layout: 'qwerty' },
    schema: opt({ layout: z.string() }),
    domains: []
  },
  {
    type: 'themeeditor',
    title: 'Theme Editor',
    description: 'Live color and effect tuning with a copyable theme JSON.',
    defaults: { showExport: true },
    schema: opt({ showExport: z.boolean() }),
    domains: []
  },
  {
    type: 'multiwindow',
    title: 'Windows',
    description: 'Detach any configured widget into its own window.',
    defaults: { widgets: [] },
    schema: opt({ widgets: z.array(z.string()) }),
    domains: []
  },
  {
    type: 'soundfx',
    title: 'Sound',
    description: 'Keypress and alert sounds synthesized in the renderer.',
    defaults: { volume: 0.3, events: ['keypress', 'alert'] },
    schema: opt({
      volume: z.number().min(0).max(1),
      events: z.array(z.enum(['keypress', 'alert']))
    }),
    domains: []
  },
  {
    type: 'portforward',
    title: 'Port Forwarding',
    description: 'SSH tunnels with saved local, remote and dynamic forwarding rules. Start a tunnel in a new terminal tab.',
    defaults: { rules: [] },
    schema: opt({
      rules: z.array(PortForwardRuleSchema).max(100)
    }),
    domains: []
  },
  {
    type: 'serial',
    title: 'Serial',
    description: 'Serial port console with configurable baud rate, framing, flow control and charset.',
    defaults: { ...SERIAL_DEFAULTS },
    schema: opt({
      port: z.string().max(200),
      baudRate: z.number().int().refine(isSerialBaudRate, 'Unsupported baud rate'),
      charset: z.string().refine(isSerialCharset, 'Unsupported charset'),
      dataBits: z.number().int().refine(isSerialDataBits, 'Data bits must be 5, 6, 7 or 8'),
      stopBits: z.number().int().refine(isSerialStopBits, 'Stop bits must be 1 or 2'),
      flowControl: z.string().refine(isSerialFlowControl, 'Unsupported flow control'),
      parity: z.string().refine(isSerialParity, 'Parity must be none, odd or even')
    }),
    domains: []
  },
  {
    type: 'vault',
    title: 'SSH Vault',
    description: 'Saved SSH hosts, keys, snippets and known hosts. Double-click a host to connect in the active terminal.',
    defaults: { tab: 'hosts', showSidebar: true },
    schema: opt({
      tab: z.enum(['hosts', 'keys', 'snippets', 'known']),
      showSidebar: z.boolean()
    }),
    domains: []
  }
]

export const WIDGETS: Record<string, WidgetDefinition> = Object.fromEntries(
  WIDGET_LIST.map((widget) => [widget.type, widget])
)
