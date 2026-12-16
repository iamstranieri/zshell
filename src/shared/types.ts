export type Domain =
  | 'load'
  | 'cpuSpeed'
  | 'mem'
  | 'fs'
  | 'net'
  | 'procs'
  | 'battery'
  | 'temp'
  | 'connections'
  | 'wifi'
  | 'static'

export type GridRect = {
  col: number
  row: number
  w: number
  h: number
}

export type WidgetInstance = {
  id: string
  type: string
  grid: GridRect
  options: Record<string, unknown>
  issue?: string
}

export type WindowSettings = {
  width: number
  height: number
  fullscreen: boolean
}

export type TopbarSettings = {
  brand: string
  segments: string[]
}

export type EffectsSettings = {
  glow: number
  scanlines: boolean
  boot: boolean
}

export type AppSettings = {
  theme: string
  fontScale: number
  window: WindowSettings
  topbar: TopbarSettings
  effects: EffectsSettings
  pauseWhenHidden: boolean
}

export type TerminalSettings = {
  shell: string
  args: string[]
  cwd: string
  fontFamily: string
  fontSize: number
  lineHeight: number
  cursorStyle: 'block' | 'underline' | 'bar'
  cursorBlink: boolean
  scrollback: number
  renderer: 'webgl' | 'canvas' | 'dom'
  macOptionIsMeta: boolean
  shellIntegration: boolean
}

export type LayoutSettings = {
  columns: number
  rows: number
  gap: number
  padding: number
}

export type Workspace = {
  name: string
  label: string
  match?: {
    cwd: string[]
  }
  theme?: string
  effects?: Partial<EffectsSettings>
  layout?: LayoutSettings
  widgets?: WidgetInstance[]
}

export type IncidentSeverity = 'warn' | 'danger'

export type IncidentAction = {
  label: string
  command: string
  confirm?: boolean
}

export type IncidentRule = {
  id: string
  label: string
  severity: IncidentSeverity
  metric?: 'cpu' | 'mem' | 'disk' | 'battery'
  above?: number
  below?: number
  process?: string
  running?: boolean
  probe?: {
    name?: string
    url: string
    expect?: number
  }
  for?: number
  message?: string
  actions?: IncidentAction[]
}

export type WorkspaceState = {
  manual: string | null
}

export type AppConfig = {
  version: number
  preset?: string
  app: AppSettings
  terminal: TerminalSettings
  layout: LayoutSettings
  widgets: WidgetInstance[]
  workspaces: Workspace[]
  incidents: IncidentRule[]
}

export type ConfigIssue = {
  path: string
  message: string
}

export type TerminalTheme = {
  background: string
  foreground: string
  cursor: string
  cursorAccent: string
  selectionBackground: string
  palette: string[]
}

export type ThemeVariant = 'sci-fi' | 'classic'

export type Theme = {
  name: string
  label: string
  variant?: ThemeVariant
  colors: Record<string, string>
  terminal: TerminalTheme
  effects: {
    glow: number
    scanlines: number
  }
}

export type OnboardingStatus = {
  shouldShow: boolean
  fresh: boolean
  completed: boolean
}

export type ConfigPayload = {
  config: AppConfig
  path: string
  errors: ConfigIssue[]
  warnings: ConfigIssue[]
  theme: Theme
  workspace: WorkspaceState
}

export type AppInfo = {
  home: string
  hostname: string
  platform: string
  arch: string
  version: string
  electron: string
  node: string
  configPath: string
  userData: string
  startedAt: number
}

export type ConfigSaveResult = {
  ok: boolean
  payload: ConfigPayload
  errors: ConfigIssue[]
}

export type UpdateChannel = 'npm' | 'homebrew' | 'dmg' | 'dev'

export type UpdateInfo = {
  current: string
  latest: string | null
  available: boolean
  channel: UpdateChannel
  command: string | null
  releasesUrl: string
  checkedAt: number
  error?: string
}

export type PtyCreateOptions = {
  shell: string
  args: string[]
  cwd: string
  cols: number
  rows: number
  shellIntegration?: boolean
}

export type PtyRemoteInfo = {
  program: string
  label: string
}

export type PtySession = {
  id: string
  pid: number
  cwd: string
}

export type SerialParity = 'none' | 'odd' | 'even'

export type SerialFlowControl = 'none' | 'rtscts' | 'dsrdtr' | 'xonxoff'

export type SerialCharset = 'utf-8' | 'ascii' | 'latin1' | 'utf-16le' | 'utf-16be'

export type SerialDataBits = 5 | 6 | 7 | 8

export type SerialStopBits = 1 | 2

export type SerialSettings = {
  port: string
  baudRate: number
  charset: SerialCharset
  dataBits: SerialDataBits
  stopBits: SerialStopBits
  flowControl: SerialFlowControl
  parity: SerialParity
}

export type SerialOpenInput = SerialSettings & {
  id: string
}

