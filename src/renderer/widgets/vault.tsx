import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactElement
} from 'react'
import type {
  KnownHostEntry,
  VaultHost,
  VaultHostInput,
  VaultKey,
  VaultKeyGenerateInput,
  VaultKeyTextInput,
  VaultPayload,
  VaultResult,
  VaultSnippet,
  VaultSnippetInput,
  VaultTab
} from '../../shared/types'
import {
  buildSshCommand,
  isPrivateKeyText,
  isPublicKeyText,
  knownHostLabel,
  parseScanTarget,
  validHostname,
  validUser
} from '../../shared/vault'
import {
  getActiveTerminalSession,
  openTerminalTabSession,
  runInTerminal,
  setActiveTabLabel,
  useTerminalKnown
} from '../terminal'
import { watchVaultHostLogin } from '../vault-os-watch'
import { VaultOsIcon } from '../components/vault-os-icon'
import { vaultOsLabel } from '../../shared/vault-os'
import { cx } from '../components/ui'
import type { WidgetProps } from './types'

type NoticeTone = 'ok' | 'warn' | 'danger'

type Notice = {
  text: string
  tone: NoticeTone
  key: number
}

type SubmitResult = {
  ok: boolean
  error?: string
  id?: string
}

type FormState =
  | { kind: 'host'; host?: VaultHost }
  | { kind: 'key' }
  | { kind: 'add-key' }
  | { kind: 'snippet'; snippet?: VaultSnippet }

type KnownHostGroup = {
  id: string
  label: string
  hashed: boolean
  hosts: string[]
  marker: string
  entries: KnownHostEntry[]
}

const TABS: Array<{ id: VaultTab; label: string }> = [
  { id: 'hosts', label: 'HOSTS' },
  { id: 'keys', label: 'KEYS' },
  { id: 'snippets', label: 'SNIPPETS' },
  { id: 'known', label: 'KNOWN HOSTS' }
]

function normalizeTab(value: unknown): VaultTab {
  return value === 'keys' || value === 'snippets' || value === 'known' ? value : 'hosts'
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function matchesQuery(query: string, values: string[]): boolean {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true
  const haystack = values.join(' ').toLowerCase()
  return tokens.every((token) => haystack.includes(token))
}

function groupKnownHosts(entries: KnownHostEntry[]): KnownHostGroup[] {
  const groups = new Map<string, KnownHostGroup>()
  for (const entry of entries) {
    const id = `${entry.marker}|${entry.hosts.join(',')}`
    let group = groups.get(id)
    if (!group) {
      group = {
        id,
        label: knownHostLabel(entry),
        hashed: entry.hashed,
        hosts: entry.hosts,
        marker: entry.marker,
        entries: []
      }
      groups.set(id, group)
    }
    group.entries.push(entry)
  }
  return [...groups.values()]
}

function keySourceLabel(key: VaultKey): string {
  if (key.source === 'ssh-dir') return '~/.ssh'
  if (key.source === 'generated') return 'GENERATED'
  return 'IMPORTED'
}

function hostSummary(host: VaultHost, key?: VaultKey): string {
  const target = host.user ? `${host.user}@${host.host}` : host.host
  const port = host.port && host.port !== 22 ? `:${host.port}` : ''
  const group = host.group ? `[${host.group}] ` : ''
  return `${group}ssh ${target}${port}${key ? ` [${key.label}]` : ''}${
    host.hasPassword ? ' [password]' : ''
  }`
}

function VaultIcon({ name }: { name: VaultTab }): ReactElement {
  if (name === 'hosts') {
    return (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
        <rect x="2" y="2.5" width="12" height="4.2" />
        <rect x="2" y="9.3" width="12" height="4.2" />
        <circle cx="4.6" cy="4.6" r="0.6" fill="currentColor" />
        <circle cx="4.6" cy="11.4" r="0.6" fill="currentColor" />
      </svg>
    )
  }
  if (name === 'keys') {
    return (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
        <circle cx="5" cy="8" r="2.5" />
        <path d="M7.5 8H14M11.5 8V10.5M13.5 8V10" />
      </svg>
    )
  }
  if (name === 'snippets') {
    return (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
        <path d="M5.5 3.5 2.5 8l3 4.5M10.5 3.5l3 4.5-3 4.5" />
      </svg>
    )
  }
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
      <path d="M8 2 3 4v3.6c0 3 2.1 5.3 5 6.4 2.9-1.1 5-3.4 5-6.4V4L8 2Z" />
      <path d="M5.8 8l1.6 1.6L10.4 6.5" />
    </svg>
  )
}

function useVaultPayload(): {
  payload: VaultPayload | null
  error: string
  apply: (result: VaultResult) => void
  refresh: () => Promise<void>
} {
  const [payload, setPayload] = useState<VaultPayload | null>(null)
  const [error, setError] = useState('')

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const next = await window.zshell.vault.get()
      setPayload(next)
      setError('')
    } catch (reason) {
      setError(errorText(reason))
    }
  }, [])

  const apply = useCallback((result: VaultResult): void => {
    if (result.payload) setPayload(result.payload)
  }, [])

  useEffect(() => {
    let active = true
    void window.zshell.vault
      .get()
      .then((next) => {
        if (active) setPayload(next)
      })
      .catch((reason: unknown) => {
        if (active) setError(errorText(reason))
      })
    const off = window.zshell.vault.onChanged((next) => {
      if (active) setPayload(next)
    })
    return () => {
      active = false
      off()
    }
  }, [])

  return { payload, error, apply, refresh }
}

