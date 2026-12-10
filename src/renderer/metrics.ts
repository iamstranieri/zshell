import { useEffect, useRef, useState } from 'react'
import type { Domain, MetricSample } from '../shared/types'

const samples = new Map<Domain, MetricSample>()
const listeners = new Set<() => void>()
let initialized = false
let subscriptionCounter = 0

export function initMetrics(): void {
  if (initialized) return
  initialized = true
  window.zshell.metrics.onData((sample) => {
    samples.set(sample.domain, sample)
    for (const listener of listeners) listener()
  })
}

export function getSample(domain: Domain): MetricSample | undefined {
  return samples.get(domain)
}

export function useMetric(domain: Domain, interval: number): MetricSample | undefined {
  const [sample, setSample] = useState<MetricSample | undefined>(() => samples.get(domain))

  useEffect(() => {
    initMetrics()
    const update = (): void => setSample(samples.get(domain))
    listeners.add(update)
    update()

    const id = `metric-${++subscriptionCounter}`
    window.zshell.metrics.subscribe(id, domain, interval)

    return () => {
      listeners.delete(update)
      window.zshell.metrics.unsubscribe(id)
    }
  }, [domain, interval])

  return sample
}

export function useSeries(
  domain: Domain,
  interval: number,
  selector: (data: unknown) => number,
  length = 60
): { sample: MetricSample | undefined; series: number[] } {
  const sample = useMetric(domain, interval)
  const [series, setSeries] = useState<number[]>([])
  const lastTs = useRef(0)
  const selectorRef = useRef(selector)
  selectorRef.current = selector

  useEffect(() => {
    if (!sample?.ok || !sample.ts || sample.ts === lastTs.current) return
    lastTs.current = sample.ts
    const value = Number(selectorRef.current(sample.data))
    if (Number.isFinite(value)) {
      setSeries((previous) => [...previous, value].slice(-length))
    }
  }, [sample, length])

  return { sample, series }
}
