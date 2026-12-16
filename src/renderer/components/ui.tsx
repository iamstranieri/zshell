import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'
import { useWidgetConfig } from '../app-context'
import { useTheme } from '../theme'
import { clamp } from '../format'

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ')
}

export function KV({
  label,
  value,
  tone,
  mono = true
}: {
  label: ReactNode
  value: ReactNode
  tone?: 'ok' | 'warn' | 'danger' | 'dim'
  mono?: boolean
}): ReactElement {
  return (
    <div className="kv">
      <span className="kv-label">{label}</span>
      <span className={cx('kv-value', tone && `tone-${tone}`, mono && 'mono')}>{value}</span>
    </div>
  )
}

export function Bar({
  value,
  max = 100,
  tone = 'accent',
  height = 6,
  className
}: {
  value: number
  max?: number
  tone?: 'accent' | 'ok' | 'warn' | 'danger'
  height?: number
  className?: string
}): ReactElement {
  const percent = clamp(max > 0 ? (value / max) * 100 : 0, 0, 100)
  return (
    <div className={cx('bar', `bar-${tone}`, className)} style={{ height }}>
      <span className="bar-fill" style={{ width: `${percent}%` }} />
    </div>
  )
}

export function Sparkline({
  values,
  height = 30,
  color,
  fill = true,
  className
}: {
  values: number[]
  height?: number
  color?: string
  fill?: boolean
  className?: string
}): ReactElement {
  const theme = useTheme()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawRef = useRef<() => void>(() => {})
  const stroke = color ?? theme.colors.accent

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const draw = (): void => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const dpr = window.devicePixelRatio || 1
      const targetWidth = Math.floor(rect.width * dpr)
      const targetHeight = Math.floor(rect.height * dpr)
      if (canvas.width !== targetWidth) canvas.width = targetWidth
      if (canvas.height !== targetHeight) canvas.height = targetHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, rect.width, rect.height)

      const pad = 2
      const width = rect.width
      const innerHeight = rect.height - pad * 2

      if (values.length === 0) {
        ctx.strokeStyle = stroke
        ctx.globalAlpha = 0.18
        ctx.beginPath()
        ctx.moveTo(0, rect.height - pad)
        ctx.lineTo(width, rect.height - pad)
        ctx.stroke()
        ctx.globalAlpha = 1
        return
      }

      let min = values[0]
      let max = values[0]
      for (const value of values) {
        if (value < min) min = value
        if (value > max) max = value
      }
      const span = max - min || 1
      const stepX = values.length > 1 ? width / (values.length - 1) : 0
      const pointY = (value: number): number =>
        pad + innerHeight - ((value - min) / span) * innerHeight

      const gradient = ctx.createLinearGradient(0, 0, 0, rect.height)
      gradient.addColorStop(0, hexToRgba(stroke, 0.24))
      gradient.addColorStop(1, hexToRgba(stroke, 0))

      ctx.beginPath()
      values.forEach((value, index) => {
        const x = index * stepX
        const y = pointY(value)
        if (index === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })

      if (fill) {
        ctx.save()
        ctx.lineTo(width, rect.height)
        ctx.lineTo(0, rect.height)
        ctx.closePath()
        ctx.fillStyle = gradient
        ctx.fill()
        ctx.restore()
      }

      ctx.beginPath()
      values.forEach((value, index) => {
        const x = index * stepX
        const y = pointY(value)
        if (index === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.strokeStyle = stroke
      ctx.lineWidth = 1.25
      ctx.globalAlpha = 0.9
      ctx.stroke()
      ctx.globalAlpha = 1
    }

    draw()
    drawRef.current = draw
  }, [values, height, stroke, fill, theme.name])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(() => drawRef.current())
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className={cx('spark', className)}
      style={{ height }}
      aria-hidden="true"
    />
  )
}

function hexToRgba(color: string, alpha: number): string {
  const hex = color.trim()
  if (/^#[0-9a-f]{6}$/i.test(hex)) {
    const r = parseInt(hex.slice(1, 3), 16)
    const g = parseInt(hex.slice(3, 5), 16)
    const b = parseInt(hex.slice(5, 7), 16)
    return `rgba(${r},${g},${b},${alpha})`
  }
  if (/^#[0-9a-f]{3}$/i.test(hex)) {
    const r = parseInt(hex[1] + hex[1], 16)
    const g = parseInt(hex[2] + hex[2], 16)
    const b = parseInt(hex[3] + hex[3], 16)
    return `rgba(${r},${g},${b},${alpha})`
  }
  return hex
}

export function Empty({ children }: { children: ReactNode }): ReactElement {
  return <div className="empty">{children}</div>
}

export function Loading(): ReactElement {
  return <div className="loading">ACQUIRING DATA</div>
}

export function Chip({
  children,
  tone = 'dim'
}: {
  children: ReactNode
  tone?: 'ok' | 'warn' | 'danger' | 'dim' | 'accent'
}): ReactElement {
  return <span className={cx('chip', `chip-${tone}`)}>{children}</span>
}

export function Dot({ tone = 'accent' }: { tone?: 'ok' | 'warn' | 'danger' | 'accent' }): ReactElement {
  return <span className={cx('dot', `dot-${tone}`)} />
}

export function NotConfigured({
  title,
  hint,
  snippet
}: {
  title: string
  hint?: string
  snippet: string
}): ReactElement {
  const openConfig = useWidgetConfig()
  return (
    <div className="not-configured">
      <div className="nc-title">{title}</div>
      {hint ? <div className="nc-hint">{hint}</div> : null}
      {openConfig ? (
        <button type="button" className="mini-button nc-configure" onClick={openConfig}>
          CONFIGURE
        </button>
      ) : null}
      <pre className="nc-snippet">{snippet}</pre>
    </div>
  )
}

export function useNow(interval = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), interval)
    return () => clearInterval(timer)
  }, [interval])
  return now
}

export type PollState<T> = {
  data?: T
  error?: string
  loading: boolean
}

export function usePolling<T>(
  fn: () => Promise<T>,
  interval: number,
  enabled = true,
  revision = 0
): PollState<T> {
  const [state, setState] = useState<PollState<T>>({ loading: enabled })
  const fnRef = useRef(fn)
  fnRef.current = fn

  useEffect(() => {
    if (!enabled) {
      setState((previous) => ({ ...previous, loading: false }))
      return
    }

    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const tick = async (): Promise<void> => {
      try {
        const data = await fnRef.current()
        if (!cancelled) setState({ data, loading: false })
      } catch (error) {
        if (!cancelled) {
          setState((previous) => ({
            ...previous,
            loading: false,
            error: error instanceof Error ? error.message : String(error)
          }))
        }
      } finally {
        if (!cancelled) {
          timer = setTimeout(tick, Math.max(1000, interval))
        }
      }
    }

    void tick()

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [interval, enabled, revision])

  return state
}
