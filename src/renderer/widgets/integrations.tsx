import { useState } from 'react'
import { usePolling, Chip, Empty, Loading, NotConfigured, cx } from '../components/ui'
import { jsonPath, shellQuote } from '../format'
import type { WidgetProps } from './types'

const WMO: Record<number, string> = {
  0: 'CLEAR',
  1: 'MOSTLY CLEAR',
  2: 'PARTLY CLOUDY',
  3: 'OVERCAST',
  45: 'FOG',
  48: 'RIME FOG',
  51: 'LIGHT DRIZZLE',
  53: 'DRIZZLE',
  55: 'HEAVY DRIZZLE',
  61: 'LIGHT RAIN',
  63: 'RAIN',
  65: 'HEAVY RAIN',
  71: 'LIGHT SNOW',
  73: 'SNOW',
  75: 'HEAVY SNOW',
  77: 'SNOW GRAINS',
  80: 'SHOWERS',
  81: 'SHOWERS',
  82: 'HEAVY SHOWERS',
  85: 'SNOW SHOWERS',
  86: 'SNOW SHOWERS',
  95: 'THUNDERSTORM',
  96: 'THUNDERSTORM',
  99: 'THUNDERSTORM'
}

export function WeatherWidget({ options }: WidgetProps) {
  const state = usePolling(
    async () => {
      const params = new URLSearchParams({
        latitude: String(options.lat),
        longitude: String(options.lon),
        current:
          'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m',
        daily: 'temperature_2m_max,temperature_2m_min,weather_code',
        timezone: 'auto',
        forecast_days: String(options.days)
      })
      if (options.units === 'imperial') {
        params.set('temperature_unit', 'fahrenheit')
        params.set('wind_speed_unit', 'mph')
      }
      const response = await window.zshell.http.get({
        url: `https://api.open-meteo.com/v1/forecast?${params.toString()}`,
        timeout: 12000
      })
      if (response.status !== 200) throw new Error(`HTTP ${response.status}`)
      return JSON.parse(response.body)
    },
    900000,
    true
  )

  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>
  if (!state.data) return <Loading />

  const current = state.data.current ?? {}
  const daily = state.data.daily ?? {}
  const dates: string[] = Array.isArray(daily.time) ? daily.time : []
  const unit = options.units === 'imperial' ? 'F' : 'C'

  return (
    <div className="weather">
      <div className="weather-now">
        <div>
          <div className="big">{Math.round(current.temperature_2m ?? 0)}</div>
          <div className="weather-unit">DEG {unit}</div>
        </div>
        <div className="weather-meta">
          <div className="weather-label">{WMO[current.weather_code] ?? 'UNKNOWN'}</div>
          <div className="micro-row">
            <span>FEELS</span>
            <span className="mono">{Math.round(current.apparent_temperature ?? 0)}</span>
          </div>
          <div className="micro-row">
            <span>WIND</span>
            <span className="mono">{Math.round(current.wind_speed_10m ?? 0)}</span>
          </div>
          <div className="micro-row">
            <span>HUMIDITY</span>
            <span className="mono">{Math.round(current.relative_humidity_2m ?? 0)}%</span>
          </div>
        </div>
      </div>
      <div className="weather-days">
        {dates.map((date, index) => (
          <div className="weather-day" key={date}>
            <span>
              {new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}
            </span>
            <span className="mono">
              {Math.round(daily.temperature_2m_max?.[index] ?? 0)} /{' '}
              {Math.round(daily.temperature_2m_min?.[index] ?? 0)}
            </span>
          </div>
        ))}
      </div>
      <div className="micro-row">
        <span className="ellipsis">{options.label || 'LOCATION'}</span>
        <span className="mono">OPEN-METEO</span>
      </div>
    </div>
  )
}

function formatPrice(value: number, currency: string): string {
  const digits = Math.abs(value) >= 1000 ? 2 : Math.abs(value) >= 1 ? 2 : 6
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency.toUpperCase(),
      maximumFractionDigits: digits,
      minimumFractionDigits: digits > 4 ? 4 : 2
    }).format(value)
  } catch {
    return value.toFixed(digits)
  }
}

