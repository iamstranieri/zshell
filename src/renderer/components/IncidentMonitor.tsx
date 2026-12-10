import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import type { Domain, IncidentRule, MetricSample } from '../../shared/types'
import { writeToTerminal } from '../terminal'
import { cx } from './ui'

type ProbeState = {
  ok: boolean
  status: number
  latency: number
  error?: string
  ts: number
}

type ActiveIncident = {
  rule: IncidentRule
  since: number
  value: string
  detail: string
}

const METRIC_DOMAIN: Record<string, Domain> = {
  cpu: 'load',
  mem: 'mem',
  disk: 'fs',
  battery: 'battery'
}

const DOMAIN_INTERVAL: Partial<Record<Domain, number>> = {
  load: 2000,
  mem: 3000,
  fs: 8000,
  battery: 15000,
  procs: 5000
}

function domainsFor(rules: IncidentRule[]): Domain[] {
  const domains = new Set<Domain>()
  for (const rule of rules) {
    if (rule.metric) domains.add(METRIC_DOMAIN[rule.metric])
    if (rule.process) domains.add('procs')
  }
  return [...domains]
}

function metricValue(
  rule: IncidentRule,
  samples: Record<string, MetricSample>
): { value: number | null; display: string } {
  const sample = rule.metric ? samples[METRIC_DOMAIN[rule.metric]] : undefined
  if (!sample?.ok) return { value: null, display: '--' }
  const data = sample.data as any

  switch (rule.metric) {
    case 'cpu':
      return {
        value: typeof data?.currentLoad === 'number' ? data.currentLoad : null,
        display: `${Math.round(data?.currentLoad ?? 0)}%`
      }
    case 'mem': {
      const total = Number(data?.total ?? 0)
      const used = Number(data?.used ?? 0)
      const value = total > 0 ? (used / total) * 100 : null
      return { value, display: value === null ? '--' : `${Math.round(value)}%` }
    }
    case 'disk': {
      const volumes = Array.isArray(data?.volumes) ? data.volumes : []
      const value = volumes.reduce(
        (max: number, volume: any) => Math.max(max, Number(volume?.use ?? 0)),
        0
      )
      return { value, display: `${Math.round(value)}%` }
    }
    case 'battery':
      return data?.hasBattery
        ? { value: Number(data?.percent ?? 0), display: `${Math.round(data?.percent ?? 0)}%` }
        : { value: null, display: '--' }
    default:
      return { value: null, display: '--' }
  }
}

function evaluate(
  rule: IncidentRule,
  samples: Record<string, MetricSample>,
  probes: Record<string, ProbeState>
): { breached: boolean; value: string; detail: string } {
  if (rule.probe) {
    const state = probes[rule.id]
    if (!state) return { breached: false, value: '--', detail: 'WAITING FOR PROBE' }
    const expected = rule.probe.expect ?? 200
    const breached = !state.ok || state.status !== expected
    return {
      breached,
      value: state.ok ? String(state.status) : 'DOWN',
      detail: state.error || `HTTP ${state.status} / EXPECT ${expected}`
    }
  }

  if (rule.process) {
    const sample = samples.procs
    if (!sample?.ok) return { breached: false, value: '--', detail: 'WAITING FOR PROCESS LIST' }
    const list = Array.isArray((sample.data as any)?.list) ? (sample.data as any).list : []
    const needle = rule.process.toLowerCase()
    const present = list.some((process: any) => {
      const name = String(process?.name ?? '').toLowerCase()
      const command = String(process?.command ?? '').toLowerCase()
      return name.includes(needle) || command.includes(needle)
    })
    const shouldRun = rule.running !== false
    return {
      breached: shouldRun ? !present : present,
      value: present ? 'RUNNING' : 'MISSING',
      detail: present ? `${rule.process} IS RUNNING` : `${rule.process} IS NOT RUNNING`
    }
  }

  const metric = metricValue(rule, samples)
  if (metric.value === null) {
    return { breached: false, value: metric.display, detail: 'METRIC UNAVAILABLE' }
  }

  const above = rule.above !== undefined ? metric.value > rule.above : null
  const below = rule.below !== undefined ? metric.value < rule.below : null
  const breached = above === true || below === true
  const threshold =
    rule.above !== undefined
      ? `ABOVE ${rule.above}%`
      : rule.below !== undefined
        ? `BELOW ${rule.below}%`
        : ''

  return {
    breached,
    value: metric.display,
    detail: `${String(rule.metric).toUpperCase()} ${threshold}`
  }
}

function sameIncidents(a: ActiveIncident[], b: ActiveIncident[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (incident, index) =>
        incident.rule.id === b[index].rule.id && incident.value === b[index].value
    )
  )
}

