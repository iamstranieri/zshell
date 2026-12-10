import { useEffect, useRef, useState, type ReactElement } from 'react'
import land from '../assets/land.json'
import { useMetric } from '../metrics'
import { useTheme } from '../theme'
import { Bar, Chip, Empty, Loading, cx } from '../components/ui'
import { clamp, formatBytes, formatDuration, formatUptime } from '../format'
import { playAlert } from '../sound'
import type { WidgetProps } from './types'

function asData(sample: { ok: boolean; data?: unknown } | undefined): any {
  return sample?.ok ? sample.data : null
}

type LandPoint = { lat: number; lon: number }

function buildLandPoints(step: number): LandPoint[] {
  const width = 720
  const height = 360
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return []

  const path = new Path2D()
  const addRing = (ring: number[][]): void => {
    ring.forEach(([lon, lat], index) => {
      const x = ((lon + 180) / 360) * width
      const y = ((90 - lat) / 180) * height
      if (index === 0) path.moveTo(x, y)
      else path.lineTo(x, y)
    })
    path.closePath()
  }

  for (const feature of ((land as any).features ?? []) as any[]) {
    const geometry = feature?.geometry
    if (!geometry) continue
    if (geometry.type === 'Polygon') {
      (geometry.coordinates as number[][][]).forEach(addRing)
    } else if (geometry.type === 'MultiPolygon') {
      (geometry.coordinates as number[][][][]).forEach((polygon: number[][][]) =>
        polygon.forEach(addRing)
      )
    }
  }

  ctx.fillStyle = '#ffffff'
  ctx.fill(path, 'evenodd')

  let pixels: Uint8ClampedArray
  try {
    pixels = ctx.getImageData(0, 0, width, height).data
  } catch {
    return []
  }

  const points: LandPoint[] = []
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (pixels[(y * width + x) * 4 + 3] > 128) {
        points.push({
          lat: 90 - (y / height) * 180,
          lon: (x / width) * 360 - 180
        })
      }
    }
  }
  return points
}

