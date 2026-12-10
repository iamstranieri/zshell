import type { ReactElement } from 'react'
import type { AppConfig, AppInfo, Theme, Workspace } from '../../shared/types'
import { useMetric } from '../metrics'
import { cx, useNow } from './ui'
import { formatClock, formatUptime } from '../format'
import { VersionMenu } from './VersionMenu'

export function Topbar({
  config,
  info,
  theme,
  focusMode,
  workspace,
  onOpenWorkspaces,
  onOpenSettings,
  onToggleFocus
}: {
  config: AppConfig
  info: AppInfo
  theme: Theme
  focusMode: boolean
  workspace: Workspace | null
  onOpenWorkspaces: () => void
  onOpenSettings: () => void
  onToggleFocus: () => void
}): ReactElement {
  const now = useNow(1000)
  const battery = useMetric('battery', 10000)
  const wifi = useMetric('wifi', 10000)
  const statics = useMetric('static', 60000)
  const load = useMetric('load', 2000)
  const date = new Date(now)

  const staticData = statics?.ok ? (statics.data as any) : null
  const batteryData = battery?.ok ? (battery.data as any) : null
  const wifiData = wifi?.ok ? (wifi.data as any) : null
  const loadData = load?.ok ? (load.data as any) : null

  const segments = config.app.topbar.segments

  const valueFor = (segment: string): { label: string; value: string } => {
    switch (segment) {
      case 'host':
        return { label: 'HOST', value: info.hostname.toUpperCase() }
      case 'uptime':
        return {
          label: 'UPTIME',
          value: formatUptime(
            staticData?.time?.uptime ?? Math.floor((Date.now() - info.startedAt) / 1000)
          )
        }
      case 'wifi': {
        const connection = wifiData?.available ? wifiData.connections?.[0] : null
        return {
          label: 'WIFI',
          value: connection?.ssid
            ? connection.ssid.toUpperCase()
            : connection?.quality
              ? `${connection.quality}%`
              : '--'
        }
      }
      case 'battery':
        return {
          label: 'BATT',
          value: batteryData?.hasBattery ? `${Math.round(batteryData.percent)}%` : 'AC'
        }
      case 'clock':
        return { label: 'TIME', value: formatClock(date, true, true) }
      case 'cpu':
        return {
          label: 'CPU',
          value: loadData?.currentLoad !== undefined ? `${Math.round(loadData.currentLoad)}%` : '--'
        }
      case 'user':
        return { label: 'USER', value: String(staticData?.user ?? '').toUpperCase() || '--' }
      case 'theme':
        return { label: 'THEME', value: theme.label.toUpperCase() }
      default:
        return { label: segment.toUpperCase(), value: '--' }
    }
  }

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark">Z</span>
        <span className="brand-name">{config.app.topbar.brand}</span>
        <span className="brand-rule" />
      </div>

      <div className="topbar-segments">
        {segments.map((segment) => {
          const { label, value } = valueFor(segment)
          return (
            <div className="top-segment" key={segment}>
              <span className="top-label">{label}</span>
              <span className="top-value">{value}</span>
            </div>
          )
        })}
      </div>

      <div className="topbar-actions">
        <VersionMenu />
        {config.workspaces.length > 0 ? (
          <button
            type="button"
            className="top-button workspace-button"
            onClick={onOpenWorkspaces}
            title="Switch workspace (Cmd+Shift+P)"
          >
            <span className="workspace-button-label">WORKSPACE</span>
            <span className="workspace-button-value">
              {workspace ? workspace.label.toUpperCase() : 'AUTO'}
            </span>
          </button>
        ) : null}
        <button
          type="button"
          className={cx('top-button', focusMode && 'is-active')}
          onClick={onToggleFocus}
          title="Toggle focus mode"
        >
          FOCUS
        </button>
        <button
          type="button"
          className="top-button"
          onClick={onOpenSettings}
          title="Open settings (Cmd+Shift+,)"
        >
          SETTINGS
        </button>
      </div>
    </header>
  )
}