export function VaultWidget({ options }: WidgetProps): ReactElement {
  const showSidebar = options?.showSidebar !== false
  const optionTab = normalizeTab(options?.tab)
  const { payload, error: loadError, apply, refresh } = useVaultPayload()
  const terminalKnown = useTerminalKnown()
  const [tab, setTab] = useState<VaultTab>(optionTab)
  const [filter, setFilter] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [form, setForm] = useState<FormState | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [busy, setBusy] = useState(false)
  const [scanText, setScanText] = useState('')

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => {
      setNotice((current) => (current?.key === notice.key ? null : current))
    }, 3200)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    setTab(optionTab)
    setFilter('')
    setSelectedId('')
    setForm(null)
    setScanText('')
  }, [optionTab])

  const notify = useCallback((text: string, tone: NoticeTone = 'ok'): void => {
    setNotice({ text, tone, key: Date.now() + Math.random() })
  }, [])

  const perform = useCallback(
    async (operation: () => Promise<VaultResult>): Promise<VaultResult | null> => {
      if (busy) return null
      setBusy(true)
      try {
        const result = await operation()
        apply(result)
        if (result.canceled) return result
        if (!result.ok || result.error) {
          notify(result.error || 'OPERATION FAILED', 'danger')
        } else {
          notify(result.info || 'DONE', 'ok')
        }
        return result
      } catch (reason) {
        notify(errorText(reason), 'danger')
        return null
      } finally {
        setBusy(false)
      }
    },
    [apply, busy, notify]
  )

  const keys = payload?.keys ?? []
  const keyById = useMemo(() => new Map(keys.map((key) => [key.id, key])), [keys])
  const knownGroups = useMemo(
    () => groupKnownHosts(payload?.knownHosts ?? []),
    [payload?.knownHosts]
  )

  if (!payload) {
    return (
      <div className="vault vault-loading">
        {loadError ? (
          <div className="vault-empty">
            <div className="vault-empty-title">VAULT UNAVAILABLE</div>
            <div className="vault-empty-hint">{loadError}</div>
          </div>
        ) : (
          <div className="loading">LOADING VAULT</div>
        )}
      </div>
    )
  }

  const hosts = payload.vault.hosts
  const snippets = payload.vault.snippets
  const counts: Record<VaultTab, number> = {
    hosts: hosts.length,
    keys: keys.length,
    snippets: snippets.length,
    known: knownGroups.length
  }

  const switchTab = (next: VaultTab): void => {
    if (next === tab) return
    setTab(next)
    setFilter('')
    setSelectedId('')
    setForm(null)
    setScanText('')
    if (next === 'known' || next === 'keys') void refresh()
  }

  const copyText = (text: string, label: string): void => {
    if (!text) {
      notify(`NO ${label} TO COPY`, 'warn')
      return
    }
    void window.zshell.app
      .clipboardWrite(text)
      .then(() => notify(`COPIED ${label}`, 'ok'))
      .catch((reason: unknown) => notify(errorText(reason), 'danger'))
  }

  const connectHost = (host: VaultHost): void => {
    const key = keyById.get(host.keyId) ?? null
    const command = buildSshCommand(host, key)
    const label = host.label || host.host
    const armPassword = async (sessionId: string): Promise<void> => {
      if (!host.hasPassword) return
      try {
        await window.zshell.vault.armPassword(host.id, sessionId)
      } catch {
        // Fall back to the normal interactive password prompt.
      }
    }
    const run = async (): Promise<void> => {
      const activeSession = getActiveTerminalSession()
      if (activeSession) {
        let remote = false
        try {
          remote = await window.zshell.pty.isRemote(activeSession)
        } catch {
          remote = false
        }
        if (remote && getActiveTerminalSession() === activeSession) {
          const newSession = await openTerminalTabSession({ label })
          if (!newSession) {
            notify('NO ACTIVE TERMINAL', 'warn')
            return
          }
          await armPassword(newSession)
          if (!host.os) {
            watchVaultHostLogin({ hostId: host.id, sessionId: newSession })
          }
          window.zshell.pty.input(newSession, `${command}\r`)
          notify(`NEW TAB ${label}`, 'ok')
          return
        }
      }
      const sessionId = getActiveTerminalSession()
      if (sessionId) await armPassword(sessionId)
      const stopWatching = host.os
        ? null
        : watchVaultHostLogin({ hostId: host.id, sessionId })
      if (runInTerminal(command)) {
        setActiveTabLabel(label)
        notify(`CONNECTING ${label}`, 'ok')
      } else {
        stopWatching?.()
        notify('NO ACTIVE TERMINAL', 'warn')
      }
    }
    void run()
  }

  const copyHostCommand = (host: VaultHost): void => {
    copyText(buildSshCommand(host, keyById.get(host.keyId) ?? null), 'COMMAND')
  }

  const removeHost = (host: VaultHost): void => {
    if (!window.confirm(`Delete host "${host.label || host.host}"?`)) return
    void perform(() => window.zshell.vault.deleteHost(host.id)).then((result) => {
      if (result?.ok && selectedId === host.id) setSelectedId('')
    })
  }

  const submitHost = async (input: VaultHostInput): Promise<SubmitResult> => {
    const result = await perform(() => window.zshell.vault.saveHost(input))
    if (!result) return { ok: false, error: 'ANOTHER ACTION IS RUNNING' }
    if (!result.ok || result.error) {
      return { ok: false, error: result.error || 'SAVE FAILED' }
    }
    if (result.id) setSelectedId(result.id)
    setForm(null)
    return { ok: true, id: result.id }
  }

  const importConfig = (): void => {
    void perform(() => window.zshell.vault.importSshConfig())
  }

  const copyPublicKey = (key: VaultKey): void => {
    if (!key.publicKey) {
      notify('NO PUBLIC KEY AVAILABLE', 'warn')
      return
    }
    copyText(key.publicKey, 'PUBLIC KEY')
  }

  const importKeyFile = async (): Promise<SubmitResult> => {
    const result = await perform(() => window.zshell.vault.importKey())
    if (!result) return { ok: false, error: 'ANOTHER ACTION IS RUNNING' }
    if (result.canceled) return { ok: false }
    if (!result.ok || result.error) {
      return { ok: false, error: result.error || 'IMPORT FAILED' }
    }
    if (result.id) setSelectedId(result.id)
    setForm(null)
    return { ok: true, id: result.id }
  }

  const submitAddKey = async (input: VaultKeyTextInput): Promise<SubmitResult> => {
    const result = await perform(() => window.zshell.vault.importKeyText(input))
    if (!result) return { ok: false, error: 'ANOTHER ACTION IS RUNNING' }
    if (!result.ok || result.error) {
      return { ok: false, error: result.error || 'SAVE FAILED' }
    }
    if (result.id) setSelectedId(result.id)
    setForm(null)
    return { ok: true, id: result.id }
  }

  const submitKey = async (input: VaultKeyGenerateInput): Promise<SubmitResult> => {
    const result = await perform(() => window.zshell.vault.generateKey(input))
    if (!result) return { ok: false, error: 'ANOTHER ACTION IS RUNNING' }
    if (!result.ok || result.error) {
      return { ok: false, error: result.error || 'KEY GENERATION FAILED' }
    }
    if (result.id) setSelectedId(result.id)
    setForm(null)
    return { ok: true, id: result.id }
  }

  const removeKey = (key: VaultKey): void => {
    if (key.source === 'ssh-dir') return
    if (
      !window.confirm(
        `Delete stored key "${key.label}"? Hosts using it will fall back to the ssh agent.`
      )
    ) {
      return
    }
    void perform(() => window.zshell.vault.deleteKey(key.id)).then((result) => {
      if (result?.ok && selectedId === key.id) setSelectedId('')
    })
  }

  const runSnippet = (snippet: VaultSnippet): void => {
    const command = snippet.command.replace(/\r\n?/g, '\n').replace(/\s+$/, '')
    if (!command) return
    if (runInTerminal(command)) {
      notify(`RUN ${snippet.label}`, 'ok')
    } else {
      notify('NO ACTIVE TERMINAL', 'warn')
    }
  }

  const submitSnippet = async (input: VaultSnippetInput): Promise<SubmitResult> => {
    const result = await perform(() => window.zshell.vault.saveSnippet(input))
    if (!result) return { ok: false, error: 'ANOTHER ACTION IS RUNNING' }
    if (!result.ok || result.error) {
      return { ok: false, error: result.error || 'SAVE FAILED' }
    }
    if (result.id) setSelectedId(result.id)
    setForm(null)
    return { ok: true, id: result.id }
  }

  const removeSnippet = (snippet: VaultSnippet): void => {
    if (!window.confirm(`Delete snippet "${snippet.label}"?`)) return
    void perform(() => window.zshell.vault.deleteSnippet(snippet.id)).then((result) => {
      if (result?.ok && selectedId === snippet.id) setSelectedId('')
    })
  }

  const scanHost = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const target = parseScanTarget(scanText)
    if (!target) {
      notify('INVALID HOST OR PORT', 'danger')
      return
    }
    void perform(() =>
      window.zshell.vault.scanKnownHost({ host: target.host, port: target.port })
    ).then((result) => {
      if (result?.ok) setScanText('')
    })
  }

  const removeKnownGroup = (group: KnownHostGroup): void => {
    if (!window.confirm(`Remove known host "${group.label}"?`)) return
    const lines = group.entries.map((entry) => entry.line)
    void perform(() => window.zshell.vault.removeKnownHosts(lines)).then((result) => {
      if (result?.ok && selectedId === group.id) setSelectedId('')
    })
  }

  const noticeText = notice ? notice.text.toUpperCase() : ''

  const footer = (selection: ReactElement | null, hint: string): ReactElement => (
    <div className={cx('vault-foot', selection && 'has-selection')}>
      {selection ?? (
        <>
          <span className={cx('vault-foot-hint', notice && `tone-${notice.tone}`)}>
            {noticeText || hint}
          </span>
          <span className={cx('mono', terminalKnown ? 'tone-ok' : 'tone-warn')}>
            {terminalKnown ? 'TERMINAL READY' : 'NO TERMINAL'}
          </span>
        </>
      )}
    </div>
  )

  const selectionInfo = (
    title: string,
    meta: string,
    tooltip?: string
  ): ReactElement => (
    <div className="vault-sel-info">
      <span className="vault-sel-title ellipsis">{title}</span>
      <span
        className={cx('vault-sel-meta mono ellipsis', notice && `tone-${notice.tone}`)}
        title={notice ? undefined : tooltip ?? meta}
      >
        {notice ? noticeText : meta}
      </span>
    </div>
  )

  const tabList = (top: boolean): ReactElement => (
    <div
      className={top ? 'vault-top-tabs' : 'vault-side'}
      role="tablist"
      aria-label="SSH Vault sections"
    >
      {TABS.map((entry) => (
        <button
          key={entry.id}
          type="button"
          role="tab"
          aria-selected={tab === entry.id}
          className={cx('vault-nav-item', tab === entry.id && 'is-active')}
          onClick={() => switchTab(entry.id)}
        >
          <span className="vault-nav-icon">
            <VaultIcon name={entry.id} />
          </span>
          <span className="vault-nav-label">{entry.label}</span>
          <span className="vault-nav-count">{counts[entry.id]}</span>
        </button>
      ))}
    </div>
  )

  const query = filter.trim().toLowerCase()

  const renderHosts = (): ReactElement => {
    const filtered = hosts.filter((host) =>
      matchesQuery(query, [host.label, host.host, host.user, host.group])
    )
    const selected = hosts.find((host) => host.id === selectedId) ?? null
    const selectedKey = selected ? keyById.get(selected.keyId) ?? null : null
    return (
      <div className="vault-tab" role="tabpanel">
        <div className="vault-toolbar">
          <button
            type="button"
            className="mini-button vault-add"
            onClick={() => setForm({ kind: 'host' })}
          >
            + NEW HOST
          </button>
          <input
            className="vault-search"
            value={filter}
            placeholder="Filter hosts"
            aria-label="Filter hosts"
            spellCheck={false}
            onChange={(event) => setFilter(event.target.value)}
          />
          <button
            type="button"
            className="mini-button"
            disabled={busy}
            title="Import concrete Host entries from ~/.ssh/config"
            onClick={importConfig}
          >
            IMPORT CONFIG
          </button>
        </div>
        <div className="vault-list">
          {filtered.map((host) => (
            <button
              key={host.id}
              type="button"
              className={cx('vault-tile', selectedId === host.id && 'is-selected')}
              onClick={() => setSelectedId(host.id)}
              onDoubleClick={() => connectHost(host)}
              title={`Double-click to connect: ${buildSshCommand(host, keyById.get(host.keyId) ?? null)}${
                host.os
                  ? `\nDetected system: ${host.osLabel || vaultOsLabel(host.os)}`
                  : ''
              }`}
            >
              <span
                className={cx('vault-tile-icon', host.os && 'has-os')}
                title={host.os ? host.osLabel || vaultOsLabel(host.os) : undefined}
              >
                {host.os ? <VaultOsIcon os={host.os} /> : <VaultIcon name="hosts" />}
              </span>
              <span className="vault-tile-copy">
                <span className="vault-tile-label ellipsis">{host.label || host.host}</span>
                <span className="vault-tile-meta ellipsis">
                  {hostSummary(host, keyById.get(host.keyId))}
                </span>
              </span>
            </button>
          ))}
          {hosts.length === 0 ? (
            <div className="vault-empty">
              <div className="vault-empty-title">NO SAVED HOSTS</div>
              <div className="vault-empty-hint">
                Add a host or import the Host entries from ~/.ssh/config.
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="vault-empty">
              <div className="vault-empty-title">NO MATCHING HOSTS</div>
            </div>
          ) : null}
        </div>
        {footer(
          selected ? (
            <>
              {selectionInfo(
                selected.label || selected.host,
                buildSshCommand(selected, selectedKey)
              )}
              <div className="vault-sel-actions">
                <button type="button" className="mini-button" onClick={() => connectHost(selected)}>
                  CONNECT
                </button>
                <button
                  type="button"
                  className="mini-button"
                  onClick={() => setForm({ kind: 'host', host: selected })}
                >
                  EDIT
                </button>
                <button
                  type="button"
                  className="mini-button"
                  onClick={() => copyHostCommand(selected)}
                >
                  COPY
                </button>
                <button
                  type="button"
                  className="mini-button vault-danger"
                  onClick={() => removeHost(selected)}
                >
                  DELETE
                </button>
              </div>
            </>
          ) : null,
          'DOUBLE-CLICK A HOST TO CONNECT'
        )}
      </div>
    )
  }

  const renderKeys = (): ReactElement => {
    const filtered = keys.filter((key) =>
      matchesQuery(query, [
        key.label,
        key.type,
        key.fingerprint,
        key.comment,
        keySourceLabel(key)
      ])
    )
    const selected = keys.find((key) => key.id === selectedId) ?? null
    return (
      <div className="vault-tab" role="tabpanel">
        <div className="vault-toolbar">
          <button
            type="button"
            className="mini-button vault-add"
            disabled={busy}
            onClick={() => setForm({ kind: 'add-key' })}
          >
            + ADD KEY
          </button>
          <button
            type="button"
            className="mini-button vault-add"
            onClick={() => setForm({ kind: 'key' })}
          >
            + NEW KEY
          </button>
          <input
            className="vault-search"
            value={filter}
            placeholder="Filter keys"
            aria-label="Filter keys"
            spellCheck={false}
            onChange={(event) => setFilter(event.target.value)}
          />
          <button
            type="button"
            className="mini-button"
            title="Rescan ~/.ssh and the vault"
            onClick={() => void refresh()}
          >
            REFRESH
          </button>
        </div>
        <div className="vault-list">
          {filtered.map((key) => (
            <button
              key={key.id}
              type="button"
              className={cx(
                'vault-tile',
                selectedId === key.id && 'is-selected',
                key.exists === false && 'is-missing'
              )}
              onClick={() => setSelectedId(key.id)}
              onDoubleClick={() => copyPublicKey(key)}
              title={`Double-click to copy public key\n${key.path}`}
            >
              <span className="vault-tile-icon">
                <VaultIcon name="keys" />
              </span>
              <span className="vault-tile-copy">
                <span className="vault-tile-label ellipsis">{key.label}</span>
                <span className="vault-tile-meta ellipsis">
                  {key.type}
                  {key.bits ? ` ${key.bits}` : ''} - {keySourceLabel(key)}
                  {key.exists === false ? ' - MISSING' : ''}
                </span>
              </span>
            </button>
          ))}
          {keys.length === 0 ? (
            <div className="vault-empty">
              <div className="vault-empty-title">NO KEYS FOUND</div>
              <div className="vault-empty-hint">
                Paste or import a private key, or generate a new one. Keys in ~/.ssh appear
                here automatically.
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="vault-empty">
              <div className="vault-empty-title">NO MATCHING KEYS</div>
            </div>
          ) : null}
        </div>
        {footer(
          selected ? (
            <>
              {selectionInfo(
                selected.label,
                `${selected.fingerprint || selected.type}${
                  selected.exists === false ? ' - FILE MISSING' : ''
                }`,
                selected.path
              )}
              <div className="vault-sel-actions">
                <button
                  type="button"
                  className="mini-button"
                  disabled={!selected.publicKey}
                  title="Copy the public key line"
                  onClick={() => copyPublicKey(selected)}
                >
                  COPY PUB
                </button>
                <button
                  type="button"
                  className="mini-button"
                  title={selected.path}
                  onClick={() => copyText(selected.path, 'KEY PATH')}
                >
                  COPY PATH
                </button>
                {selected.source !== 'ssh-dir' ? (
                  <button
                    type="button"
                    className="mini-button vault-danger"
                    onClick={() => removeKey(selected)}
                  >
                    DELETE
                  </button>
                ) : null}
              </div>
            </>
          ) : null,
          'DOUBLE-CLICK A KEY TO COPY ITS PUBLIC KEY'
        )}
      </div>
    )
  }

  const renderSnippets = (): ReactElement => {
    const filtered = snippets.filter((snippet) =>
      matchesQuery(query, [snippet.label, snippet.command, snippet.description])
    )
    const selected = snippets.find((snippet) => snippet.id === selectedId) ?? null
    return (
      <div className="vault-tab" role="tabpanel">
        <div className="vault-toolbar">
          <button
            type="button"
            className="mini-button vault-add"
            onClick={() => setForm({ kind: 'snippet' })}
          >
            + NEW SNIPPET
          </button>
          <input
            className="vault-search"
            value={filter}
            placeholder="Filter snippets"
            aria-label="Filter snippets"
            spellCheck={false}
            onChange={(event) => setFilter(event.target.value)}
          />
        </div>
        <div className="vault-list">
          {filtered.map((snippet) => (
            <button
              key={snippet.id}
              type="button"
              className={cx('vault-tile', selectedId === snippet.id && 'is-selected')}
              onClick={() => setSelectedId(snippet.id)}
              onDoubleClick={() => runSnippet(snippet)}
              title={`Double-click to run:\n${snippet.command}`}
            >
              <span className="vault-tile-icon">
                <VaultIcon name="snippets" />
              </span>
              <span className="vault-tile-copy">
                <span className="vault-tile-label ellipsis">{snippet.label}</span>
                <span className="vault-tile-meta mono ellipsis">{snippet.command}</span>
              </span>
            </button>
          ))}
          {snippets.length === 0 ? (
            <div className="vault-empty">
              <div className="vault-empty-title">NO SNIPPETS</div>
              <div className="vault-empty-hint">
                Save commands you run often and send them to the active terminal with a double-click.
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="vault-empty">
              <div className="vault-empty-title">NO MATCHING SNIPPETS</div>
            </div>
          ) : null}
        </div>
        {footer(
          selected ? (
            <>
              {selectionInfo(selected.label, selected.command)}
              <div className="vault-sel-actions">
                <button type="button" className="mini-button" onClick={() => runSnippet(selected)}>
                  RUN
                </button>
                <button
                  type="button"
                  className="mini-button"
                  onClick={() => copyText(selected.command, 'COMMAND')}
                >
                  COPY
                </button>
                <button
                  type="button"
                  className="mini-button"
                  onClick={() => setForm({ kind: 'snippet', snippet: selected })}
                >
                  EDIT
                </button>
                <button
                  type="button"
                  className="mini-button vault-danger"
                  onClick={() => removeSnippet(selected)}
                >
                  DELETE
                </button>
              </div>
            </>
          ) : null,
          'DOUBLE-CLICK A SNIPPET TO RUN IT'
        )}
      </div>
    )
  }

  const renderKnown = (): ReactElement => {
    const filtered = knownGroups.filter((group) =>
      matchesQuery(query, [
        group.label,
        group.marker,
        ...group.hosts,
        ...group.entries.map(
          (entry) => `${entry.keyType} ${entry.fingerprint} ${entry.comment}`
        )
      ])
    )
    const selected = knownGroups.find((group) => group.id === selectedId) ?? null
    return (
      <div className="vault-tab" role="tabpanel">
        <div className="vault-toolbar">
          <input
            className="vault-search"
            value={filter}
            placeholder="Filter known hosts"
            aria-label="Filter known hosts"
            spellCheck={false}
            onChange={(event) => setFilter(event.target.value)}
          />
          <button
            type="button"
            className="mini-button"
            title="Reload ~/.ssh/known_hosts"
            onClick={() => void refresh()}
          >
            REFRESH
          </button>
        </div>
        <form className="vault-scan" onSubmit={scanHost}>
          <input
            className="vault-search"
            value={scanText}
            placeholder="Scan host or host:port into known_hosts"
            aria-label="Host to scan"
            spellCheck={false}
            onChange={(event) => setScanText(event.target.value)}
          />
          <button
            type="submit"
            className="mini-button"
            disabled={busy || scanText.trim().length === 0}
          >
            SCAN
          </button>
        </form>
        <div className="vault-list">
          {filtered.map((group) => (
            <button
              key={group.id}
              type="button"
              className={cx('vault-tile', selectedId === group.id && 'is-selected')}
              onClick={() => setSelectedId(group.id)}
              title={group.hosts.join(', ')}
            >
              <span className="vault-tile-icon">
                <VaultIcon name="known" />
              </span>
              <span className="vault-tile-copy">
                <span className="vault-tile-label ellipsis">{group.label}</span>
                <span className="vault-tile-meta ellipsis">
                  {group.marker ? `${group.marker} ` : ''}
                  {group.entries.length} KEY{group.entries.length === 1 ? '' : 'S'} -{' '}
                  {group.entries[0]?.keyType ?? 'UNKNOWN'}
                </span>
              </span>
            </button>
          ))}
          {knownGroups.length === 0 ? (
            <div className="vault-empty">
              <div className="vault-empty-title">NO KNOWN HOSTS</div>
              <div className="vault-empty-hint">
                Scan a host above to append its keys to ~/.ssh/known_hosts.
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="vault-empty">
              <div className="vault-empty-title">NO MATCHING KNOWN HOSTS</div>
            </div>
          ) : null}
        </div>
        {footer(
          selected ? (
            <>
              {selectionInfo(
                selected.label,
                `${selected.entries[0]?.fingerprint || `${selected.entries.length} entries`}${
                  selected.entries.length > 1
                    ? ` (+${selected.entries.length - 1} MORE)`
                    : ''
                }`
              )}
              <div className="vault-sel-actions">
                {!selected.hashed ? (
                  <button
                    type="button"
                    className="mini-button"
                    onClick={() => copyText(selected.hosts.join(', '), 'HOST')}
                  >
                    COPY HOST
                  </button>
                ) : null}
                <button
                  type="button"
                  className="mini-button vault-danger"
                  onClick={() => removeKnownGroup(selected)}
                >
                  REMOVE
                </button>
              </div>
            </>
          ) : null,
          'KEYS FROM ~/.SSH/KNOWN_HOSTS'
        )}
      </div>
    )
  }

  const formTitle = form
    ? form.kind === 'host'
      ? form.host
        ? `EDIT HOST: ${form.host.label || form.host.host}`
        : 'NEW HOST'
      : form.kind === 'key'
        ? 'NEW KEY'
        : form.kind === 'add-key'
          ? 'ADD KEY'
          : form.snippet
            ? `EDIT SNIPPET: ${form.snippet.label}`
            : 'NEW SNIPPET'
    : ''

  return (
    <div className="vault">
      {showSidebar ? tabList(false) : null}
      <div className="vault-main">
        {!showSidebar ? tabList(true) : null}
        {tab === 'hosts'
          ? renderHosts()
          : tab === 'keys'
            ? renderKeys()
            : tab === 'snippets'
              ? renderSnippets()
              : renderKnown()}
      </div>

      {form ? (
        <div className="vault-form-layer">
          <div
            className="vault-form-shell"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation()
                setForm(null)
              }
            }}
          >
            <div className="vault-form-head">
              <span className="ellipsis">{formTitle}</span>
              <button type="button" className="mini-button" onClick={() => setForm(null)}>
                CLOSE
              </button>
            </div>
            {form.kind === 'host' ? (
              <HostForm
                key={form.host?.id ?? 'new-host'}
                host={form.host}
                keys={keys}
                onSubmit={submitHost}
                onCancel={() => setForm(null)}
              />
            ) : form.kind === 'key' ? (
              <KeyForm onSubmit={submitKey} onCancel={() => setForm(null)} />
            ) : form.kind === 'add-key' ? (
              <AddKeyForm
                onSubmit={submitAddKey}
                onImportFile={importKeyFile}
                onCancel={() => setForm(null)}
              />
            ) : (
              <SnippetForm
                key={form.snippet?.id ?? 'new-snippet'}
                snippet={form.snippet}
                onSubmit={submitSnippet}
                onCancel={() => setForm(null)}
              />
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function HostForm({
  host,
  keys,
  onSubmit,
  onCancel
}: {
  host?: VaultHost
  keys: VaultKey[]
  onSubmit: (input: VaultHostInput) => Promise<SubmitResult>
  onCancel: () => void
}): ReactElement {
  const [label, setLabel] = useState(host?.label ?? '')
  const [address, setAddress] = useState(host?.host ?? '')
  const [user, setUser] = useState(host?.user ?? '')
  const [port, setPort] = useState(String(host?.port ?? 22))
  const [keyId, setKeyId] = useState(host?.keyId ?? '')
  const [password, setPassword] = useState('')
  const [clearPassword, setClearPassword] = useState(false)
  const [group, setGroup] = useState(host?.group ?? '')
  const [notes, setNotes] = useState(host?.notes ?? '')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const availableKeys = keys.filter((key) => key.exists !== false)
  const keyMissing = keyId.length > 0 && !availableKeys.some((key) => key.id === keyId)

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const trimmedHost = address.trim()
    if (!validHostname(trimmedHost)) {
      setError('Enter a valid hostname or IP address.')
      return
    }
    const trimmedUser = user.trim()
    if (!validUser(trimmedUser)) {
      setError('User contains characters that are not allowed.')
      return
    }
    const portNumber = port.trim() === '' ? 22 : Number(port)
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
      setError('Port must be between 1 and 65535.')
      return
    }
    setError('')
    setSubmitting(true)
    const result = await onSubmit({
      id: host?.id,
      label: label.trim(),
      host: trimmedHost,
      user: trimmedUser,
      port: portNumber,
      keyId,
      password: password || undefined,
      clearPassword: clearPassword && !password ? true : undefined,
      group: group.trim(),
      notes: notes.trim()
    })
    if (!result.ok) {
      setError(result.error || 'Could not save host.')
      setSubmitting(false)
    }
  }

  return (
    <form className="vault-form" onSubmit={submit}>
      <div className="vault-form-grid">
        <label className="vault-field is-wide">
          <span className="vault-label">Label</span>
          <input
            className="vault-input"
            value={label}
            autoFocus
            spellCheck={false}
            placeholder="prod web"
            onChange={(event) => setLabel(event.target.value)}
          />
        </label>
        <label className="vault-field">
          <span className="vault-label">Host</span>
          <input
            className="vault-input"
            value={address}
            required
            spellCheck={false}
            placeholder="hostname or IP"
            onChange={(event) => setAddress(event.target.value)}
          />
        </label>
        <label className="vault-field">
          <span className="vault-label">User</span>
          <input
            className="vault-input"
            value={user}
            spellCheck={false}
            placeholder="root (optional)"
            onChange={(event) => setUser(event.target.value)}
          />
        </label>
        <label className="vault-field">
          <span className="vault-label">Port</span>
          <input
            className="vault-input"
            value={port}
            inputMode="numeric"
            spellCheck={false}
            placeholder="22"
            onChange={(event) => setPort(event.target.value)}
          />
        </label>
        <label className="vault-field">
          <span className="vault-label">Group</span>
          <input
            className="vault-input"
            value={group}
            spellCheck={false}
            placeholder="prod, client..."
            onChange={(event) => setGroup(event.target.value)}
          />
        </label>
        <label className="vault-field is-wide">
          <span className="vault-label">Key</span>
          <select
            className="vault-select"
            value={keyId}
            onChange={(event) => setKeyId(event.target.value)}
          >
            <option value="">None (ssh config / agent)</option>
            {availableKeys.map((key) => (
              <option value={key.id} key={key.id}>
                {key.label} ({key.type}
                {key.source === 'ssh-dir' ? ', ~/.ssh' : ', vault'})
              </option>
            ))}
            {keyMissing ? <option value={keyId}>Missing key ({keyId})</option> : null}
          </select>
        </label>
        <label className="vault-field is-wide">
          <span className="vault-label">Password</span>
          <input
            className="vault-input"
            type="password"
            value={password}
            autoComplete="new-password"
            spellCheck={false}
            maxLength={1024}
            placeholder={
              host?.hasPassword
                ? 'Saved password (leave blank to keep)'
                : 'Optional password for SSH login'
            }
            onChange={(event) => {
              setPassword(event.target.value)
              if (event.target.value) setClearPassword(false)
            }}
          />
        </label>
        {host?.hasPassword ? (
          <label className="vault-check is-wide">
            <input
              type="checkbox"
              checked={clearPassword}
              disabled={password.length > 0}
              onChange={(event) => setClearPassword(event.target.checked)}
            />
            <span>Remove saved password</span>
          </label>
        ) : null}
        <label className="vault-field is-wide">
          <span className="vault-label">Notes</span>
          <input
            className="vault-input"
            value={notes}
            spellCheck={false}
            placeholder="Optional notes"
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>
      </div>
      {error ? <div className="vault-form-error">{error}</div> : null}
      <div className="vault-form-actions">
        <button type="submit" className="mini-button vault-primary" disabled={submitting}>
          {submitting ? 'SAVING...' : 'SAVE HOST'}
        </button>
        <button type="button" className="mini-button" onClick={onCancel}>
          CANCEL
        </button>
      </div>
    </form>
  )
}

