import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactElement
} from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import {
  SERIAL_BAUD_RATES,
  SERIAL_CHARSETS,
  SERIAL_DATA_BITS,
  SERIAL_FLOW_CONTROLS,
  SERIAL_PARITIES,
  SERIAL_STOP_BITS,
  normalizeSerialSettings,
  serialCharsetLabel,
  serialFlowLabel,
  serialFrameLabel
} from '../../shared/serial'
import type {
  SerialCharset,
  SerialDataBits,
  SerialFlowControl,
  SerialOpenInput,
  SerialParity,
  SerialPortInfo,
  SerialSettings,
  SerialStopBits
} from '../../shared/types'
import { useConfig } from '../app-context'
import { xtermTheme, useTheme } from '../theme'
import { playKey } from '../sound'
import { cx } from '../components/ui'
import type { WidgetProps } from './types'

type SerialView = 'setup' | 'idle' | 'console'

const DATA_BIT_OPTIONS = SERIAL_DATA_BITS.map((value) => ({ value, label: String(value) }))
const STOP_BIT_OPTIONS = SERIAL_STOP_BITS.map((value) => ({ value, label: String(value) }))
const PARITY_OPTIONS = SERIAL_PARITIES
const FLOW_OPTIONS = SERIAL_FLOW_CONTROLS
const BAUD_OPTIONS = SERIAL_BAUD_RATES.map((value) => ({ value, label: String(value) }))

function storageKey(id: string): string {
  return `zshell.serial.${id}`
}

function readStoredSettings(id: string, options: unknown): SerialSettings {
  const fallback = normalizeSerialSettings(options)
  try {
    const raw = window.localStorage.getItem(storageKey(id))
    if (raw) return normalizeSerialSettings(JSON.parse(raw), fallback)
  } catch {
    // Ignore a corrupt or unavailable local storage entry.
  }
  return fallback
}

function GearIcon(): ReactElement {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
      <circle cx="8" cy="8" r="2.1" />
      <path d="M8 1.7v1.6M8 12.7v1.6M1.7 8h1.6M12.7 8h1.6M3.5 3.5l1.2 1.2M11.3 11.3l1.2 1.2M12.5 3.5l-1.2 1.2M4.7 11.3l-1.2 1.2" />
    </svg>
  )
}

function TerminalIcon(): ReactElement {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
      <rect x="2" y="2.8" width="12" height="10.4" rx="1" />
      <path d="M4.6 6.4 6.7 8l-2.1 1.6M8.2 9.8h3.2" />
    </svg>
  )
}

function SerialIcon(): ReactElement {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M6 8h12v6H6z" />
      <path d="M8 14v3M12 14v3M16 14v3M8.5 8V5.5M12 8V5.5M15.5 8V5.5" />
    </svg>
  )
}

function ChevronIcon({ open }: { open?: boolean }): ReactElement {
  return (
    <svg
      className={cx('serial-chevron', open && 'is-open')}
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="m4 6 4 4 4-4" />
    </svg>
  )
}

function RefreshIcon(): ReactElement {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M13 8a5 5 0 1 1-1.5-3.5" />
      <path d="M13 2.8v2.9h-2.9" />
    </svg>
  )
}

function Segment<T extends string | number>({
  label,
  name,
  value,
  options,
  onChange
}: {
  label: string
  name: string
  value: T
  options: ReadonlyArray<{ value: T; label: string }>
  onChange: (value: T) => void
}): ReactElement {
  const labelId = `${name}-label`
  return (
    <div className="serial-field">
      <span className="serial-label" id={labelId}>
        {label}
      </span>
      <div className="serial-segment" role="radiogroup" aria-labelledby={labelId}>
        {options.map((option) => {
          const active = option.value === value
          return (
            <label key={String(option.value)} className={cx('serial-seg', active && 'is-active')}>
              <input
                className="serial-seg-input"
                type="radio"
                name={name}
                value={String(option.value)}
                checked={active}
                onChange={() => onChange(option.value)}
              />
              <span>{option.label}</span>
            </label>
          )
        })}
      </div>
    </div>
  )
}

