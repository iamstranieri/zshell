import { lazy, Suspense, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMetric, useSeries } from '../metrics'
import {
  useTerminalCwd,
  cdInTerminal,
  getActiveTerminalSession,
  openTerminalTab
} from '../terminal'
import { useNow } from '../components/ui'
import { Bar, Chip, Empty, KV, Loading, Sparkline, cx } from '../components/ui'
import {
  baseName,
  clamp,
  formatBytes,
  formatClock,
  formatDate,
  formatRate,
  formatUptime,
  formatZone,
  shortPath
} from '../format'
import { useInfo } from '../app-context'
import { detectEditorLanguage } from '../../shared/editor-languages'
import type { EditorFileTarget } from '../editor/FileEditorPopover'
import type { WidgetProps } from './types'

const FileEditorPopover = lazy(() =>
  import('../editor/FileEditorPopover').then((module) => ({
    default: module.FileEditorPopover
  }))
)

function asData(sample: { ok: boolean; data?: unknown } | undefined): any {
  return sample?.ok ? sample.data : null
}

export function ClockWidget({ options }: WidgetProps) {
  const now = useNow(1000)
  const date = new Date(now)
  const zones: string[] = Array.isArray(options.zones) ? options.zones.slice(0, 4) : []
  const dayPercent =
    ((date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds()) / 86400) * 100

  return (
    <div className="clock">
      <div className="clock-time">{formatClock(date, options.format24, options.seconds)}</div>
      <div className="clock-meta">
        {options.showDate ? <div className="clock-date">{formatDate(date)}</div> : null}
        <div className="clock-foot">
          <div className="micro-row">
            <span>DAY</span>
            <span className="mono">{dayPercent.toFixed(1)}%</span>
          </div>
          <Bar value={dayPercent} height={3} />
        </div>
      </div>
      {zones.length > 0 ? (
        <div className="clock-zones">
          {zones.map((zone) => (
            <div className="clock-zone" key={zone}>
              <span>{zone.split('/').pop()?.replace(/_/g, ' ')}</span>
              <span className="mono">{formatZone(date, zone)}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function SysinfoWidget({ options }: WidgetProps) {
  const sample = useMetric('static', 60000)
  const data = asData(sample)

  if (!data) return <Loading />

  const os = data.osInfo ?? {}
  const system = data.system ?? {}
  const sections: string[] = Array.isArray(options.sections) ? options.sections : []
  const rows: Array<{ key: string; label: string; value: string }> = []
  const add = (key: string, label: string, value: string): void => {
    if (sections.includes(key) && value) rows.push({ key, label, value })
  }

  add('host', 'HOST', os.hostname ?? data.hostname ?? '')
  add('os', 'OS', `${os.distro ?? os.platform ?? ''} ${os.release ?? ''}`.trim())
  add('kernel', 'KERNEL', os.kernel ?? '')
  add('uptime', 'UPTIME', formatUptime(data.time?.uptime ?? 0))
  add('model', 'MODEL', `${system.manufacturer ?? ''} ${system.model ?? ''}`.trim())
  add('arch', 'ARCH', os.arch ?? '')
  add('user', 'USER', data.user ?? '')

  return (
    <div className="rows sysinfo">
      {rows.map((row) => (
        <KV key={row.key} label={row.label} value={row.value} />
      ))}
      {rows.length === 0 ? <Empty>NO SECTIONS SELECTED</Empty> : null}
    </div>
  )
}

export function CpuWidget({ options }: WidgetProps) {
  const { sample, series } = useSeries(
    'load',
    Number(options.interval) || 1000,
    (data) => (data as any)?.currentLoad ?? 0,
    options.history
  )
  const speed = asData(useMetric('cpuSpeed', 1000))
  const temp = asData(useMetric('temp', 5000))
  const data = asData(sample)

  if (!data) return <Loading />

  const load = clamp(data.currentLoad ?? 0, 0, 100)
  const warnAt = Number(options.warnAt) || 70
  const tone = load >= warnAt ? 'danger' : load >= warnAt * 0.7 ? 'warn' : 'accent'
  const cores: number[] = Array.isArray(data.cpus) ? data.cpus : []
  const loadavg: number[] = Array.isArray(data.loadavg) ? data.loadavg : []

  return (
    <div className="cpu">
      <div className="stat-line">
        <span className={cx('big', `tone-${tone}`)}>{Math.round(load)}%</span>
        {options.showFreq && speed?.avg ? (
          <Chip tone="dim">{Number(speed.avg).toFixed(2)} GHz</Chip>
        ) : null}
        {options.showTemp && temp?.available ? (
          <Chip tone={temp.main >= warnAt ? 'danger' : 'dim'}>{Math.round(temp.main)} C</Chip>
        ) : null}
      </div>
      <Bar value={load} tone={tone === 'accent' ? 'accent' : tone} />
      <Sparkline values={series} height={26} />
      {options.perCore && cores.length > 0 ? (
        <div className="core-grid">
          {cores.slice(0, 16).map((core, index) => (
            <div className="core" key={index} title={`P${index + 1}: ${Math.round(core)}%`}>
              <div className="core-track">
                <span
                  className={cx(
                    'core-fill',
                    core >= warnAt && 'is-danger',
                    core >= warnAt * 0.7 && core < warnAt && 'is-warn'
                  )}
                  style={{ height: `${clamp(core, 2, 100)}%` }}
                />
              </div>
              <span className="core-index">{index + 1}</span>
            </div>
          ))}
        </div>
      ) : null}
      {loadavg.length > 0 ? (
        <div className="micro-row">
          <span>LOAD</span>
          <span className="mono">{loadavg.map((value) => value.toFixed(2)).join('  ')}</span>
        </div>
      ) : null}
    </div>
  )
}

export function MemoryWidget({ options }: WidgetProps) {
  const { sample, series } = useSeries(
    'mem',
    Number(options.interval) || 1000,
    (data) => ((data as any)?.used / Math.max(1, (data as any)?.total)) * 100,
    options.history
  )
  const data = asData(sample)

  if (!data) return <Loading />

  const total = data.total || 1
  const used = data.used || 0
  const percent = clamp((used / total) * 100, 0, 100)
  const tone = percent >= 90 ? 'danger' : percent >= 75 ? 'warn' : 'accent'

  return (
    <div className="memory">
      <div className="stat-line">
        <span className={cx('big', `tone-${tone}`)}>{formatBytes(used)}</span>
        <span className="muted">/ {formatBytes(total)}</span>
      </div>
      <Bar value={percent} tone={tone} />
      <Sparkline values={series} height={24} />
      {options.showBreakdown ? (
        <div className="rows compact">
          <KV label="ACTIVE" value={formatBytes(data.active ?? 0)} />
          <KV label="AVAILABLE" value={formatBytes(data.available ?? 0)} />
          <KV label="CACHED" value={formatBytes(data.buffcache ?? 0)} />
        </div>
      ) : null}
      {options.showSwap && data.swaptotal > 0 ? (
        <div className="swap">
          <div className="micro-row">
            <span>SWAP</span>
            <span className="mono">
              {formatBytes(data.swapused)} / {formatBytes(data.swaptotal)}
            </span>
          </div>
          <Bar value={(data.swapused / data.swaptotal) * 100} height={4} tone="warn" />
        </div>
      ) : null}
    </div>
  )
}

export function ProcessesWidget({ options }: WidgetProps) {
  const data = asData(useMetric('procs', Number(options.interval) || 3000))
  if (!data) return <Loading />

  const filter = String(options.filter ?? '').toLowerCase()
  const list: any[] = Array.isArray(data.list) ? data.list : []
  const filtered = filter
    ? list.filter(
        (process) =>
          String(process.name).toLowerCase().includes(filter) ||
          String(process.command).toLowerCase().includes(filter)
      )
    : list

  const sorted = [...filtered].sort((a, b) =>
    options.sortBy === 'mem' ? b.mem - a.mem : b.cpu - a.cpu
  )
  const rows = sorted.slice(0, options.limit)

  return (
    <div className="procs">
      <div className="table-head procs-row">
        <span>PROCESS</span>
        <span>CPU</span>
        <span>MEM</span>
      </div>
      <div className="table-body">
        {rows.map((process) => (
          <div className="procs-row" key={process.pid}>
            <span className="proc-name" title={process.command}>
              {process.name}
            </span>
            <span
              className={cx(
                'mono',
                process.cpu >= 50 && 'tone-danger',
                process.cpu >= 20 && process.cpu < 50 && 'tone-warn'
              )}
            >
              {process.cpu.toFixed(1)}
            </span>
            <span className="mono muted">{process.mem.toFixed(1)}</span>
          </div>
        ))}
        {rows.length === 0 ? <Empty>NO MATCHING PROCESS</Empty> : null}
      </div>
      <div className="micro-row">
        <span>{data.running} RUNNING</span>
        <span>{data.all} TOTAL</span>
      </div>
    </div>
  )
}

export function DiskWidget({ options }: WidgetProps) {
  const data = asData(useMetric('fs', Number(options.interval) || 2000))
  if (!data) return <Loading />

  const all: any[] = Array.isArray(data.volumes) ? data.volumes : []
  const mounts: string[] = Array.isArray(options.mounts) ? options.mounts : []
  const volumes = (
    mounts.length > 0 ? all.filter((volume) => mounts.includes(volume.mount)) : all
  )
    .filter((volume) => volume.size > 0 && !String(volume.mount).startsWith('/System/Volumes/'))
    .sort((a, b) => {
      if (a.mount === '/') return -1
      if (b.mount === '/') return 1
      return b.size - a.size
    })
    .slice(0, 3)

  const warnAt = Number(options.warnAt) || 85

  return (
    <div className="disk">
      {volumes.map((volume) => {
        const tone = volume.use >= warnAt ? 'danger' : volume.use >= warnAt - 10 ? 'warn' : 'accent'
        const label =
          volume.mount === '/'
            ? 'ROOT'
            : String(volume.fs).startsWith('//')
              ? `NET ${baseName(volume.mount)}`
              : baseName(volume.mount) || volume.mount
        return (
          <div className="volume" key={`${volume.fs}-${volume.mount}`}>
            <div className="micro-row">
              <span>{String(label).toUpperCase()}</span>
              <span className="mono">
                {formatBytes(volume.used)} / {formatBytes(volume.size)}
              </span>
            </div>
            <Bar value={volume.use} tone={tone} />
          </div>
        )
      })}
      {volumes.length === 0 ? <Empty>NO VOLUMES</Empty> : null}
      {options.showIO ? (
        <div className="io-row">
          <span>
            <span className="io-label">READ</span>
            <span className="mono">{formatRate(data.io?.rx_sec ?? 0)}</span>
          </span>
          <span>
            <span className="io-label">WRITE</span>
            <span className="mono">{formatRate(data.io?.wx_sec ?? 0)}</span>
          </span>
        </div>
      ) : null}
    </div>
  )
}

function pickInterface(data: any, requested: string): any {
  const interfaces: any[] = Array.isArray(data?.interfaces) ? data.interfaces : []
  if (requested && requested !== 'auto') {
    return interfaces.find((entry) => entry.iface === requested) ?? interfaces[0]
  }
  return (
    interfaces.find((entry) => entry.iface === data?.default) ??
    interfaces.find((entry) => entry.iface !== 'lo0') ??
    interfaces[0]
  )
}

export function NetworkWidget({ options }: WidgetProps) {
  const { sample, series } = useSeries(
    'net',
    Number(options.interval) || 1000,
    (data) => {
      const entry = pickInterface(data, options.interface)
      return entry ? entry.rx_sec + entry.tx_sec : 0
    },
    options.history
  )
  const data = asData(sample)

  if (!data) return <Loading />
  const entry = pickInterface(data, options.interface)
  if (!entry) return <Empty>NO INTERFACE</Empty>

  const unit = options.unit === 'bits' ? 'bits' : 'bytes'

  return (
    <div className="network">
      <div className="stat-line">
        <span className="big">{formatRate(entry.rx_sec, unit)}</span>
        <Chip tone="dim">{entry.iface}</Chip>
      </div>
      <div className="net-pair">
        <div>
          <span className="net-label tone-ok">RX</span>
          <span className="mono">{formatRate(entry.rx_sec, unit)}</span>
        </div>
        <div>
          <span className="net-label tone-warn">TX</span>
          <span className="mono">{formatRate(entry.tx_sec, unit)}</span>
        </div>
      </div>
      <Sparkline values={series} height={26} />
      {options.showIP && entry.ip4 ? (
        <div className="micro-row">
          <span>ADDRESS</span>
          <span className="mono">{entry.ip4}</span>
        </div>
      ) : null}
      <div className="micro-row">
        <span>TOTAL</span>
        <span className="mono">
          {formatBytes(entry.rx_bytes)} / {formatBytes(entry.tx_bytes)}
        </span>
      </div>
    </div>
  )
}

export function FilesystemWidget({ options }: WidgetProps) {
  const { cwd, known } = useTerminalCwd()
  const info = useInfo()
  const [override, setOverride] = useState<string | null>(null)
  const [feedback, setFeedback] = useState('')
  const [limit, setLimit] = useState(() => Number(options.maxEntries) || 8)
  const [editorFile, setEditorFile] = useState<EditorFileTarget | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [state, setState] = useState<{
    path: string
    entries: any[]
    error?: string
    loading: boolean
  }>({ path: '', entries: [], loading: false })

  useEffect(() => {
    setOverride(null)
  }, [cwd])

  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => setFeedback(''), 1800)
    return () => clearTimeout(timer)
  }, [feedback])

  const target = override ?? (known ? cwd : '')

  useEffect(() => {
    setLimit(Number(options.maxEntries) || 8)
  }, [target, options.maxEntries])

  useEffect(() => {
    if (!target) return
    let cancelled = false
    setState((previous) => ({ ...previous, loading: true }))

    window.zshell.fs
      .list(target, options.showHidden)
      .then((result) => {
        if (!cancelled) {
          setState({
            path: result.path,
            entries: result.entries,
            error: result.error,
            loading: false
          })
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({
            path: target,
            entries: [],
            error: error instanceof Error ? error.message : String(error),
            loading: false
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [target, options.showHidden, refresh])

  if (!target) return <Empty>WAITING FOR TERMINAL CWD</Empty>
  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>

  const entries = state.entries.slice(0, limit)
  const remaining = state.entries.length - entries.length
  const parent = target.split('/').slice(0, -1).join('/') || '/'

  const jump = async (path: string, name: string): Promise<void> => {
    const session = getActiveTerminalSession()
    if (session) {
      let remote = false
      try {
        remote = await window.zshell.pty.isRemote(session)
      } catch {
        remote = false
      }
      if (remote && getActiveTerminalSession() === session) {
        const opened = openTerminalTab(path)
        setFeedback(opened ? `NEW TAB ${name}` : 'NO ACTIVE TERMINAL')
        return
      }
    }
    const sent = cdInTerminal(path)
    setFeedback(sent ? `CD ${name}` : 'NO ACTIVE TERMINAL')
  }

  return (
    <div className="files">
      <div className="fs-bar">
        <span className="fs-path" title={state.path || target}>
          {shortPath(state.path || target, info.home)}
        </span>
        {feedback ? <span className="fs-feedback">{feedback}</span> : null}
        {override ? (
          <button
            type="button"
            className="mini-button"
            onClick={() => setOverride(null)}
            title="Follow terminal again"
          >
            FOLLOW
          </button>
        ) : null}
        <button type="button" className="mini-button" onClick={() => setOverride(parent)}>
          UP
        </button>
      </div>
      <div className="fs-list">
        {entries.map((entry) => {
          const rowMain = (
            <>
              <span className="fs-mark">{entry.isDir ? 'D' : 'F'}</span>
              <span className="fs-name">{entry.name}</span>
              <span className="fs-size mono">{entry.isDir ? '' : formatBytes(entry.size)}</span>
            </>
          )
          return (
            <div className={cx('fs-row', entry.isDir && 'is-dir')} key={entry.path}>
              {entry.isDir ? (
                <button
                  type="button"
                  className="fs-open"
                  onClick={() => setOverride(entry.path)}
                  title={entry.path}
                >
                  {rowMain}
                </button>
              ) : (
                <div className="fs-open fs-file" title={entry.path}>
                  {rowMain}
                </div>
              )}
              {entry.isDir ? (
                <button
                  type="button"
                  className="fs-jump"
                  aria-label={`cd to ${entry.name} in the active terminal or a new local tab when remote`}
                  title={known ? `cd ${entry.path} (opens a local tab when SSH is active)` : 'Terminal not ready'}
                  disabled={!known}
                  onClick={() => void jump(entry.path, entry.name)}
                >
                  <span className="fs-jump-icon" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  className="fs-edit"
                  aria-label={`Edit ${entry.name} in the file editor`}
                  title={`Edit in editor (${detectEditorLanguage(entry.path).name})`}
                  onClick={() =>
                    setEditorFile({ path: entry.path, name: entry.name })
                  }
                >
                  <svg
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M11.2 2.3a1.4 1.4 0 0 1 2 2L5.6 11.9l-2.8.8.8-2.8 7.6-7.6Z" />
                    <path d="M10 3.6l2.4 2.4" />
                  </svg>
                </button>
              )}
            </div>
          )
        })}
        {entries.length === 0 && !state.loading ? <Empty>EMPTY DIRECTORY</Empty> : null}
        {remaining > 0 ? (
          <button
            type="button"
            className="fs-more"
            onClick={() => setLimit(state.entries.length)}
          >
            +{remaining} MORE
          </button>
        ) : null}
      </div>
      {editorFile
        ? createPortal(
            <Suspense
              fallback={
                <div className="editor-overlay" role="presentation">
                  <div className="editor-panel">
                    <div className="editor-state">
                      <div className="editor-state-title">LOADING EDITOR</div>
                    </div>
                  </div>
                </div>
              }
            >
              <FileEditorPopover
                key={editorFile.path}
                file={editorFile}
                onClose={() => {
                  setEditorFile(null)
                  setRefresh((value) => value + 1)
                }}
              />
            </Suspense>,
            document.body
          )
        : null}
    </div>
  )
}

export function HardwareWidget({ options }: WidgetProps) {
  const data = asData(useMetric('static', 60000))
  const battery = asData(useMetric('battery', 10000))
  if (!data) return <Loading />

  const sections: string[] = Array.isArray(options.sections) ? options.sections : []
  const cpu = data.cpu ?? {}
  const graphics = data.graphics ?? {}
  const controllers: any[] = Array.isArray(graphics.controllers) ? graphics.controllers : []
  const displays: any[] = Array.isArray(graphics.displays) ? graphics.displays : []
  const memLayout: any[] = Array.isArray(data.memLayout) ? data.memLayout : []
  const disks: any[] = Array.isArray(data.diskLayout) ? data.diskLayout : []
  const network: any[] = Array.isArray(data.networkInterfaces) ? data.networkInterfaces : []

  const mainDisplay = displays.find((display) => display.main) ?? displays[0]
  const memoryTotal = memLayout.reduce((sum, module) => sum + (module.size ?? 0), 0)
  const diskTotal = disks.reduce((sum, disk) => sum + (disk.size ?? 0), 0)
  const gpu = controllers[0]
  const health =
    battery?.hasBattery && battery.designedCapacity > 0
      ? (battery.maxCapacity / battery.designedCapacity) * 100
      : null

  return (
    <div className="hardware">
      {sections.includes('cpu') ? (
        <div className="hw-block">
          <div className="hw-label">PROCESSOR</div>
          <div className="hw-value">{[cpu.manufacturer, cpu.brand].filter(Boolean).join(' ')}</div>
          <div className="micro-row">
            <span>
              {cpu.physicalCores ?? '?'}C / {cpu.cores ?? '?'}T
            </span>
            <span className="mono">{cpu.speed ? `${cpu.speed} GHz` : ''}</span>
          </div>
        </div>
      ) : null}

      {sections.includes('gpu') ? (
        <div className="hw-block">
          <div className="hw-label">GRAPHICS</div>
          <div className="hw-value">{gpu?.model ?? 'NO GPU DATA'}</div>
          {options.compact ? null : (
            <div className="micro-row">
              <span>{options.showVram && gpu?.vram ? formatBytes(gpu.vram * 1024 * 1024) : ''}</span>
              <span className="mono">
                {options.showUtil && gpu?.utilizationGpu >= 0 ? `${gpu.utilizationGpu}%` : ''}
              </span>
            </div>
          )}
        </div>
      ) : null}

      {sections.includes('displays') ? (
        <div className="hw-block">
          <div className="hw-label">DISPLAY</div>
          <div className="hw-value">
            {mainDisplay
              ? `${mainDisplay.resolutionX ?? mainDisplay.currentResX ?? 0} x ${
                  mainDisplay.resolutionY ?? mainDisplay.currentResY ?? 0
                }`
              : 'NO DISPLAY DATA'}
          </div>
          <div className="micro-row">
            <span>{displays.length} PANEL{displays.length === 1 ? '' : 'S'}</span>
            <span className="mono">
              {mainDisplay?.refreshRate ? `${mainDisplay.refreshRate} Hz` : ''}
            </span>
          </div>
        </div>
      ) : null}

      {sections.includes('memory') ? (
        <div className="hw-block">
          <div className="hw-label">MEMORY</div>
          <div className="hw-value">{formatBytes(memoryTotal)}</div>
          <div className="micro-row">
            <span>{memLayout.length} MODULES</span>
            <span className="mono">
              {memLayout[0]?.type ?? ''} {memLayout[0]?.clockSpeed ? `${memLayout[0].clockSpeed} MHz` : ''}
            </span>
          </div>
        </div>
      ) : null}

      {sections.includes('disks') ? (
        <div className="hw-block">
          <div className="hw-label">STORAGE</div>
          <div className="hw-value">{formatBytes(diskTotal)}</div>
          <div className="micro-row">
            <span>{disks.length} DEVICE{disks.length === 1 ? '' : 'S'}</span>
            <span className="mono">{disks[0]?.name ?? ''}</span>
          </div>
        </div>
      ) : null}

      {sections.includes('battery') && battery?.hasBattery ? (
        <div className="hw-block">
          <div className="hw-label">BATTERY</div>
          <div className="hw-value">
            {Math.round(battery.percent)}%
            {health !== null ? <span className="muted"> / {health.toFixed(0)}% health</span> : null}
          </div>
          <div className="micro-row">
            <span>{battery.cycleCount} CYCLES</span>
            <span className="mono">{battery.isCharging ? 'CHARGING' : 'DISCHARGING'}</span>
          </div>
        </div>
      ) : null}

      {sections.includes('network') ? (
        <div className="hw-block">
          <div className="hw-label">NETWORK</div>
          <div className="hw-value">{network.length} INTERFACES</div>
          <div className="micro-row">
            <span className="mono">
              {network
                .filter((entry) => !entry.internal)
                .map((entry) => entry.iface)
                .slice(0, 4)
                .join('  ')}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  )
}