function AddKeyForm({
  onSubmit,
  onImportFile,
  onCancel
}: {
  onSubmit: (input: VaultKeyTextInput) => Promise<SubmitResult>
  onImportFile: () => Promise<SubmitResult>
  onCancel: () => void
}): ReactElement {
  const [label, setLabel] = useState('')
  const [privateKey, setPrivateKey] = useState('')
  const [publicKey, setPublicKey] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [importing, setImporting] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const trimmedLabel = label.trim()
    if (!trimmedLabel) {
      setError('Enter a label for the key.')
      return
    }
    if (!isPrivateKeyText(privateKey)) {
      setError('Paste a private key that starts with -----BEGIN ... PRIVATE KEY-----.')
      return
    }
    if (publicKey.trim() && !isPublicKeyText(publicKey)) {
      setError('Public key must be one OpenSSH public key line.')
      return
    }
    setError('')
    setSubmitting(true)
    const result = await onSubmit({
      label: trimmedLabel,
      privateKey,
      publicKey: publicKey.trim() || undefined
    })
    if (!result.ok) {
      setError(result.error || 'Could not save the key.')
      setSubmitting(false)
    }
  }

  const chooseFile = async (): Promise<void> => {
    if (importing || submitting) return
    setError('')
    setImporting(true)
    const result = await onImportFile()
    if (!result.ok) {
      if (result.error) setError(result.error)
      setImporting(false)
    }
  }

  const busy = submitting || importing

  return (
    <form className="vault-form" onSubmit={submit}>
      <p className="vault-form-hint">
        Paste an existing private key, or choose a key file from disk. The key is stored in
        the ZShell vault keys folder with 0600 permissions and never leaves this machine.
        Encrypted keys are supported and prompt for their passphrase when used.
      </p>
      <div className="vault-form-grid">
        <label className="vault-field is-wide">
          <span className="vault-label">Label</span>
          <input
            className="vault-input"
            value={label}
            autoFocus
            spellCheck={false}
            placeholder="my server key"
            onChange={(event) => setLabel(event.target.value)}
          />
        </label>
        <label className="vault-field is-wide">
          <span className="vault-label">Private key</span>
          <textarea
            className="vault-textarea vault-key-textarea"
            value={privateKey}
            rows={6}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
            onChange={(event) => setPrivateKey(event.target.value)}
          />
        </label>
        <label className="vault-field is-wide">
          <span className="vault-label">Public key (optional)</span>
          <textarea
            className="vault-textarea vault-key-textarea"
            value={publicKey}
            rows={3}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder="ssh-ed25519 AAAA... (derived when possible)"
            onChange={(event) => setPublicKey(event.target.value)}
          />
        </label>
      </div>
      {error ? <div className="vault-form-error">{error}</div> : null}
      <div className="vault-form-actions">
        <button type="submit" className="mini-button vault-primary" disabled={busy}>
          {submitting ? 'SAVING...' : 'SAVE KEY'}
        </button>
        <button
          type="button"
          className="mini-button"
          disabled={busy}
          onClick={() => void chooseFile()}
        >
          {importing ? 'OPENING...' : 'CHOOSE FILE'}
        </button>
        <button type="button" className="mini-button" onClick={onCancel}>
          CANCEL
        </button>
      </div>
    </form>
  )
}