export type SerialPortInfo = {
  path: string
  label: string
}

export type SerialListResult = {
  ports: SerialPortInfo[]
  error?: string
}

export type SerialOpenResult = {
  ok: boolean
  error?: string
}

export type SerialWriteResult = {
  ok: boolean
  error?: string
}

export type SerialCloseResult = {
  ok: boolean
}

export type SerialDataEvent = {
  id: string
  data: string
}

export type SerialClosedEvent = {
  id: string
  error?: string
}

export type PtyDataEvent = {
  id: string
  data: string
}

export type PtyExitEvent = {
  id: string
  exitCode: number
}

export type PtyCwdEvent = {
  id: string
  cwd: string
}

export type MetricSample = {
  domain: Domain
  ok: boolean
  data?: unknown
  error?: string
  ts: number
}

export type ExecRequest = {
  command: string
  cwd?: string
  timeout?: number
}

export type ExecResult = {
  code: number
  stdout: string
  stderr: string
  duration: number
  error?: string
}

export type HttpGetRequest = {
  url: string
  authEnv?: string
  authPrefix?: string
  headers?: Record<string, string>
  timeout?: number
}

export type HttpGetResponse = {
  status: number
  body: string
  latency: number
}

export type ProbeResult = {
  ok: boolean
  status: number
  latency: number
  error?: string
}

export type FsEntry = {
  name: string
  path: string
  isDir: boolean
  size: number
  mtime: number
}

export type FsListResult = {
  path: string
  entries: FsEntry[]
  error?: string
}

export type FsReadResult = {
  ok: boolean
  path: string
  content: string
  size: number
  mtime: number
  eol: '\n' | '\r\n'
  error?: string
}

export type FsWriteOptions = {
  expectedMtime?: number
  force?: boolean
}

export type FsWriteResult = {
  ok: boolean
  path: string
  size: number
  mtime: number
  conflict?: boolean
  error?: string
}

export type ForwardKind = 'local' | 'remote' | 'dynamic'

export type PortForwardRule = {
  id: string
  kind: ForwardKind
  label: string
  hostId?: string
  host: string
  localPort?: number
  remotePort?: number
  bindAddress: string
  destAddress: string
  destPort?: number
}

export type MediaState = {
  ok: boolean
  player: string
  title?: string
  artist?: string
  album?: string
  playing?: boolean
  error?: string
}

export type MediaControl = 'playpause' | 'next' | 'previous'

export type EditCommand =
  | 'cut'
  | 'copy'
  | 'paste'
  | 'pasteAndMatchStyle'
  | 'delete'
  | 'selectAll'
  | 'undo'
  | 'redo'

export type Unsubscribe = () => void

export type VaultTab = 'hosts' | 'keys' | 'snippets' | 'known'

export type VaultKeySource = 'ssh-dir' | 'imported' | 'generated'

export type VaultKey = {
  id: string
  label: string
  path: string
  publicKeyPath?: string
  publicKey?: string
  type: string
  bits: number
  fingerprint: string
  comment: string
  source: VaultKeySource
  createdAt: number
  exists?: boolean
}

export type VaultOs =
  | 'debian'
  | 'ubuntu'
  | 'alpine'
  | 'arch'
  | 'fedora'
  | 'redhat'
  | 'suse'
  | 'linux'
  | 'macos'
  | 'freebsd'
  | 'openbsd'
  | 'netbsd'
  | 'windows'

export type VaultHost = {
  id: string
  label: string
  host: string
  user: string
  port: number
  keyId: string
  group: string
  notes: string
  createdAt: number
  os?: VaultOs | null
  osLabel?: string
  osDetectedAt?: number
  hasPassword?: boolean
}

export type VaultSnippet = {
  id: string
  label: string
  command: string
  description: string
  createdAt: number
}

export type VaultData = {
  version: number
  hosts: VaultHost[]
  keys: VaultKey[]
  snippets: VaultSnippet[]
}

export type KnownHostEntry = {
  line: string
  hosts: string[]
  hashed: boolean
  marker: string
  keyType: string
  comment: string
  fingerprint: string
}

export type VaultPaths = {
  vault: string
  keys: string
  knownHosts: string
  sshConfig: string
}

export type VaultPayload = {
  vault: VaultData
  keys: VaultKey[]
  knownHosts: KnownHostEntry[]
  paths: VaultPaths
}

export type VaultResult = {
  ok: boolean
  payload: VaultPayload
  error?: string
  info?: string
  id?: string
  canceled?: boolean
}

export type VaultHostInput = {
  id?: string
  label: string
  host: string
  user: string
  port: number
  keyId?: string
  group?: string
  notes?: string
  password?: string
  clearPassword?: boolean
}

export type VaultHostOsInput = {
  id: string
  os: string
  label?: string
}

export type VaultSnippetInput = {
  id?: string
  label: string
  command: string
  description?: string
}