export function IncidentMonitor({ rules }: { rules: IncidentRule[] }): ReactElement | null {
  const [active, setActive] = useState<ActiveIncident[]>([])
  const [open, setOpen] = useState(false)
  const [dismissed, setDismissed] = useState('')
  const [feedback, setFeedback] = useState('')
  const samplesRef = useRef<Record<string, MetricSample>>({})
  const probesRef = useRef<Record<string, ProbeState>>({})
  const breachRef = useRef(new Map<string, number>())
  const rulesRef = useRef(rules)
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    rulesRef.current = rules
  }, [rules])

  const domains = useMemo(() => domainsFor(rules), [rules])
  const domainKey = domains.join(',')
  const probeRules = useMemo(() => rules.filter((rule) => rule.probe), [rules])
  const probeKey = probeRules
    .map((rule) => `${rule.id}:${rule.probe?.url}:${rule.probe?.expect ?? 200}`)
    .join('|')

  useEffect(() => {
    if (domains.length === 0) return
    const ids = domains.map((domain) => `incident:${domain}`)
    for (const domain of domains) {
      window.zshell.metrics.subscribe(`incident:${domain}`, domain, DOMAIN_INTERVAL[domain] ?? 5000)
    }
    const off = window.zshell.metrics.onData((sample) => {
      if (domains.includes(sample.domain)) samplesRef.current[sample.domain] = sample
    })
    return () => {
      off()
      for (const id of ids) window.zshell.metrics.unsubscribe(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domainKey])

  useEffect(() => {
    if (probeRules.length === 0) return
    let cancelled = false

    const poll = async (): Promise<void> => {
      await Promise.all(
        probeRules.map(async (rule) => {
          if (!rule.probe) return
          try {
            const result = await window.zshell.http.probe(rule.probe.url, 5000)
            if (!cancelled) probesRef.current[rule.id] = { ...result, ts: Date.now() }
          } catch (error) {
            if (!cancelled) {
              probesRef.current[rule.id] = {
                ok: false,
                status: 0,
                latency: 0,
                error: error instanceof Error ? error.message : String(error),
                ts: Date.now()
              }
            }
          }
        })
      )
    }

    void poll()
    const timer = setInterval(() => void poll(), 15000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [probeKey])

  useEffect(() => {
    const tick = (): void => {
      const now = Date.now()
      const next: ActiveIncident[] = []

      for (const rule of rulesRef.current) {
        const result = evaluate(rule, samplesRef.current, probesRef.current)
        if (!result.breached) {
          breachRef.current.delete(rule.id)
          continue
        }
        const since = breachRef.current.get(rule.id) ?? now
        breachRef.current.set(rule.id, since)
        if (now - since < (rule.for ?? 0) * 1000) continue
        next.push({ rule, since, value: result.value, detail: result.detail })
      }

      setActive((previous) => (sameIncidents(previous, next) ? previous : next))
    }

    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (open && active.length === 0) setOpen(false)
  }, [active.length, open])

  useEffect(() => {
    return () => {
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current)
    }
  }, [])

  const signature = active.map((incident) => incident.rule.id).join(',')
  const severity = active.some((incident) => incident.rule.severity === 'danger')
    ? 'danger'
    : 'warn'
  const showBar = active.length > 0 && signature !== dismissed

  if (rules.length === 0) return null

  const runAction = (incident: ActiveIncident, action: { label: string; command: string; confirm?: boolean }): void => {
    if (action.confirm && !window.confirm(`Run in terminal?\n\n${action.command}`)) return
    const sent = writeToTerminal(`${action.command}\r`)
    setFeedback(sent ? `SENT ${action.label}` : 'NO ACTIVE TERMINAL')
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current)
    feedbackTimer.current = setTimeout(() => setFeedback(''), 2200)
  }

  return (
    <>
      {showBar ? (
        <div className={cx('incident-bar', `is-${severity}`)} role="status" aria-live="polite">
          <span className="incident-count">
            {active.length} INCIDENT{active.length === 1 ? '' : 'S'}
          </span>
          <span className="incident-preview">
            {active[0].rule.label} / {active[0].detail} / {active[0].value}
          </span>
          <button type="button" className="mini-button" onClick={() => setOpen(true)}>
            OPEN
          </button>
          <button type="button" className="mini-button" onClick={() => setDismissed(signature)}>
            DISMISS
          </button>
        </div>
      ) : null}

      {open ? (
        <div className="overlay incident-overlay" role="presentation" onClick={() => setOpen(false)}>
          <div
            className="incident-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Active incidents"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="incident-head">
              <div>
                <div className={cx('incident-title', `tone-${severity}`)}>
                  INCIDENT CONTROL
                </div>
                <div className="incident-sub">
                  Rules are evaluated locally. Actions run in the active terminal.
                </div>
              </div>
              <button type="button" className="mini-button" onClick={() => setOpen(false)}>
                CLOSE
              </button>
            </div>

            <div className="incident-list">
              {active.map((incident) => (
                <div
                  className={cx('incident-item', `is-${incident.rule.severity}`)}
                  key={incident.rule.id}
                >
                  <div className="incident-item-head">
                    <span className="incident-item-label">{incident.rule.label}</span>
                    <span className="incident-item-value">{incident.value}</span>
                  </div>
                  <div className="incident-item-detail">{incident.detail}</div>
                  <div className="incident-item-since">
                    SINCE {new Date(incident.since).toLocaleTimeString()} / {incident.rule.id}
                  </div>
                  {incident.rule.message ? (
                    <div className="incident-item-message">{incident.rule.message}</div>
                  ) : null}
                  {incident.rule.actions?.length ? (
                    <div className="incident-actions">
                      {incident.rule.actions.map((action) => (
                        <button
                          type="button"
                          className="mini-button"
                          key={`${incident.rule.id}-${action.label}`}
                          onClick={() => runAction(incident, action)}
                        >
                          {action.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>

            <div className="incident-foot">
              <button
                type="button"
                className="mini-button"
                onClick={() => void window.zshell.config.open()}
              >
                OPEN CONFIG
              </button>
              {feedback ? <span className="incident-feedback">{feedback}</span> : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