function KeyForm({
  onSubmit,
  onCancel
}: {
  onSubmit: (input: VaultKeyGenerateInput) => Promise<SubmitResult>
  onCancel: () => void
}): ReactElement {
  const [label, setLabel] = useState('')
  const [type, setType] = useState<'ed25519' | 'rsa'>('ed25519')
  const [bits, setBits] = useState('3072')
  const [comment, setComment] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const trimmedLabel = label.trim()
    if (!trimmedLabel) {
      setError('Enter a name for the key.')
      return
    }
    if (passphrase && passphrase.length < 5) {
      setError('Passphrase must be at least 5 characters, or leave it empty.')
      return
    }
    setError('')
    setSubmitting(true)
    const result = await onSubmit({
      label: trimmedLabel,
      type,
      bits: type === 'rsa' ? Number(bits) : undefined,
      comment: comment.trim(),
      passphrase
    })
    if (!result.ok) {
      setError(result.error || 'Key generation failed.')
      setSubmitting(false)
    }
  }

  return (
    <form className="vault-form" onSubmit={submit}>
      <p className="vault-form-hint">
        Generates a key pair in the ZShell vault keys folder with 0600 permissions.
        The public key is stored with the key and can be copied from the Keys tab.
        The passphrase is passed to ssh-keygen and is never stored.
      </p>
      <div className="vault-form-grid">
        <label className="vault-field is-wide">
          <span className="vault-label">Label</span>
          <input
            className="vault-input"
            value={label}
            autoFocus
            spellCheck={false}
            placeholder="deploy key"
            onChange={(event) => setLabel(event.target.value)}
          />
        </label>
        <label className="vault-field">
          <span className="vault-label">Type</span>
          <select
            className="vault-select"
            value={type}
            onChange={(event) => setType(event.target.value === 'rsa' ? 'rsa' : 'ed25519')}
          >
            <option value="ed25519">ED25519</option>
            <option value="rsa">RSA</option>
          </select>
        </label>
        {type === 'rsa' ? (
          <label className="vault-field">
            <span className="vault-label">Bits</span>
            <select
              className="vault-select"
              value={bits}
              onChange={(event) => setBits(event.target.value)}
            >
              <option value="3072">3072</option>
              <option value="4096">4096</option>
            </select>
          </label>
        ) : (
          <span />
        )}
        <label className="vault-field is-wide">
          <span className="vault-label">Comment</span>
          <input
            className="vault-input"
            value={comment}
            spellCheck={false}
            placeholder="name@host (optional)"
            onChange={(event) => setComment(event.target.value)}
          />
        </label>
        <label className="vault-field is-wide">
          <span className="vault-label">Passphrase</span>
          <input
            className="vault-input"
            type="password"
            value={passphrase}
            autoComplete="new-password"
            placeholder="Optional, leave empty for no passphrase"
            onChange={(event) => setPassphrase(event.target.value)}
          />
        </label>
      </div>
      {error ? <div className="vault-form-error">{error}</div> : null}
      <div className="vault-form-actions">
        <button type="submit" className="mini-button vault-primary" disabled={submitting}>
          {submitting ? 'GENERATING...' : 'GENERATE KEY'}
        </button>
        <button type="button" className="mini-button" onClick={onCancel}>
          CANCEL
        </button>
      </div>
    </form>
  )
}