export function TickerWidget({ options }: WidgetProps) {
  const symbols: string[] = Array.isArray(options.symbols) ? options.symbols : []
  const custom = options.provider === 'custom'
  const enabled = custom ? !!options.url : symbols.length > 0

  const state = usePolling(
    async () => {
      if (custom) {
        const response = await window.zshell.http.get({
          url: options.url,
          timeout: 12000
        })
        if (response.status >= 400) throw new Error(`HTTP ${response.status}`)
        const parsed = JSON.parse(response.body)
        return { custom: jsonPath(parsed, options.jsonPath) ?? parsed }
      }

      const url = `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(
        symbols.join(',')
      )}&vs_currencies=${encodeURIComponent(options.currency)}&include_24hr_change=true`
      const response = await window.zshell.http.get({ url, timeout: 12000 })
      if (response.status !== 200) throw new Error(`HTTP ${response.status}`)
      return { coins: JSON.parse(response.body) }
    },
    60000,
    enabled
  )

  if (!enabled) {
    return (
      <NotConfigured
        title="NO SYMBOLS"
        hint="Add CoinGecko ids or point at a custom JSON endpoint:"
        snippet={`"provider": "coingecko",\n"symbols": ["bitcoin", "ethereum"],\n"currency": "usd"`}
      />
    )
  }

  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>
  if (!state.data) return <Loading />

  if (state.data.custom !== undefined) {
    return (
      <div className="ticker">
        <pre className="exec-output">{JSON.stringify(state.data.custom, null, 2)}</pre>
      </div>
    )
  }

  const coins = state.data.coins ?? {}

  return (
    <div className="ticker">
      {symbols.map((symbol) => {
        const entry = coins[symbol] ?? {}
        const price = Number(entry[options.currency] ?? 0)
        const change = Number(entry[`${options.currency}_24h_change`] ?? 0)
        return (
          <div className="ticker-row" key={symbol}>
            <span className="ticker-symbol">{symbol.toUpperCase()}</span>
            <span className="mono">{formatPrice(price, options.currency)}</span>
            <span className={cx('mono', change >= 0 ? 'tone-ok' : 'tone-danger')}>
              {change >= 0 ? '+' : ''}
              {change.toFixed(2)}%
            </span>
          </div>
        )
      })}
    </div>
  )
}

export function MediaWidget({ options }: WidgetProps) {
  const [revision, setRevision] = useState(0)
  const state = usePolling(
    () => window.zshell.media.get(options.player),
    5000,
    true,
    revision
  )

  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>
  if (!state.data) return <Loading />

  const media = state.data
  if (!media.ok) {
    return (
      <div className="media">
        <Empty>{String(media.error ?? 'PLAYER UNAVAILABLE').toUpperCase()}</Empty>
        <div className="hint-line">OPEN SPOTIFY OR APPLE MUSIC</div>
      </div>
    )
  }

  const control = async (action: 'playpause' | 'next' | 'previous'): Promise<void> => {
    await window.zshell.media.control(options.player, action)
    setRevision((value) => value + 1)
  }

  return (
    <div className="media">
      <div className="media-head">
        <span className={cx('dot', media.playing ? 'dot-ok' : 'dot-dim')} />
        <span className="media-player">{media.player}</span>
        <Chip tone={media.playing ? 'ok' : 'dim'}>{media.playing ? 'PLAYING' : 'PAUSED'}</Chip>
      </div>
      <div className="media-title">{media.title || 'NO TRACK'}</div>
      <div className="media-artist">
        {media.artist || ''}
        {media.album ? <span className="muted"> / {media.album}</span> : null}
      </div>
      {options.showControls ? (
        <div className="media-controls">
          <button type="button" className="mini-button" onClick={() => void control('previous')}>
            PREV
          </button>
          <button type="button" className="mini-button" onClick={() => void control('playpause')}>
            {media.playing ? 'PAUSE' : 'PLAY'}
          </button>
          <button type="button" className="mini-button" onClick={() => void control('next')}>
            NEXT
          </button>
        </div>
      ) : null}
    </div>
  )
}

function parseIcsDate(value: string): { date: Date; allDay: boolean } | null {
  let match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(value)
  if (match) {
    return {
      date: new Date(
        Date.UTC(
          Number(match[1]),
          Number(match[2]) - 1,
          Number(match[3]),
          Number(match[4]),
          Number(match[5]),
          Number(match[6])
        )
      ),
      allDay: false
    }
  }

  match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/.exec(value)
  if (match) {
    return {
      date: new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3]),
        Number(match[4]),
        Number(match[5]),
        Number(match[6])
      ),
      allDay: false
    }
  }

  match = /^(\d{4})(\d{2})(\d{2})$/.exec(value)
  if (match) {
    return {
      date: new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
      allDay: true
    }
  }

  return null
}

function unescapeIcs(value: string): string {
  return value.replace(/\\n/g, ' ').replace(/\\,/g, ',').replace(/\\;/g, ';')
}

