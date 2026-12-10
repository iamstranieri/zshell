import { webContents } from 'electron'
import type { Domain, MetricSample } from '../shared/types'
import { CH } from '../shared/channels'
import { sampleDomain } from './system'

type Subscription = {
  id: string
  domain: Domain
  interval: number
  wcId: number
}

const FLOOR: Record<Domain, number> = {
  load: 500,
  cpuSpeed: 1000,
  mem: 500,
  fs: 2000,
  net: 1000,
  procs: 3000,
  battery: 10000,
  temp: 5000,
  connections: 5000,
  wifi: 10000,
  static: 60000
}

const subscriptions = new Map<string, Subscription>()
const timers = new Map<Domain, NodeJS.Timeout>()
const running = new Set<Domain>()
const visibleWindows = new Set<number>()
const lastErrorLog = new Map<Domain, number>()
let suspended = false

function forDomain(domain: Domain): Subscription[] {
  return [...subscriptions.values()].filter((subscription) => subscription.domain === domain)
}

function canRun(): boolean {
  return !suspended && visibleWindows.size > 0
}

function schedule(domain: Domain): void {
  const existing = timers.get(domain)
  if (existing) clearTimeout(existing)
  timers.delete(domain)

  const active = forDomain(domain)
  if (active.length === 0 || !canRun()) return

  const interval = Math.max(
    FLOOR[domain] ?? 500,
    Math.min(...active.map((subscription) => subscription.interval))
  )

  const tick = async (): Promise<void> => {
    timers.delete(domain)

    if (!canRun() || forDomain(domain).length === 0) return

    if (running.has(domain)) {
      timers.set(domain, setTimeout(tick, interval))
      return
    }

    running.add(domain)
    let sample: MetricSample

    try {
      const data = await sampleDomain(domain)
      sample = { domain, ok: true, data, ts: Date.now() }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      sample = { domain, ok: false, error: message, ts: Date.now() }
      const last = lastErrorLog.get(domain) ?? 0
      if (Date.now() - last > 30000) {
        console.warn(`[zshell] metric ${domain} failed: ${message}`)
        lastErrorLog.set(domain, Date.now())
      }
    } finally {
      running.delete(domain)
    }

    for (const wcId of new Set(forDomain(domain).map((subscription) => subscription.wcId))) {
      const target = webContents.fromId(wcId)
      if (target && !target.isDestroyed()) {
        target.send(CH.metricsData, sample)
      }
    }

    if (!timers.has(domain) && canRun() && forDomain(domain).length > 0) {
      timers.set(domain, setTimeout(tick, interval))
    }
  }

  timers.set(domain, setTimeout(tick, 80))
}

export function subscribe(
  id: string,
  domain: Domain,
  interval: number,
  wcId: number
): void {
  subscriptions.set(id, { id, domain, interval, wcId })
  schedule(domain)
}

export function unsubscribe(id: string): void {
  const subscription = subscriptions.get(id)
  if (!subscription) return
  subscriptions.delete(id)
  schedule(subscription.domain)
}

export function removeWindow(wcId: number): void {
  for (const [id, subscription] of subscriptions) {
    if (subscription.wcId === wcId) subscriptions.delete(id)
  }
  visibleWindows.delete(wcId)
  for (const domain of Object.keys(FLOOR) as Domain[]) schedule(domain)
}

export function setWindowVisible(wcId: number, visible: boolean): void {
  if (visible) visibleWindows.add(wcId)
  else visibleWindows.delete(wcId)

  if (visible) {
    for (const domain of Object.keys(FLOOR) as Domain[]) schedule(domain)
  } else if (visibleWindows.size === 0) {
    for (const timer of timers.values()) clearTimeout(timer)
    timers.clear()
  }
}

export function setSuspended(value: boolean): void {
  suspended = value
  if (suspended) {
    for (const timer of timers.values()) clearTimeout(timer)
    timers.clear()
  } else {
    for (const domain of Object.keys(FLOOR) as Domain[]) schedule(domain)
  }
}