function SnippetForm({
  snippet,
  onSubmit,
  onCancel
}: {
  snippet?: VaultSnippet
  onSubmit: (input: VaultSnippetInput) => Promise<SubmitResult>
  onCancel: () => void
}): ReactElement {
  const [label, setLabel] = useState(snippet?.label ?? '')
  const [command, setCommand] = useState(snippet?.command ?? '')
  const [description, setDescription] = useState(snippet?.description ?? '')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!label.trim()) {
      setError('Enter a label for the snippet.')
      return
    }
    if (!command.trim()) {
      setError('Enter the command to run.')
      return
    }
    setError('')
    setSubmitting(true)
    const result = await onSubmit({
      id: snippet?.id,
      label: label.trim(),
      command,
      description: description.trim()
    })
    if (!result.ok) {
      setError(result.error || 'Could not save snippet.')
      setSubmitting(false)
    }
  }

  return (
    <form className="vault-form" onSubmit={submit}>
      <div className="vault-form-grid">
        <label className="vault-field is-wide">
          <span className="vault-label">Label</span>
          <input
            className="vault-input"
            value={label}
            autoFocus
            spellCheck={false}
            placeholder="restart nginx"
            onChange={(event) => setLabel(event.target.value)}
          />
        </label>
        <label className="vault-field is-wide">
          <span className="vault-label">Command</span>
          <textarea
            className="vault-textarea"
            value={command}
            rows={3}
            spellCheck={false}
            placeholder="sudo systemctl restart nginx"
            onChange={(event) => setCommand(event.target.value)}
          />
        </label>
        <label className="vault-field is-wide">
          <span className="vault-label">Description</span>
          <input
            className="vault-input"
            value={description}
            spellCheck={false}
            placeholder="Optional note"
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
      </div>
      {error ? <div className="vault-form-error">{error}</div> : null}
      <div className="vault-form-actions">
        <button type="submit" className="mini-button vault-primary" disabled={submitting}>
          {submitting ? 'SAVING...' : 'SAVE SNIPPET'}
        </button>
        <button type="button" className="mini-button" onClick={onCancel}>
          CANCEL
        </button>
      </div>
    </form>
  )
}