export function GlobeWidget({ options }: WidgetProps) {
  const theme = useTheme()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const markers: Array<{ label: string; lat: number; lon: number }> = Array.isArray(
    options.markers
  )
    ? options.markers
    : []

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const step = Math.max(2, Math.round(3 / clamp(options.density, 0.4, 2)))
    const points = buildLandPoints(step)
    const accent = theme.colors.accent
    let rotation = 0
    let raf = 0
    let visible = true
    let running = false
    let last = 0

    const draw = (time: number): void => {
      running = false
      if (!visible || document.hidden) return

      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) {
        raf = requestAnimationFrame(draw)
        return
      }

      const dpr = window.devicePixelRatio || 1
      if (canvas.width !== Math.floor(rect.width * dpr)) {
        canvas.width = Math.floor(rect.width * dpr)
        canvas.height = Math.floor(rect.height * dpr)
      } else if (canvas.height !== Math.floor(rect.height * dpr)) {
        canvas.height = Math.floor(rect.height * dpr)
      }

      if (time - last < 33) {
        raf = requestAnimationFrame(draw)
        return
      }
      last = time

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, rect.width, rect.height)

      const cx = rect.width / 2
      const cy = rect.height / 2
      const radius = Math.min(rect.width, rect.height) * 0.42
      if (radius < 8) return

      if (!reduced) rotation += options.speed * 0.012

      ctx.strokeStyle = accent
      ctx.globalAlpha = 0.2
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, Math.PI * 2)
      ctx.stroke()

      const project = (lat: number, lon: number): { x: number; y: number; z: number } => {
        const phi = (lat * Math.PI) / 180
        const theta = (lon * Math.PI) / 180 + rotation
        const x = Math.cos(phi) * Math.sin(theta)
        const y = Math.sin(phi)
        const z = Math.cos(phi) * Math.cos(theta)
        return { x: cx + x * radius, y: cy - y * radius, z }
      }

      if (options.showGrid) {
        ctx.globalAlpha = 0.08
        for (const lat of [-60, -30, 0, 30, 60]) {
          let previous: { x: number; y: number; z: number } | null = null
          for (let lon = 0; lon <= 360; lon += 6) {
            const point = project(lat, lon)
            if (point.z > 0) {
              if (previous) {
                ctx.beginPath()
                ctx.moveTo(previous.x, previous.y)
                ctx.lineTo(point.x, point.y)
                ctx.stroke()
              }
              previous = point
            } else {
              previous = null
            }
          }
        }

        for (let lon = 0; lon < 360; lon += 30) {
          let previous: { x: number; y: number; z: number } | null = null
          for (let lat = -80; lat <= 80; lat += 4) {
            const point = project(lat, lon)
            if (point.z > 0) {
              if (previous) {
                ctx.beginPath()
                ctx.moveTo(previous.x, previous.y)
                ctx.lineTo(point.x, point.y)
                ctx.stroke()
              }
              previous = point
            } else {
              previous = null
            }
          }
        }
      }

      ctx.fillStyle = accent
      for (const point of points) {
        const projected = project(point.lat, point.lon)
        if (projected.z <= 0) continue
        ctx.globalAlpha = 0.1 + projected.z * 0.55
        const size = projected.z > 0.7 ? 1.6 : 1
        ctx.fillRect(projected.x, projected.y, size, size)
      }

      markers.forEach((marker, index) => {
        const projected = project(marker.lat, marker.lon)
        if (projected.z <= 0.04) return
        const pulse = 0.65 + 0.35 * Math.sin(time / 420 + index * 1.7)
        ctx.globalAlpha = pulse
        ctx.strokeStyle = accent
        ctx.beginPath()
        ctx.arc(projected.x, projected.y, 5, 0, Math.PI * 2)
        ctx.stroke()
        ctx.globalAlpha = 1
        ctx.fillStyle = accent
        ctx.beginPath()
        ctx.arc(projected.x, projected.y, 1.8, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 0.8
        ctx.font = '9px "Chakra Petch", sans-serif'
        ctx.fillText(marker.label.toUpperCase(), projected.x + 8, projected.y - 6)
      })

      ctx.globalAlpha = 1
      raf = requestAnimationFrame(draw)
      running = true
    }

    const start = (): void => {
      if (running) return
      running = true
      raf = requestAnimationFrame(draw)
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting
        if (visible) start()
      },
      { threshold: 0.01 }
    )
    observer.observe(canvas)
    const onVisibility = (): void => {
      if (!document.hidden) start()
    }
    document.addEventListener('visibilitychange', onVisibility)
    start()

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [
    options.density,
    options.speed,
    options.showGrid,
    options.markers,
    theme.name,
    theme.colors.accent
  ])

  return (
    <div className="globe">
      <canvas ref={canvasRef} className="globe-canvas" />
      {markers.length === 0 ? <div className="globe-hint">ADD MARKERS IN CONFIG</div> : null}
    </div>
  )
}

export function BatteryWidget({ options }: WidgetProps) {
  const battery = asData(useMetric('battery', Number(options.interval) || 10000))
  if (!battery) return <Loading />
  if (!battery.hasBattery) return <Empty>NO BATTERY / DESKTOP</Empty>

  const percent = clamp(battery.percent ?? 0, 0, 100)
  const tone = percent <= 15 ? 'danger' : percent <= 35 ? 'warn' : 'accent'
  const health =
    battery.designedCapacity > 0
      ? (battery.maxCapacity / battery.designedCapacity) * 100
      : null

  return (
    <div className="battery">
      <div className="stat-line">
        <span className={`big tone-${tone}`}>{Math.round(percent)}%</span>
        <Chip tone={battery.isCharging ? 'ok' : 'dim'}>
          {battery.isCharging ? 'CHARGING' : battery.acConnected ? 'AC' : 'BATTERY'}
        </Chip>
      </div>
      <Bar value={percent} tone={tone} />
      {options.showTime ? (
        <div className="micro-row">
          <span>{battery.isCharging ? 'TO FULL' : 'REMAINING'}</span>
          <span className="mono">
            {battery.timeRemaining > 0 ? formatUptime(battery.timeRemaining * 60) : '--'}
          </span>
        </div>
      ) : null}
      {options.showHealth || options.showCycles ? (
        <div className="micro-row">
          <span>HEALTH</span>
          <span className={cx('mono', health !== null && health < 80 && 'tone-warn')}>
            {options.showHealth && health !== null ? `${health.toFixed(0)}%` : '--'}
            {options.showCycles ? ` / ${battery.cycleCount || '--'} CY` : ''}
          </span>
        </div>
      ) : null}
    </div>
  )
}