export type VaultKeyGenerateInput = {
  label: string
  type: 'ed25519' | 'rsa'
  bits?: number
  comment?: string
  passphrase?: string
}

export type VaultKeyTextInput = {
  label: string
  privateKey: string
  publicKey?: string
}

export type VaultScanInput = {
  host: string
  port?: number
}

export type ZShellApi = {
  config: {
    get: () => Promise<ConfigPayload>
    reload: () => Promise<ConfigPayload>
    save: (config: AppConfig) => Promise<ConfigSaveResult>
    open: () => Promise<void>
    onChanged: (callback: (payload: ConfigPayload) => void) => Unsubscribe
  }
  workspace: {
    activate: (manual: string | null) => Promise<ConfigPayload>
  }
  themes: {
    list: () => Promise<Theme[]>
  }
  update: {
    check: (force?: boolean) => Promise<UpdateInfo>
  }
  app: {
    info: () => Promise<AppInfo>
    openExternal: (url: string) => Promise<void>
    clipboardRead: () => Promise<string>
    clipboardWrite: (text: string) => Promise<void>
    getPathForFile: (file: File) => string
    detachWidget: (id: string) => Promise<void>
    onboarding: () => Promise<OnboardingStatus>
    completeOnboarding: () => Promise<{ ok: boolean }>
    onFocusToggle: (callback: () => void) => Unsubscribe
    onWorkspacePicker: (callback: () => void) => Unsubscribe
    onSettings: (callback: () => void) => Unsubscribe
    onOpenOnboarding: (callback: () => void) => Unsubscribe
    onEditCommand: (callback: (command: EditCommand) => void) => Unsubscribe
  }
  pty: {
    create: (options: PtyCreateOptions) => Promise<PtySession>
    input: (id: string, data: string) => void
    resize: (id: string, cols: number, rows: number) => void
    dispose: (id: string) => void
    onData: (callback: (event: PtyDataEvent) => void) => Unsubscribe
    onExit: (callback: (event: PtyExitEvent) => void) => Unsubscribe
    onCwd: (callback: (event: PtyCwdEvent) => void) => Unsubscribe
    isRemote: (id: string) => Promise<boolean>
    remoteInfo: (id: string) => Promise<PtyRemoteInfo | null>
  }
  metrics: {
    subscribe: (id: string, domain: Domain, interval: number) => void
    unsubscribe: (id: string) => void
    onData: (callback: (sample: MetricSample) => void) => Unsubscribe
  }
  exec: {
    run: (request: ExecRequest) => Promise<ExecResult>
  }
  http: {
    get: (request: HttpGetRequest) => Promise<HttpGetResponse>
    probe: (url: string, timeout?: number) => Promise<ProbeResult>
  }
  fs: {
    list: (path: string, showHidden: boolean) => Promise<FsListResult>
    tail: (path: string, maxLines: number) => Promise<string[]>
    read: (path: string) => Promise<FsReadResult>
    write: (path: string, content: string, options?: FsWriteOptions) => Promise<FsWriteResult>
  }
  media: {
    get: (player: string) => Promise<MediaState>
    control: (player: string, action: MediaControl) => Promise<{ ok: boolean; error?: string }>
  }
  window: {
    detach: (id: string) => Promise<void>
    close: () => void
    minimize: () => void
    toggleFullscreen: () => void
  }
  serial: {
    list: () => Promise<SerialListResult>
    open: (input: SerialOpenInput) => Promise<SerialOpenResult>
    write: (id: string, data: string) => Promise<SerialWriteResult>
    close: (id: string) => Promise<SerialCloseResult>
    onData: (callback: (event: SerialDataEvent) => void) => Unsubscribe
    onClosed: (callback: (event: SerialClosedEvent) => void) => Unsubscribe
  }
  vault: {
    get: () => Promise<VaultPayload>
    saveHost: (input: VaultHostInput) => Promise<VaultResult>
    setHostOs: (input: VaultHostOsInput) => Promise<VaultResult>
    armPassword: (hostId: string, sessionId: string) => Promise<boolean>
    deleteHost: (id: string) => Promise<VaultResult>
    saveSnippet: (input: VaultSnippetInput) => Promise<VaultResult>
    deleteSnippet: (id: string) => Promise<VaultResult>
    importSshConfig: () => Promise<VaultResult>
    importKey: () => Promise<VaultResult>
    importKeyText: (input: VaultKeyTextInput) => Promise<VaultResult>
    generateKey: (input: VaultKeyGenerateInput) => Promise<VaultResult>
    deleteKey: (id: string) => Promise<VaultResult>
    removeKnownHosts: (lines: string[]) => Promise<VaultResult>
    scanKnownHost: (input: VaultScanInput) => Promise<VaultResult>
    onChanged: (callback: (payload: VaultPayload) => void) => Unsubscribe
  }
}
