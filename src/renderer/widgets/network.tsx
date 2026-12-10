import { useMetric } from '../metrics'
import { Bar, Chip, Empty, Loading } from '../components/ui'
import { clamp } from '../format'
import type { WidgetProps } from './types'

function asData(sample: { ok: boolean; data?: unknown } | undefined): any {
  return sample?.ok ? sample.data : null
}

export function ConnectionsWidget({ options }: WidgetProps) {
  const sample = useMetric('connections', Number(options.interval) || 5000)
  const data = asData(sample)
  if (!data) return <Loading />

  const states: string[] = Array.isArray(options.states) ? options.states : []
  const list: any[] = Array.isArray(data) ? data : []
  const filtered = states.length
    ? list.filter((connection) => states.includes(connection.state))
    : list
  const rows = filtered.slice(0, options.limit)

  return (
    <div className="connections">
      <div className="table-head conn-row">
        <span>PROCESS</span>
        <span>PEER</span>
        <span>STATE</span>
      </div>
      <div className="table-body">
        {rows.map((connection, index) => (
          <div className="conn-row" key={`${connection.localPort}-${connection.peerPort}-${index}`}>
            <span className="proc-name" title={connection.process}>
              {connection.process || connection.pid || '--'}
            </span>
            <span className="mono conn-peer" title={connection.peerAddress}>
              {connection.peerAddress}:{connection.peerPort}
            </span>
            <span className="mono muted">{connection.state}</span>
          </div>
        ))}
        {rows.length === 0 ? <Empty>NO CONNECTIONS</Empty> : null}
      </div>
      <div className="micro-row">
        <span>{filtered.length} MATCHING</span>
        <span>{list.length} TOTAL</span>
      </div>
    </div>
  )
}

export function WifiWidget({ options }: WidgetProps) {
  const sample = useMetric('wifi', Number(options.interval) || 10000)
  const data = asData(sample)
  if (!data) return <Loading />
  if (!data.available) {
    return (
      <div className="wifi">
        <Empty>{String(data.reason ?? 'WIFI UNAVAILABLE').toUpperCase()}</Empty>
        <div className="hint-line">MACOS MAY REQUIRE LOCATION PERMISSION FOR SSID</div>
      </div>
    )
  }

  const connections: any[] = Array.isArray(data.connections) ? data.connections : []
  const filtered = options.interface && options.interface !== 'auto'
    ? connections.filter((connection) => connection.iface === options.interface)
    : connections

  if (filtered.length === 0) return <Empty>NO WIFI CONNECTION</Empty>

  const connection = filtered[0]
  const quality = Number.isFinite(connection.quality)
    ? clamp(connection.quality, 0, 100)
    : connection.signalLevel
      ? clamp(2 * (connection.signalLevel + 100), 0, 100)
      : 0

  return (
    <div className="wifi">
      <div className="stat-line">
        <span className="hw-value">{connection.ssid || 'HIDDEN NETWORK'}</span>
        <Chip tone={quality > 60 ? 'ok' : quality > 30 ? 'warn' : 'danger'}>
          {connection.signalLevel ? `${connection.signalLevel} dBm` : `${Math.round(quality)}%`}
        </Chip>
      </div>
      <Bar value={quality} tone={quality > 60 ? 'ok' : quality > 30 ? 'warn' : 'danger'} />
      <div className="rows compact">
        <div className="micro-row">
          <span>INTERFACE</span>
          <span className="mono">{connection.iface ?? '--'}</span>
        </div>
        <div className="micro-row">
          <span>CHANNEL</span>
          <span className="mono">{connection.channel ?? '--'}</span>
        </div>
        <div className="micro-row">
          <span>SECURITY</span>
          <span className="mono">{connection.security ?? '--'}</span>
        </div>
        <div className="micro-row">
          <span>TX RATE</span>
          <span className="mono">{connection.txRate ? `${connection.txRate} Mbps` : '--'}</span>
        </div>
      </div>
      {filtered.length > 1 ? (
        <div className="micro-row">
          <span>{filtered.length} NETWORKS</span>
          <span className="mono">{filtered.map((entry) => entry.ssid).slice(0, 2).join('  ')}</span>
        </div>
      ) : null}
    </div>
  )
}