export function ThermalWidget({ options }: WidgetProps) {
  const temp = asData(useMetric('temp', Number(options.interval) || 5000))
  if (!temp) return <Loading />
  if (!temp.available) {
    return <Empty>{String(temp.reason ?? 'TEMPERATURE UNAVAILABLE').toUpperCase()}</Empty>
  }

  const value = Number(temp.main) || 0
  const tone = value >= options.warnAt ? 'danger' : value >= options.warnAt - 10 ? 'warn' : 'accent'

  return (
    <div className="thermal">
      <div className="stat-line">
        <span className={`big tone-${tone}`}>{value.toFixed(1)} C</span>
        <span className="muted">MAX {Number(temp.max ?? value).toFixed(1)}</span>
      </div>
      <Bar value={value} max={110} tone={tone} />
      {Array.isArray(temp.cores) && temp.cores.length > 0 ? (
        <div className="core-grid">
          {temp.cores.slice(0, 12).map((core: number, index: number) => (
            <div className="core" key={index}>
              <div className="core-track">
                <span
                  className={core >= options.warnAt ? 'core-fill is-danger' : 'core-fill'}
                  style={{ height: `${clamp((core / 110) * 100, 2, 100)}%` }}
                />
              </div>
              <span className="core-index">{index + 1}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function GpuWidget({ options }: WidgetProps) {
  const data = asData(useMetric('static', 60000))
  if (!data) return <Loading />
  const graphics = data.graphics ?? {}
  const controllers: any[] = Array.isArray(graphics.controllers) ? graphics.controllers : []
  const displays: any[] = Array.isArray(graphics.displays) ? graphics.displays : []
  if (controllers.length === 0) return <Empty>NO GPU DATA</Empty>

  const gpu = controllers[0]
  const memory = Number(gpu.vram) || 0

  return (
    <div className="gpu">
      <div className="hw-label">ADAPTER</div>
      <div className="hw-value">{gpu.model ?? gpu.vendor ?? 'UNKNOWN'}</div>
      <div className="micro-row">
        <span>VENDOR</span>
        <span className="mono">{gpu.vendor ?? '--'}</span>
      </div>
      {options.showVram ? (
        <div className="micro-row">
          <span>VRAM</span>
          <span className="mono">{memory > 0 ? formatBytes(memory * 1024 * 1024) : '--'}</span>
        </div>
      ) : null}
      {options.showUtil ? (
        <div className="micro-row">
          <span>UTILIZATION</span>
          <span className="mono">
            {Number.isFinite(gpu.utilizationGpu) && gpu.utilizationGpu >= 0
              ? `${gpu.utilizationGpu}%`
              : '--'}
          </span>
        </div>
      ) : null}
      <div className="micro-row">
        <span>DISPLAYS</span>
        <span className="mono">{displays.length}</span>
      </div>
    </div>
  )
}

export function AmbientWidget({ options }: WidgetProps): ReactElement {
  const theme = useTheme()
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let visible = true
    let running = false
    let last = 0
    let frame = 0
    const stars = Array.from({ length: 90 }, () => ({
      x: (Math.random() - 0.5) * 2,
      y: (Math.random() - 0.5) * 2,
      z: Math.random() + 0.2
    }))
    let columns: number[] = []

    const draw = (time: number): void => {
      running = false
      if (!visible || document.hidden) return
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) {
        raf = requestAnimationFrame(draw)
        return
      }

      const dpr = window.devicePixelRatio || 1
      if (canvas.width !== Math.floor(rect.width * dpr)) {
        canvas.width = Math.floor(rect.width * dpr)
        canvas.height = Math.floor(rect.height * dpr)
      } else if (canvas.height !== Math.floor(rect.height * dpr)) {
        canvas.height = Math.floor(rect.height * dpr)
      }

      if (time - last < 45) {
        raf = requestAnimationFrame(draw)
        return
      }
      last = time
      frame += 1
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, rect.width, rect.height)

      const accent = theme.colors.accent
      const intensity = clamp(options.intensity, 0.1, 1)

      if (options.effect === 'matrix') {
        ctx.fillStyle = theme.colors.bg
        ctx.globalAlpha = 0.12
        ctx.fillRect(0, 0, rect.width, rect.height)
        ctx.globalAlpha = 1
        ctx.font = '10px "Fira Mono", monospace'
        ctx.fillStyle = accent
        const fontSize = 10
        if (columns.length === 0) {
          columns = Array.from({ length: Math.ceil(rect.width / fontSize) }, () =>
            Math.random() * (rect.height / fontSize)
          )
        }
        const chars = '01ABCDEF<>[]{}#$%&*+='
        columns.forEach((value, index) => {
          const char = chars[Math.floor(Math.random() * chars.length)]
          ctx.globalAlpha = 0.35 + Math.random() * 0.5 * intensity
          ctx.fillText(char, index * fontSize, value * fontSize)
          if (value * fontSize > rect.height && Math.random() > 0.975) columns[index] = 0
          else columns[index] = value + 0.55
        })
      } else if (options.effect === 'starfield') {
        const cx = rect.width / 2
        const cy = rect.height / 2
        ctx.fillStyle = accent
        for (const star of stars) {
          star.z -= 0.006
          if (star.z <= 0.05) {
            star.x = (Math.random() - 0.5) * 2
            star.y = (Math.random() - 0.5) * 2
            star.z = 1 + Math.random()
          }
          const x = cx + (star.x / star.z) * rect.width * 0.45
          const y = cy + (star.y / star.z) * rect.height * 0.45
          if (x < 0 || y < 0 || x > rect.width || y > rect.height) continue
          ctx.globalAlpha = clamp(1 - star.z, 0.05, 0.9) * intensity
          ctx.fillRect(x, y, star.z < 0.4 ? 2 : 1, star.z < 0.4 ? 2 : 1)
        }
      } else {
        ctx.strokeStyle = accent
        ctx.lineWidth = 1
        for (let line = 0; line < 3; line += 1) {
          ctx.globalAlpha = 0.2 + line * 0.12
          ctx.beginPath()
          for (let x = 0; x <= rect.width; x += 8) {
            const y =
              rect.height / 2 +
              Math.sin(x / 40 + time / 900 + line * 1.4) * rect.height * 0.16 * intensity
            if (x === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.stroke()
        }
      }

      ctx.globalAlpha = 1
      raf = requestAnimationFrame(draw)
      running = true
    }

    const start = (): void => {
      if (running) return
      running = true
      raf = requestAnimationFrame(draw)
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting
        if (visible) start()
      },
      { threshold: 0.01 }
    )
    observer.observe(canvas)
    const onVisibility = (): void => {
      if (!document.hidden) start()
    }
    document.addEventListener('visibilitychange', onVisibility)
    if (!reduced) start()
    else draw(0)

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [options.effect, options.intensity, theme.name, theme.colors.accent, theme.colors.bg])

  return (
    <div className="ambient">
      <canvas ref={canvasRef} className="ambient-canvas" />
    </div>
  )
}

export function TimerWidget({ options }: WidgetProps) {
  const [running, setRunning] = useState(false)
  const [remaining, setRemaining] = useState(() => Number(options.duration) || 1500)
  const [elapsed, setElapsed] = useState(0)
  const alerted = useRef(false)

  useEffect(() => {
    setRunning(false)
    setRemaining(Number(options.duration) || 1500)
    setElapsed(0)
    alerted.current = false
  }, [options.duration, options.mode])

  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => {
      if (options.mode === 'stopwatch') {
        setElapsed((value) => value + 1)
        return
      }
      setRemaining((value) => {
        if (value <= 1) {
          if (!alerted.current) {
            alerted.current = true
            playAlert()
          }
          setRunning(false)
          return 0
        }
        return value - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [running, options.mode])

  const total = Number(options.duration) || 1500
  const value = options.mode === 'stopwatch' ? elapsed : remaining
  const progress = options.mode === 'stopwatch' ? 0 : 1 - remaining / total

  return (
    <div className="timer">
      <div className="timer-value">{formatDuration(value)}</div>
      <Bar value={progress * 100} height={4} tone={options.mode === 'stopwatch' ? 'ok' : 'accent'} />
      <div className="timer-buttons">
        <button type="button" className="mini-button" onClick={() => setRunning((v) => !v)}>
          {running ? 'PAUSE' : 'START'}
        </button>
        <button
          type="button"
          className="mini-button"
          onClick={() => {
            setRunning(false)
            setRemaining(total)
            setElapsed(0)
            alerted.current = false
          }}
        >
          RESET
        </button>
      </div>
      <div className="micro-row">
        <span>{options.mode === 'stopwatch' ? 'ELAPSED' : 'REMAINING'}</span>
        <span className="mono">{running ? 'RUNNING' : 'IDLE'}</span>
      </div>
    </div>
  )
}