function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  ariaLabel
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: ReadonlyArray<{ value: string; label: string }>
  ariaLabel?: string
}): ReactElement {
  return (
    <label className="serial-field" htmlFor={id}>
      <span className="serial-label">{label}</span>
      <span className="serial-select-wrap">
        <select
          id={id}
          className="serial-select"
          value={value}
          aria-label={ariaLabel}
          onChange={(event) => onChange(event.target.value)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronIcon />
      </span>
    </label>
  )
}

export function SerialWidget({ instance, options }: WidgetProps): ReactElement {
  const config = useConfig()
  const theme = useTheme()
  const uid = useId()
  const [sessionId] = useState(
    () => `serial-${instance.id}-${Math.random().toString(36).slice(2, 9)}`
  )
  const normalizedOptions = useMemo(() => normalizeSerialSettings(options), [options])
  const optionsKey = JSON.stringify(normalizedOptions)
  const [settings, setSettings] = useState<SerialSettings>(() =>
    readStoredSettings(instance.id, options)
  )
  const [view, setView] = useState<SerialView>('setup')
  const [advancedOpen, setAdvancedOpen] = useState(true)
  const [ports, setPorts] = useState<SerialPortInfo[]>([])
  const [portsLoading, setPortsLoading] = useState(false)
  const [portsError, setPortsError] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState('')
  const [closedError, setClosedError] = useState('')

  const termHostRef = useRef<HTMLDivElement | null>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const connectedRef = useRef(false)
  const bufferingRef = useRef(false)
  const pendingRef = useRef<string[]>([])
  const previousOptionsKey = useRef(optionsKey)

  useEffect(() => {
    if (previousOptionsKey.current === optionsKey) return
    previousOptionsKey.current = optionsKey
    setSettings(normalizedOptions)
  }, [normalizedOptions, optionsKey])

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey(instance.id), JSON.stringify(settings))
    } catch {
      // The widget still works for this session without local storage.
    }
  }, [instance.id, settings])

  const refreshPorts = useCallback(async (): Promise<void> => {
    setPortsLoading(true)
    try {
      const result = await window.zshell.serial.list()
      setPorts(result.ports)
      setPortsError(result.error || '')
    } catch (reason) {
      setPortsError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setPortsLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshPorts()
  }, [refreshPorts])

  useEffect(() => {
    const dataOff = window.zshell.serial.onData((event) => {
      if (event.id !== sessionId) return
      if (termRef.current && !bufferingRef.current) {
        termRef.current.write(event.data)
      } else if (pendingRef.current.length < 500) {
        pendingRef.current.push(event.data)
      }
    })
    const closedOff = window.zshell.serial.onClosed((event) => {
      if (event.id !== sessionId) return
      connectedRef.current = false
      setConnected(false)
      const message = event.error || 'Serial connection closed'
      setClosedError(message)
      pendingRef.current = []
      if (termRef.current) {
        termRef.current.write(`\r\n\x1b[2m[${message}]\x1b[0m\r\n`)
      }
    })
    return () => {
      dataOff()
      closedOff()
    }
  }, [sessionId])

  useEffect(() => {
    return () => {
      if (connectedRef.current) void window.zshell.serial.close(sessionId)
      connectedRef.current = false
    }
  }, [sessionId])

  useEffect(() => {
    if (view !== 'console') return
    const host = termHostRef.current
    if (!host) return
    const term = new Terminal({
      fontFamily: `${config.terminal.fontFamily}, "SFMono-Regular", Menlo, monospace`,
      fontSize: config.terminal.fontSize,
      lineHeight: config.terminal.lineHeight,
      cursorStyle: config.terminal.cursorStyle,
      cursorBlink: config.terminal.cursorBlink,
      scrollback: config.terminal.scrollback,
      macOptionIsMeta: config.terminal.macOptionIsMeta,
      allowTransparency: false,
      convertEol: true,
      theme: xtermTheme(theme)
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    termRef.current = term
    fitRef.current = fit
    term.open(host)
    const fitNow = (): void => {
      try {
        fit.fit()
      } catch {
        // The card can be between layout passes.
      }
    }
    fitNow()
    requestAnimationFrame(fitNow)

    const inputDisposable = term.onData((data) => {
      playKey()
      if (connectedRef.current) void window.zshell.serial.write(sessionId, data)
    })
    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown') return true
      const key = event.key.toLowerCase()
      if (event.metaKey && key === 'c' && term.hasSelection()) {
        void window.zshell.app.clipboardWrite(term.getSelection())
        event.preventDefault()
        return false
      }
      if (event.metaKey && key === 'v') {
        void window.zshell.app.clipboardRead().then((text) => {
          if (text) term.paste(text)
        })
        event.preventDefault()
        return false
      }
      if (event.metaKey && key === 'k') {
        term.clear()
        event.preventDefault()
        return false
      }
      return true
    })

    term.write(
      `\x1b[2m[CONNECTED ${settings.port} @ ${settings.baudRate} ${serialFrameLabel(settings)}]\x1b[0m\r\n`
    )
    for (const chunk of pendingRef.current) term.write(chunk)
    pendingRef.current = []
    bufferingRef.current = false

    const observer = new ResizeObserver(fitNow)
    observer.observe(host)
    requestAnimationFrame(() => term.focus())

    return () => {
      inputDisposable.dispose()
      observer.disconnect()
      try {
        term.dispose()
      } catch {
        // Already disposed.
      }
      if (termRef.current === term) {
        termRef.current = null
        fitRef.current = null
      }
    }
    // The console is created once when the view opens; config and theme edits update it below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  useEffect(() => {
    if (termRef.current) termRef.current.options.theme = xtermTheme(theme)
  }, [theme])

  const portChoices = useMemo(() => {
    const optionsByPath = new Map<string, string>()
    for (const port of ports) optionsByPath.set(port.path, port.label || port.path)
    if (settings.port && !optionsByPath.has(settings.port)) {
      optionsByPath.set(settings.port, settings.port)
    }
    return [...optionsByPath.entries()].map(([value, label]) => ({ value, label }))
  }, [ports, settings.port])

  const update = <K extends keyof SerialSettings>(
    key: K,
    value: SerialSettings[K]
  ): void => {
    setSettings((previous) => ({ ...previous, [key]: value }))
    setError('')
  }

  const connect = useCallback(async (): Promise<void> => {
    if (connecting || !settings.port) return
    setError('')
    setClosedError('')
    setConnecting(true)
    bufferingRef.current = true
    pendingRef.current = []
    const input: SerialOpenInput = { id: sessionId, ...settings }
    try {
      const result = await window.zshell.serial.open(input)
      if (!result.ok) {
        bufferingRef.current = false
        pendingRef.current = []
        setError(result.error || 'Could not open the serial port.')
        setConnecting(false)
        return
      }
      connectedRef.current = true
      setConnected(true)
      if (termRef.current) {
        termRef.current.reset()
        termRef.current.write(
          `\x1b[2m[CONNECTED ${settings.port} @ ${settings.baudRate} ${serialFrameLabel(settings)}]\x1b[0m\r\n`
        )
        for (const chunk of pendingRef.current) termRef.current.write(chunk)
        pendingRef.current = []
        bufferingRef.current = false
      }
      setView('console')
      setConnecting(false)
      requestAnimationFrame(() => {
        try {
          fitRef.current?.fit()
        } catch {
          // The card may still be hidden.
        }
        termRef.current?.focus()
      })
    } catch (reason) {
      bufferingRef.current = false
      pendingRef.current = []
      setError(reason instanceof Error ? reason.message : String(reason))
      setConnecting(false)
    }
  }, [connecting, sessionId, settings])

  const closePort = useCallback(async (): Promise<void> => {
    if (!connectedRef.current) return
    connectedRef.current = false
    setConnected(false)
    try {
      await window.zshell.serial.close(sessionId)
    } catch {
      // The session may already be closed by the main process.
    }
  }, [sessionId])

  const disconnect = async (): Promise<void> => {
    await closePort()
    if (termRef.current) termRef.current.write('\r\n\x1b[2m[DISCONNECTED]\x1b[0m\r\n')
  }

  const configure = async (): Promise<void> => {
    await closePort()
    bufferingRef.current = false
    pendingRef.current = []
    setClosedError('')
    setError('')
    setView('setup')
    void refreshPorts()
  }

  if (view === 'idle') {
    return (
      <div className="serial serial-idle">
        <span className="serial-idle-icon">
          <SerialIcon />
        </span>
        <div className="serial-idle-title">NOT CONNECTED</div>
        <div className="serial-idle-meta">
          {settings.port
            ? `${settings.port} @ ${settings.baudRate} ${serialFrameLabel(settings)}`
            : 'NO SERIAL PORT SELECTED'}
        </div>
        <button
          type="button"
          className="serial-button is-primary"
          onClick={() => {
            setError('')
            setView('setup')
            void refreshPorts()
          }}
        >
          CONFIGURE
        </button>
      </div>
    )
  }

  if (view === 'console') {
    const notice = !connected ? closedError || error : ''
    return (
      <div className={cx('serial', 'serial-console', connected && 'is-connected')}>
        <div className="serial-console-bar">
          <div className="serial-console-info">
            <span className="serial-status">
              <span className="serial-status-dot" aria-hidden="true" />
              {connected ? (connecting ? 'CONNECTING' : 'CONNECTED') : 'DISCONNECTED'}
            </span>
            <span className="serial-console-port" title={settings.port}>
              {settings.port}
            </span>
            <span className="serial-console-meta">
              {settings.baudRate} {serialFrameLabel(settings)} / {serialFlowLabel(settings.flowControl)} /{' '}
              {serialCharsetLabel(settings.charset)}
            </span>
          </div>
          <div className="serial-console-actions">
            <button
              type="button"
              className="mini-button"
              disabled={connecting}
              onClick={() => void configure()}
            >
              CONFIGURE
            </button>
            {connected ? (
              <button
                type="button"
                className="mini-button serial-disconnect"
                onClick={() => void disconnect()}
              >
                DISCONNECT
              </button>
            ) : (
              <button
                type="button"
                className="mini-button serial-connect"
                disabled={connecting || !settings.port}
                onClick={() => void connect()}
              >
                {connecting ? 'CONNECTING...' : 'RECONNECT'}
              </button>
            )}
          </div>
        </div>
        {notice ? (
          <div className="serial-banner" role="alert">
            {notice}
          </div>
        ) : null}
        <div
          className="serial-terminal"
          ref={termHostRef}
          aria-label={`Serial console for ${settings.port}`}
        />
      </div>
    )
  }

  const portOptions = [
    {
      value: '',
      label: portsLoading && portChoices.length === 0 ? 'Scanning serial ports...' : 'Select serial port'
    },
    ...portChoices
  ]

  return (
    <div className="serial serial-setup">
      <div className="serial-flow" aria-hidden="true">
        <span className="serial-flow-node is-active">
          <GearIcon />
        </span>
        <span className="serial-flow-line" />
        <span className="serial-flow-node">
          <TerminalIcon />
        </span>
      </div>
      <div className="serial-scroll">
        <div className="serial-field">
          <label className="serial-label" htmlFor={`${uid}-port`}>
            SERIAL PORT
          </label>
          <div className="serial-port-row">
            <span className="serial-select-wrap">
              <select
                id={`${uid}-port`}
                className="serial-select"
                value={settings.port}
                onChange={(event) => update('port', event.target.value)}
              >
                {portOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronIcon />
            </span>
            <button
              type="button"
              className="serial-refresh"
              title="Refresh serial ports"
              aria-label="Refresh serial ports"
              disabled={portsLoading}
              onClick={() => void refreshPorts()}
            >
              <RefreshIcon />
            </button>
          </div>
          {portsError ? (
            <span className="serial-hint tone-danger" role="alert">
              {portsError}
            </span>
          ) : portChoices.length === 0 && !portsLoading ? (
            <span className="serial-hint">
              No serial ports detected. Connect an adapter and refresh.
            </span>
          ) : null}
        </div>

        <SelectField
          id={`${uid}-baud`}
          label="BAUD RATE"
          value={String(settings.baudRate)}
          options={BAUD_OPTIONS.map((option) => ({
            value: String(option.value),
            label: option.label
          }))}
          onChange={(value) => update('baudRate', Number(value))}
        />

        <section className={cx('serial-advanced', advancedOpen && 'is-open')}>
          <button
            type="button"
            className="serial-adv-toggle"
            aria-expanded={advancedOpen}
            aria-controls={`${uid}-advanced`}
            onClick={() => setAdvancedOpen((value) => !value)}
          >
            <span>ADVANCED</span>
            <ChevronIcon open={advancedOpen} />
          </button>
          {advancedOpen ? (
            <div className="serial-adv-panel" id={`${uid}-advanced`}>
              <SelectField
                id={`${uid}-charset`}
                label="CHARSET"
                value={settings.charset}
                options={SERIAL_CHARSETS.map((entry) => ({
                  value: entry.value,
                  label: entry.label
                }))}
                onChange={(value) => update('charset', value as SerialCharset)}
              />
              <Segment<SerialDataBits>
                label="DATA BITS"
                name={`${uid}-data-bits`}
                value={settings.dataBits}
                options={DATA_BIT_OPTIONS}
                onChange={(value) => update('dataBits', value)}
              />
              <Segment<SerialStopBits>
                label="STOP BITS"
                name={`${uid}-stop-bits`}
                value={settings.stopBits}
                options={STOP_BIT_OPTIONS}
                onChange={(value) => update('stopBits', value)}
              />
              <Segment<SerialFlowControl>
                label="FLOW CONTROL"
                name={`${uid}-flow`}
                value={settings.flowControl}
                options={FLOW_OPTIONS}
                onChange={(value) => update('flowControl', value)}
              />
              <Segment<SerialParity>
                label="PARITY"
                name={`${uid}-parity`}
                value={settings.parity}
                options={PARITY_OPTIONS}
                onChange={(value) => update('parity', value)}
              />
            </div>
          ) : null}
        </section>
      </div>

      {error ? (
        <div className="serial-error" role="alert">
          {error}
        </div>
      ) : null}

      <div className="serial-actions">
        <button
          type="button"
          className="serial-button"
          disabled={connecting}
          onClick={() => {
            setError('')
            setView('idle')
          }}
        >
          CLOSE
        </button>
        <button
          type="button"
          className="serial-button is-primary"
          disabled={!settings.port || connecting}
          onClick={() => void connect()}
        >
          {connecting ? 'CONNECTING...' : 'CONNECT'}
        </button>
      </div>
    </div>
  )
}