function parseIcs(text: string, days: number): Array<{
  summary: string
  location: string
  date: Date
  allDay: boolean
}> {
  const unfolded = text.replace(/\r?\n[ \t]/g, '')
  const blocks = unfolded.split('BEGIN:VEVENT').slice(1)
  const now = Date.now()
  const limit = now + days * 86400000
  const events: Array<{ summary: string; location: string; date: Date; allDay: boolean }> = []

  for (const block of blocks) {
    const body = block.split('END:VEVENT')[0]
    const summary = /^SUMMARY:(.*)$/m.exec(body)?.[1]?.trim()
    const location = /^LOCATION:(.*)$/m.exec(body)?.[1]?.trim()
    const start = /^DTSTART([^:]*):(.*)$/m.exec(body)
    if (!start) continue
    const parsed = parseIcsDate(start[2].trim())
    if (!parsed) continue
    const time = parsed.date.getTime()
    if (time < now - 3600000 || time > limit) continue
    events.push({
      summary: unescapeIcs(summary || 'UNTITLED'),
      location: unescapeIcs(location || ''),
      date: parsed.date,
      allDay: parsed.allDay
    })
  }

  return events.sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 24)
}

export function CalendarWidget({ options }: WidgetProps) {
  const source = String(options.source ?? '')
  const state = usePolling(
    async () => {
      const response = await window.zshell.http.get({ url: source, timeout: 15000 })
      if (response.status >= 400) throw new Error(`HTTP ${response.status}`)
      return parseIcs(response.body, options.days)
    },
    300000,
    !!source
  )

  if (!source) {
    return (
      <NotConfigured
        title="NO CALENDAR FEED"
        hint="Paste a public or private ICS URL:"
        snippet={`"source": "https://example.com/calendar.ics",\n"days": 7`}
      />
    )
  }

  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>
  if (!state.data) return <Loading />
  if (state.data.length === 0) return <Empty>NO UPCOMING EVENTS</Empty>

  return (
    <div className="calendar">
      {state.data.slice(0, options.max).map((event) => (
        <div className="event" key={`${event.summary}-${event.date.toISOString()}`}>
          <div className="event-date">
            <span>{event.date.toLocaleDateString(undefined, { day: '2-digit' })}</span>
            <span className="event-month">
              {event.date.toLocaleDateString(undefined, { month: 'short' })}
            </span>
          </div>
          <div className="event-body">
            <div className="event-title">{event.summary}</div>
            <div className="micro-row">
              <span>
                {event.allDay
                  ? 'ALL DAY'
                  : event.date.toLocaleTimeString(undefined, {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
              </span>
              <span className="mono ellipsis">{event.location}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

export function MailWidget({ options }: WidgetProps) {
  const account = String(options.account ?? '')
  const valid = /^[A-Za-z0-9 ._-]*$/.test(account)

  const state = usePolling(
    async () => {
      if (!valid) throw new Error('INVALID ACCOUNT NAME')
      const target = account
        ? `messages of mailbox "INBOX" of account "${account}"`
        : 'messages of inbox'
      const script = `if application "Mail" is running then
  tell application "Mail" to return count of (${target} whose read status is false)
else
  return "NOT_RUNNING"
end if`
      const result = await window.zshell.exec.run({
        command: `osascript -e ${shellQuote(script)}`,
        timeout: 10000
      })
      if (result.code !== 0) {
        throw new Error(result.stderr || result.error || 'APPLESCRIPT FAILED')
      }
      const value = result.stdout.trim()
      if (value === 'NOT_RUNNING') throw new Error('APPLE MAIL IS NOT RUNNING')
      const count = Number(value)
      if (!Number.isFinite(count)) throw new Error('UNEXPECTED APPLESCRIPT OUTPUT')
      return count
    },
    120000,
    true
  )

  if (!valid) return <Empty>INVALID ACCOUNT NAME</Empty>
  if (state.error) {
    const permission = /not authoriz|not allowed|assistive/i.test(state.error)
    return (
      <div className="mail">
        <Empty>{permission ? 'AUTOMATION PERMISSION REQUIRED' : state.error.toUpperCase()}</Empty>
        {permission ? (
          <div className="hint-line">SYSTEM SETTINGS / PRIVACY / AUTOMATION / ZSHELL</div>
        ) : null}
      </div>
    )
  }
  if (state.data === undefined) return <Loading />

  return (
    <div className="mail">
      <div className="big">{state.data}</div>
      <div className="micro-row">
        <span>UNREAD</span>
        <span className="mono">{account || 'ALL INBOXES'}</span>
      </div>
      <div className="hint-line">APPLE MAIL</div>
    </div>
  )
}

export function CloudWidget({ options }: WidgetProps) {
  const tokenRef = String(options.tokenRef ?? '')
  const state = usePolling(
    async () => {
      if (!tokenRef) throw new Error('NO TOKEN REFERENCE')

      if (options.provider === 'cloudflare') {
        const response = await window.zshell.http.get({
          url: 'https://api.cloudflare.com/client/v4/zones?per_page=5',
          authEnv: tokenRef,
          timeout: 12000
        })
        const parsed = JSON.parse(response.body)
        if (!parsed.success) {
          throw new Error(parsed.errors?.[0]?.message ?? `HTTP ${response.status}`)
        }
        return {
          provider: 'cloudflare',
          zones: (parsed.result ?? []).map((zone: any) => ({
            name: zone.name,
            status: zone.status,
            plan: zone.plan?.name ?? '',
            paused: !!zone.paused
          }))
        }
      }

      const [accountResponse, dropletResponse] = await Promise.all([
        window.zshell.http.get({
          url: 'https://api.digitalocean.com/v2/account',
          authEnv: tokenRef,
          timeout: 12000
        }),
        window.zshell.http.get({
          url: 'https://api.digitalocean.com/v2/droplets?per_page=1',
          authEnv: tokenRef,
          timeout: 12000
        }).catch(() => null)
      ])
      const account = JSON.parse(accountResponse.body).account ?? {}
      const droplets = dropletResponse
        ? JSON.parse(dropletResponse.body).meta?.total ?? 0
        : 0
      return { provider: 'digitalocean', account, droplets }
    },
    60000,
    true
  )

  if (!tokenRef || /missing environment variable/i.test(state.error ?? '')) {
    return (
      <NotConfigured
        title="NO API TOKEN"
        hint={`Export the token in your shell before launching zshell:`}
        snippet={`export ${tokenRef || 'CLOUDFLARE_API_TOKEN'}=...`}
      />
    )
  }

  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>
  if (!state.data) return <Loading />

  if (state.data.provider === 'cloudflare') {
    return (
      <div className="cloud">
        <div className="micro-row">
          <span>CLOUDFLARE</span>
          <span className="mono">{state.data.zones.length} ZONES</span>
        </div>
        {state.data.zones.map((zone: any) => (
          <div className="cloud-row" key={zone.name}>
            <span className={cx('dot', zone.status === 'active' ? 'dot-ok' : 'dot-warn')} />
            <span className="proc-name">{zone.name}</span>
            <span className="mono muted">{zone.paused ? 'PAUSED' : zone.status}</span>
          </div>
        ))}
        {state.data.zones.length === 0 ? <Empty>NO ZONES</Empty> : null}
      </div>
    )
  }

  return (
    <div className="cloud">
      <div className="stat-line">
        <span className="hw-value">{state.data.account.status ?? 'UNKNOWN'}</span>
        <Chip tone={state.data.account.status === 'active' ? 'ok' : 'warn'}>
          {state.data.droplets} DROPLETS
        </Chip>
      </div>
      <div className="micro-row">
        <span>ACCOUNT</span>
        <span className="mono ellipsis">{state.data.account.email ?? '--'}</span>
      </div>
      <div className="micro-row">
        <span>PROVIDER</span>
        <span className="mono">DIGITALOCEAN</span>
      </div>
    </div>
  )
}

export function HomeAssistantWidget({ options }: WidgetProps) {
  const url = String(options.url ?? '').replace(/\/+$/, '')
  const tokenRef = String(options.tokenRef ?? '')
  const wanted: string[] = Array.isArray(options.entities) ? options.entities : []

  const state = usePolling(
    async () => {
      if (!url) throw new Error('NO URL')
      const response = await window.zshell.http.get({
        url: `${url}/api/states`,
        authEnv: tokenRef,
        timeout: 12000
      })
      if (response.status >= 400) throw new Error(`HTTP ${response.status}`)
      const parsed = JSON.parse(response.body)
      const list = Array.isArray(parsed) ? parsed : []
      const filtered = wanted.length
        ? list.filter((entity: any) => wanted.includes(entity.entity_id))
        : list
      return filtered.slice(0, options.limit).map((entity: any) => ({
        id: entity.entity_id,
        name: entity.attributes?.friendly_name ?? entity.entity_id,
        state: entity.state,
        unit: entity.attributes?.unit_of_measurement ?? ''
      }))
    },
    15000,
    !!url
  )

  if (!url || !tokenRef || /missing environment variable/i.test(state.error ?? '')) {
    return (
      <NotConfigured
        title="NOT CONNECTED"
        hint="Add the instance URL and export the token:"
        snippet={`"url": "http://homeassistant.local:8123",\n"tokenRef": "HASS_TOKEN",\n"entities": ["sensor.temperature"]`}
      />
    )
  }

  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>
  if (!state.data) return <Loading />

  return (
    <div className="hass">
      {state.data.map((entity: any) => (
        <div className="hass-row" key={entity.id}>
          <span
            className={cx(
              'dot',
              entity.state === 'on' || entity.state === 'home'
                ? 'dot-ok'
                : entity.state === 'off'
                  ? 'dot-dim'
                  : 'dot-warn'
            )}
          />
          <span className="proc-name" title={entity.id}>
            {entity.name}
          </span>
          <span className="mono">
            {entity.state}
            {entity.unit}
          </span>
        </div>
      ))}
      {state.data.length === 0 ? <Empty>NO MATCHING ENTITIES</Empty> : null}
    </div>
  )
}
