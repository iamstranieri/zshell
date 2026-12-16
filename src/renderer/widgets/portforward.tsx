import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactElement
} from 'react'
import type {
  ForwardKind,
  PortForwardRule,
  VaultHost,
  VaultKey,
  VaultPayload
} from '../../shared/types'
import {
  FORWARD_KINDS,
  FORWARD_KIND_BADGES,
  FORWARD_KIND_DESCRIPTIONS,
  FORWARD_KIND_LABELS,
  FORWARD_KIND_TITLES,
  buildForwardCommand,
  draftFromRule,
  forwardSpec,
  forwardTitle,
  newForwardDraft,
  validateForwardDraft,
  type ForwardDraft,
  type ForwardDraftField
} from '../../shared/forward'
import {
  openTerminalTabSession,
  runInTerminal,
  setActiveTabLabel
} from '../terminal'
import { cx } from '../components/ui'
import type { WidgetProps } from './types'

type GlyphKind = 'terminal' | 'firewall' | 'server' | 'globe'
type FeedbackTone = 'ok' | 'warn' | 'danger'

function EditIcon(): ReactElement {
  return (
    <svg
      viewBox="0 0 16 16"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M11.2 2.3a1.4 1.4 0 0 1 2 2L5.6 11.9l-2.8.8.8-2.8 7.6-7.6Z" />
      <path d="M10 3.6l2.4 2.4" />
    </svg>
  )
}

function CopyIcon(): ReactElement {
  return (
    <svg
      viewBox="0 0 16 16"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.2" />
      <path d="M3.5 10.5H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h6.5a1 1 0 0 1 1 1v.5" />
    </svg>
  )
}

function TrashIcon(): ReactElement {
  return (
    <svg
      viewBox="0 0 16 16"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M6.8 7v3.8M9.2 7v3.8" />
    </svg>
  )
}

function ForwardGlyph({ type }: { type: GlyphKind }): ReactElement {
  if (type === 'terminal') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4.5" width="18" height="13" rx="2" />
        <path d="M7 9l2.8 2.2L7 13.4M11.5 13.6h4M8 20h8M12 17.5V20" />
      </svg>
    )
  }
  if (type === 'firewall') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
        <rect x="3.5" y="4" width="17" height="16" rx="1.4" />
        <path d="M3.5 9.3h17M3.5 14.6h17M9.3 4v5.3M15.2 4v5.3M6.2 9.3v5.3M12 9.3v5.3M17.8 9.3v5.3M9.3 14.6V20M15.2 14.6V20" />
        <path d="M12 10.8c1.4 1.7 2 2.7 2 3.6a2 2 0 0 1-4 0c0-.9.6-1.9 2-3.6Z" fill="currentColor" stroke="none" />
      </svg>
    )
  }
  if (type === 'server') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
        <rect x="5" y="3.5" width="14" height="4.5" rx="1" />
        <rect x="5" y="9.7" width="14" height="4.5" rx="1" />
        <rect x="7.5" y="15.9" width="9" height="4.5" rx="1" />
        <circle cx="8" cy="5.7" r=".6" fill="currentColor" />
        <circle cx="8" cy="11.9" r=".6" fill="currentColor" />
        <circle cx="10.2" cy="18.1" r=".6" fill="currentColor" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <path d="M4 12h16M12 4c2.5 2.2 3.8 5 3.8 8s-1.3 5.8-3.8 8c-2.5-2.2-3.8-5-3.8-8S9.5 6.2 12 4Z" />
    </svg>
  )
}

function ForwardDiagram({ draft }: { draft: ForwardDraft }): ReactElement {
  const host = draft.host.trim() || 'ssh host'
  const local = draft.localPort.trim() ? `:${draft.localPort.trim()}` : ':port'
  const remote = draft.remotePort.trim() ? `:${draft.remotePort.trim()}` : ':port'
  const destHost = draft.destAddress.trim() || 'destination'
  const destPort = draft.destPort.trim() ? `:${draft.destPort.trim()}` : ''
  const dest = `${destHost}${destPort}`

  const nodes: Array<{ label: string; value: string; glyph: GlyphKind }> =
    draft.kind === 'local'
      ? [
          { label: 'LOCAL', value: local, glyph: 'terminal' },
          { label: 'SSH HOST', value: host, glyph: 'firewall' },
          { label: 'DESTINATION', value: dest, glyph: 'server' }
        ]
      : draft.kind === 'remote'
        ? [
            { label: 'REMOTE', value: remote, glyph: 'terminal' },
            { label: 'SSH HOST', value: host, glyph: 'firewall' },
            { label: 'DESTINATION', value: dest, glyph: 'server' }
          ]
        : [
            { label: 'SOCKS', value: local, glyph: 'terminal' },
            { label: 'SSH HOST', value: host, glyph: 'firewall' },
            { label: 'ANY TARGET', value: 'INTERNET', glyph: 'globe' }
          ]

  return (
    <div className={cx('pf-diagram', `is-${draft.kind}`)} aria-hidden="true">
      <div className="pf-diagram-track">
        {nodes.map((node, index) => (
          <Fragment key={node.label}>
            {index > 0 ? (
              <span className="pf-link">
                <span className="pf-link-line" />
                <span className="pf-link-head" />
              </span>
            ) : null}
            <div className={cx('pf-node', index === 1 && 'is-host')}>
              <span className="pf-node-icon">
                <ForwardGlyph type={node.glyph} />
              </span>
              <span className="pf-node-label">{node.label}</span>
              <span className="pf-node-value mono" title={node.value}>
                {node.value}
              </span>
            </div>
          </Fragment>
        ))}
      </div>
    </div>
  )
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export function PortForwardWidget({
  options,
  onUpdateOptions
}: WidgetProps): ReactElement {
  const rules: PortForwardRule[] = useMemo(() => {
    const raw = Array.isArray(options?.rules) ? options.rules : []
    return raw.filter(
      (entry: unknown): entry is PortForwardRule =>
        !!entry &&
        typeof entry === 'object' &&
        typeof (entry as PortForwardRule).id === 'string' &&
        ((entry as PortForwardRule).kind === 'local' ||
          (entry as PortForwardRule).kind === 'remote' ||
          (entry as PortForwardRule).kind === 'dynamic') &&
        typeof (entry as PortForwardRule).host === 'string'
    )
  }, [options?.rules])

  const [vault, setVault] = useState<VaultPayload | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [editing, setEditing] = useState<{ draft: ForwardDraft; isNew: boolean } | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [startingId, setStartingId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ text: string; tone: FeedbackTone } | null>(null)
  const [hostPickerOpen, setHostPickerOpen] = useState(false)
  const newWrapRef = useRef<HTMLDivElement | null>(null)
  const mountedRef = useRef(true)

  const notify = (text: string, tone: FeedbackTone = 'ok'): void => {
    setFeedback({ text, tone })
  }

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => setFeedback(null), 3600)
    return () => clearTimeout(timer)
  }, [feedback])

  useEffect(() => {
    let active = true
    const load = async (): Promise<void> => {
      try {
        const payload = await window.zshell.vault.get()
        if (active) setVault(payload)
      } catch {
        // The rule form still accepts custom hosts without vault data.
      }
    }
    void load()
    const off = window.zshell.vault.onChanged((payload) => {
      if (active) setVault(payload)
    })
    return () => {
      active = false
      off()
    }
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (event: PointerEvent): void => {
      if (!newWrapRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    return () => window.removeEventListener('pointerdown', onPointerDown)
  }, [menuOpen])

  const hosts = vault?.vault.hosts ?? []
  const keys = vault?.keys ?? []
  const hostById = useMemo(() => new Map(hosts.map((host) => [host.id, host])), [hosts])
  const keyById = useMemo(() => new Map(keys.map((key) => [key.id, key])), [keys])

  const resolveRule = (
    rule: PortForwardRule
  ): { host: VaultHost | null; key: VaultKey | null; command: string; missing: boolean } => {
    const host = rule.hostId ? hostById.get(rule.hostId) ?? null : null
    const missing = Boolean(rule.hostId) && !host
    const key = host ? keyById.get(host.keyId) ?? null : null
    return {
      host,
      key,
      missing,
      command: missing ? '' : buildForwardCommand(rule, host, key)
    }
  }

  const persistRules = async (
    nextRules: PortForwardRule[],
    successText: string
  ): Promise<boolean> => {
    if (!onUpdateOptions) {
      const message = 'WIDGET CONFIG IS NOT WRITABLE'
      if (editing) setFormError(message)
      else notify(message, 'danger')
      return false
    }
    setSaving(true)
    try {
      const result = await onUpdateOptions({ ...asRecord(options), rules: nextRules })
      if (!result.ok) {
        const message = (result.error || 'CANNOT SAVE CONFIG').toUpperCase()
        if (editing) setFormError(message)
        else notify(message, 'danger')
        return false
      }
      notify(successText, 'ok')
      return true
    } catch (error) {
      const message = (error instanceof Error ? error.message : 'CANNOT SAVE CONFIG').toUpperCase()
      if (editing) setFormError(message)
      else notify(message, 'danger')
      return false
    } finally {
      if (mountedRef.current) setSaving(false)
    }
  }

  const openNew = (kind: ForwardKind): void => {
    const id = `fwd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    setEditing({ draft: newForwardDraft(kind, id), isNew: true })
    setFieldErrors({})
    setFormError('')
    setHostPickerOpen(false)
    setMenuOpen(false)
  }

  const openEdit = (rule: PortForwardRule): void => {
    setEditing({ draft: draftFromRule(rule), isNew: false })
    setFieldErrors({})
    setFormError('')
    setHostPickerOpen(false)
    setMenuOpen(false)
  }

  const cancelEdit = (): void => {
    setEditing(null)
    setFieldErrors({})
    setFormError('')
    setHostPickerOpen(false)
  }

  const switchKind = (kind: ForwardKind): void => {
    if (!editing || editing.draft.kind === kind) return
    setEditing({ ...editing, draft: { ...editing.draft, kind } })
    setFieldErrors({})
    setFormError('')
    setHostPickerOpen(false)
  }

  const updateDraft = (field: ForwardDraftField, value: string): void => {
    if (!editing) return
    setEditing({ ...editing, draft: { ...editing.draft, [field]: value } })
    setFormError('')
    if (fieldErrors[field]) {
      setFieldErrors((previous) => {
        const next = { ...previous }
        delete next[field]
        return next
      })
    }
  }

  const updateHostText = (value: string): void => {
    if (!editing) return
    setEditing({ ...editing, draft: { ...editing.draft, host: value, hostId: '' } })
    setFormError('')
    if (fieldErrors.host) {
      setFieldErrors((previous) => {
        const next = { ...previous }
        delete next.host
        return next
      })
    }
  }

  const selectVaultHost = (host: VaultHost): void => {
    if (!editing) return
    setEditing({
      ...editing,
      draft: {
        ...editing.draft,
        hostId: host.id,
        host: host.label.trim() || host.host
      }
    })
    setHostPickerOpen(false)
    setFormError('')
    if (fieldErrors.host) {
      setFieldErrors((previous) => {
        const next = { ...previous }
        delete next.host
        return next
      })
    }
  }

  const submitForm = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!editing || saving) return
    const validation = validateForwardDraft(editing.draft)
    if (!validation.rule) {
      setFieldErrors(validation.errors)
      setFormError('FIX THE HIGHLIGHTED FIELDS BEFORE SAVING')
      return
    }
    const nextRule = validation.rule
    setFieldErrors({})
    setFormError('')
    const nextRules = editing.isNew
      ? [...rules, nextRule]
      : rules.map((rule) => (rule.id === nextRule.id ? nextRule : rule))
    const saved = await persistRules(nextRules, editing.isNew ? 'FORWARDING CREATED' : 'FORWARDING SAVED')
    if (saved) setEditing(null)
  }

  const removeRule = (rule: PortForwardRule): void => {
    const title = forwardTitle(rule)
    if (!window.confirm(`Delete forwarding "${title}"?`)) return
    void persistRules(
      rules.filter((entry) => entry.id !== rule.id),
      'FORWARDING DELETED'
    )
  }

  const copyRuleCommand = (rule: PortForwardRule): void => {
    const resolved = resolveRule(rule)
    if (resolved.missing) {
      notify('VAULT HOST NOT FOUND', 'warn')
      return
    }
    void window.zshell.app
      .clipboardWrite(resolved.command)
      .then(() => notify('COPIED COMMAND', 'ok'))
      .catch(() => notify('CLIPBOARD FAILED', 'danger'))
  }

  const startRule = async (rule: PortForwardRule): Promise<void> => {
    if (startingId) return
    const resolved = resolveRule(rule)
    if (resolved.missing) {
      notify('VAULT HOST NOT FOUND', 'warn')
      return
    }
    setStartingId(rule.id)
    const label = forwardTitle(rule)
    try {
      const sessionId = await openTerminalTabSession({ label })
      if (sessionId) {
        if (resolved.host?.hasPassword) {
          try {
            await window.zshell.vault.armPassword(resolved.host.id, sessionId)
          } catch {
            // Fall back to the normal interactive password prompt.
          }
        }
        window.zshell.pty.input(sessionId, `${resolved.command}\r`)
        notify(`STARTED IN NEW TAB: ${label}`, 'ok')
      } else if (runInTerminal(resolved.command)) {
        setActiveTabLabel(label)
        notify(`STARTED: ${label}`, 'ok')
      } else {
        notify('NO ACTIVE TERMINAL', 'warn')
      }
    } catch (error) {
      notify((error instanceof Error ? error.message : 'CANNOT START TUNNEL').toUpperCase(), 'danger')
    } finally {
      if (mountedRef.current) setStartingId(null)
    }
  }

  const renderFieldError = (field: ForwardDraftField): ReactElement | null =>
    fieldErrors[field] ? (
      <span className="pf-field-error" role="alert">
        {fieldErrors[field]}
      </span>
    ) : null

  if (editing) {
    const draft = editing.draft
    const selectedHost = draft.hostId ? hostById.get(draft.hostId) ?? null : null
    const hostFieldLabel =
      draft.kind === 'remote' ? 'Remote host' : 'Intermediate host'
    const hostPlaceholder = `${hostFieldLabel} *`

    return (
      <div className="pf-root pf-root-form">
        <div className="pf-form-head">
          <button
            type="button"
            className="mini-button pf-back"
            onClick={cancelEdit}
            disabled={saving}
          >
            BACK
          </button>
          <span className="pf-form-title">
            {editing.isNew ? 'NEW PORT FORWARDING' : 'EDIT PORT FORWARDING'}
          </span>
        </div>
        <form className="pf-form" onSubmit={(event) => void submitForm(event)} noValidate>
          <div className="pf-form-scroll">
            <div className="pf-segment" role="tablist" aria-label="Forwarding type">
              {FORWARD_KINDS.map((kind) => (
                <button
                  type="button"
                  key={kind}
                  role="tab"
                  aria-selected={draft.kind === kind}
                  className={cx('pf-seg', draft.kind === kind && 'is-active')}
                  onClick={() => switchKind(kind)}
                >
                  {FORWARD_KIND_LABELS[kind]}
                </button>
              ))}
            </div>

            <ForwardDiagram draft={draft} />

            {formError ? (
              <div className="pf-form-error" role="alert">
                {formError}
              </div>
            ) : null}

            <div className="pf-fields">
              <label className="pf-label-row">
                <span className={cx('pf-kind-badge', `is-${draft.kind}`)}>
                  {FORWARD_KIND_BADGES[draft.kind]}
                </span>
                <input
                  className="pf-input"
                  value={draft.label}
                  placeholder="Label"
                  aria-label="Label"
                  maxLength={80}
                  onChange={(event) => updateDraft('label', event.target.value)}
                />
              </label>

              {draft.kind === 'local' ? (
                <>
                  <div className="pf-field">
                    <input
                      className={cx('pf-input', fieldErrors.localPort && 'is-error')}
                      value={draft.localPort}
                      placeholder="Local port number *"
                      aria-label="Local port number"
                      inputMode="numeric"
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => updateDraft('localPort', event.target.value)}
                    />
                    {renderFieldError('localPort')}
                  </div>
                  <div className="pf-field">
                    <input
                      className={cx('pf-input', fieldErrors.bindAddress && 'is-error')}
                      value={draft.bindAddress}
                      placeholder="Bind address"
                      aria-label="Bind address"
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => updateDraft('bindAddress', event.target.value)}
                    />
                    {renderFieldError('bindAddress')}
                  </div>
                  <div className="pf-host-field">
                    <div className="pf-host-row">
                      <div className={cx('pf-host-box', fieldErrors.host && 'is-error')}>
                        <input
                          className="pf-input pf-host-input"
                          value={draft.host}
                          placeholder={hostPlaceholder}
                          aria-label={hostFieldLabel}
                          autoComplete="off"
                          spellCheck={false}
                          onChange={(event) => updateHostText(event.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        className="pf-hosts-btn"
                        onClick={() => setHostPickerOpen((value) => !value)}
                        aria-expanded={hostPickerOpen}
                        aria-haspopup="listbox"
                      >
                        Hosts
                      </button>
                    </div>
                    {selectedHost ? (
                      <span className="pf-host-meta mono">
                        VAULT {selectedHost.user ? `${selectedHost.user}@` : ''}
                        {selectedHost.host}
                        {selectedHost.port && selectedHost.port !== 22 ? `:${selectedHost.port}` : ''}
                      </span>
                    ) : null}
                    {renderFieldError('host')}
                    {hostPickerOpen ? (
                      <div className="pf-hosts-pop" role="listbox" aria-label="SSH vault hosts">
                        <div className="pf-hosts-pop-head">
                          <span>SSH VAULT HOSTS</span>
                          <button
                            type="button"
                            className="pf-hosts-close"
                            onClick={() => setHostPickerOpen(false)}
                          >
                            CLOSE
                          </button>
                        </div>
                        {!vault ? (
                          <div className="pf-hosts-empty">LOADING VAULT HOSTS</div>
                        ) : hosts.length === 0 ? (
                          <div className="pf-hosts-empty">
                            NO VAULT HOSTS YET. ADD HOSTS IN THE SSH VAULT WIDGET OR TYPE A HOST ABOVE.
                          </div>
                        ) : (
                          <div className="pf-hosts-list">
                            {hosts.map((host) => (
                              <button
                                type="button"
                                key={host.id}
                                role="option"
                                aria-selected={draft.hostId === host.id}
                                className={cx('pf-host-option', draft.hostId === host.id && 'is-active')}
                                onClick={() => selectVaultHost(host)}
                              >
                                <span className="pf-host-option-label">{host.label || host.host}</span>
                                <span className="pf-host-option-meta mono">
                                  {host.user ? `${host.user}@` : ''}
                                  {host.host}
                                  {host.port && host.port !== 22 ? `:${host.port}` : ''}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                  <div className="pf-field">
                    <input
                      className={cx('pf-input', fieldErrors.destAddress && 'is-error')}
                      value={draft.destAddress}
                      placeholder="Destination address *"
                      aria-label="Destination address"
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => updateDraft('destAddress', event.target.value)}
                    />
                    {renderFieldError('destAddress')}
                  </div>
                  <div className="pf-field">
                    <input
                      className={cx('pf-input', fieldErrors.destPort && 'is-error')}
                      value={draft.destPort}
                      placeholder="Destination port number *"
                      aria-label="Destination port number"
                      inputMode="numeric"
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => updateDraft('destPort', event.target.value)}
                    />
                    {renderFieldError('destPort')}
                  </div>
                </>
              ) : null}

              {draft.kind === 'remote' ? (
                <>
                  <div className="pf-host-field">
                    <div className="pf-host-row">
                      <div className={cx('pf-host-box', fieldErrors.host && 'is-error')}>
                        <input
                          className="pf-input pf-host-input"
                          value={draft.host}
                          placeholder={hostPlaceholder}
                          aria-label={hostFieldLabel}
                          autoComplete="off"
                          spellCheck={false}
                          onChange={(event) => updateHostText(event.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        className="pf-hosts-btn"
                        onClick={() => setHostPickerOpen((value) => !value)}
                        aria-expanded={hostPickerOpen}
                        aria-haspopup="listbox"
                      >
                        Hosts
                      </button>
                    </div>
                    {selectedHost ? (
                      <span className="pf-host-meta mono">
                        VAULT {selectedHost.user ? `${selectedHost.user}@` : ''}
                        {selectedHost.host}
                        {selectedHost.port && selectedHost.port !== 22 ? `:${selectedHost.port}` : ''}
                      </span>
                    ) : null}
                    {renderFieldError('host')}
                    {hostPickerOpen ? (
                      <div className="pf-hosts-pop" role="listbox" aria-label="SSH vault hosts">
                        <div className="pf-hosts-pop-head">
                          <span>SSH VAULT HOSTS</span>
                          <button
                            type="button"
                            className="pf-hosts-close"
                            onClick={() => setHostPickerOpen(false)}
                          >
                            CLOSE
                          </button>
                        </div>
                        {!vault ? (
                          <div className="pf-hosts-empty">LOADING VAULT HOSTS</div>
                        ) : hosts.length === 0 ? (
                          <div className="pf-hosts-empty">
                            NO VAULT HOSTS YET. ADD HOSTS IN THE SSH VAULT WIDGET OR TYPE A HOST ABOVE.
                          </div>
                        ) : (
                          <div className="pf-hosts-list">
                            {hosts.map((host) => (
                              <button
                                type="button"
                                key={host.id}
                                role="option"
                                aria-selected={draft.hostId === host.id}
                                className={cx('pf-host-option', draft.hostId === host.id && 'is-active')}
                                onClick={() => selectVaultHost(host)}
                              >
                                <span className="pf-host-option-label">{host.label || host.host}</span>
                                <span className="pf-host-option-meta mono">
                                  {host.user ? `${host.user}@` : ''}
                                  {host.host}
                                  {host.port && host.port !== 22 ? `:${host.port}` : ''}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                  <div className="pf-field">
                    <input
                      className={cx('pf-input', fieldErrors.remotePort && 'is-error')}
                      value={draft.remotePort}
                      placeholder="Remote port number *"
                      aria-label="Remote port number"
                      inputMode="numeric"
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => updateDraft('remotePort', event.target.value)}
                    />
                    {renderFieldError('remotePort')}
                  </div>
                  <div className="pf-field">
                    <input
                      className={cx('pf-input', fieldErrors.bindAddress && 'is-error')}
                      value={draft.bindAddress}
                      placeholder="Bind address"
                      aria-label="Bind address"
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => updateDraft('bindAddress', event.target.value)}
                    />
                    {renderFieldError('bindAddress')}
                  </div>
                  <div className="pf-field">
                    <input
                      className={cx('pf-input', fieldErrors.destAddress && 'is-error')}
                      value={draft.destAddress}
                      placeholder="Destination address *"
                      aria-label="Destination address"
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => updateDraft('destAddress', event.target.value)}
                    />
                    {renderFieldError('destAddress')}
                  </div>
                  <div className="pf-field">
                    <input
                      className={cx('pf-input', fieldErrors.destPort && 'is-error')}
                      value={draft.destPort}
                      placeholder="Destination port number *"
                      aria-label="Destination port number"
                      inputMode="numeric"
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => updateDraft('destPort', event.target.value)}
                    />
                    {renderFieldError('destPort')}
                  </div>
                </>
              ) : null}

              {draft.kind === 'dynamic' ? (
                <>
                  <div className="pf-field">
                    <input
                      className={cx('pf-input', fieldErrors.localPort && 'is-error')}
                      value={draft.localPort}
                      placeholder="Local port number *"
                      aria-label="Local port number"
                      inputMode="numeric"
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => updateDraft('localPort', event.target.value)}
                    />
                    {renderFieldError('localPort')}
                  </div>
                  <div className="pf-field">
                    <input
                      className={cx('pf-input', fieldErrors.bindAddress && 'is-error')}
                      value={draft.bindAddress}
                      placeholder="Bind address"
                      aria-label="Bind address"
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => updateDraft('bindAddress', event.target.value)}
                    />
                    {renderFieldError('bindAddress')}
                  </div>
                  <div className="pf-host-field">
                    <div className="pf-host-row">
                      <div className={cx('pf-host-box', fieldErrors.host && 'is-error')}>
                        <input
                          className="pf-input pf-host-input"
                          value={draft.host}
                          placeholder={hostPlaceholder}
                          aria-label={hostFieldLabel}
                          autoComplete="off"
                          spellCheck={false}
                          onChange={(event) => updateHostText(event.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        className="pf-hosts-btn"
                        onClick={() => setHostPickerOpen((value) => !value)}
                        aria-expanded={hostPickerOpen}
                        aria-haspopup="listbox"
                      >
                        Hosts
                      </button>
                    </div>
                    {selectedHost ? (
                      <span className="pf-host-meta mono">
                        VAULT {selectedHost.user ? `${selectedHost.user}@` : ''}
                        {selectedHost.host}
                        {selectedHost.port && selectedHost.port !== 22 ? `:${selectedHost.port}` : ''}
                      </span>
                    ) : null}
                    {renderFieldError('host')}
                    {hostPickerOpen ? (
                      <div className="pf-hosts-pop" role="listbox" aria-label="SSH vault hosts">
                        <div className="pf-hosts-pop-head">
                          <span>SSH VAULT HOSTS</span>
                          <button
                            type="button"
                            className="pf-hosts-close"
                            onClick={() => setHostPickerOpen(false)}
                          >
                            CLOSE
                          </button>
                        </div>
                        {!vault ? (
                          <div className="pf-hosts-empty">LOADING VAULT HOSTS</div>
                        ) : hosts.length === 0 ? (
                          <div className="pf-hosts-empty">
                            NO VAULT HOSTS YET. ADD HOSTS IN THE SSH VAULT WIDGET OR TYPE A HOST ABOVE.
                          </div>
                        ) : (
                          <div className="pf-hosts-list">
                            {hosts.map((host) => (
                              <button
                                type="button"
                                key={host.id}
                                role="option"
                                aria-selected={draft.hostId === host.id}
                                className={cx('pf-host-option', draft.hostId === host.id && 'is-active')}
                                onClick={() => selectVaultHost(host)}
                              >
                                <span className="pf-host-option-label">{host.label || host.host}</span>
                                <span className="pf-host-option-meta mono">
                                  {host.user ? `${host.user}@` : ''}
                                  {host.host}
                                  {host.port && host.port !== 22 ? `:${host.port}` : ''}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          </div>
          <div className="pf-form-foot">
            <span className="pf-foot-hint mono">SAVED IN CONFIG JSON</span>
            <div className="pf-form-actions">
              <button type="button" className="mini-button" onClick={cancelEdit} disabled={saving}>
                CANCEL
              </button>
              <button type="submit" className="mini-button is-primary" disabled={saving}>
                {saving ? 'SAVING' : 'SAVE'}
              </button>
            </div>
          </div>
        </form>
      </div>
    )
  }

  return (
    <div className="pf-root">
      <div className="pf-toolbar">
        <div className="pf-new-wrap" ref={newWrapRef}>
          <div className="pf-split">
            <button
              type="button"
              className="pf-new-btn"
              onClick={() => openNew('local')}
              title="New local forwarding"
            >
              <span className="pf-plus" aria-hidden="true">
                +
              </span>
              NEW FORWARDING
            </button>
            <button
              type="button"
              className="pf-caret-btn"
              aria-label="Choose forwarding type"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((value) => !value)}
            >
              <span className={cx('pf-caret', menuOpen && 'is-open')} aria-hidden="true" />
            </button>
          </div>
          {menuOpen ? (
            <div className="pf-menu" role="menu">
              {FORWARD_KINDS.map((kind) => (
                <button
                  type="button"
                  className="pf-menu-item"
                  role="menuitem"
                  key={kind}
                  onClick={() => openNew(kind)}
                >
                  <span className={cx('pf-kind-badge', `is-${kind}`)}>
                    {FORWARD_KIND_BADGES[kind]}
                  </span>
                  <span className="pf-menu-text">
                    <span className="pf-menu-title">{FORWARD_KIND_TITLES[kind]}</span>
                    <span className="pf-menu-desc">{FORWARD_KIND_DESCRIPTIONS[kind]}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <span
          className={cx('pf-toolbar-status', feedback && `tone-${feedback.tone}`)}
          title={feedback?.text}
          role="status"
          aria-live="polite"
        >
          {feedback ? feedback.text : `${rules.length} RULE${rules.length === 1 ? '' : 'S'}`}
        </span>
      </div>

      <div className="pf-content">
        {rules.length === 0 ? (
          <div className="pf-empty">
            <div className="pf-empty-title">NO PORT FORWARDING RULES</div>
            <div className="pf-empty-copy">
              Create a local, remote or dynamic SSH tunnel. Pick a vault host or type any SSH target.
              Each rule starts in a new terminal tab.
            </div>
            <div className="pf-empty-actions">
              {FORWARD_KINDS.map((kind) => (
                <button
                  type="button"
                  key={kind}
                  className="mini-button"
                  onClick={() => openNew(kind)}
                >
                  <span className={cx('pf-kind-badge', `is-${kind}`)}>
                    {FORWARD_KIND_BADGES[kind]}
                  </span>
                  {FORWARD_KIND_LABELS[kind].toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="pf-list">
            {rules.map((rule) => {
              const resolved = resolveRule(rule)
              const title = forwardTitle(rule)
              const hostDetail = resolved.host
                ? `${rule.host} (${resolved.host.user ? `${resolved.host.user}@` : ''}${resolved.host.host}${
                    resolved.host.port && resolved.host.port !== 22 ? `:${resolved.host.port}` : ''
                  })`
                : rule.host
              return (
                <div className={cx('pf-rule', `is-${rule.kind}`)} key={rule.id}>
                  <div className="pf-rule-top">
                    <button
                      type="button"
                      className="pf-rule-main"
                      onClick={() => openEdit(rule)}
                      title={`Edit ${title}`}
                    >
                      <span className={cx('pf-kind-badge', `is-${rule.kind}`)}>
                        {FORWARD_KIND_BADGES[rule.kind]}
                      </span>
                      <span className="pf-rule-text">
                        <span className="pf-rule-title">{title}</span>
                        <span className="pf-rule-spec mono">{forwardSpec(rule)}</span>
                      </span>
                    </button>
                  </div>
                  <div className="pf-rule-route mono" title={resolved.command || undefined}>
                    {resolved.missing ? (
                      <span className="tone-warn">VAULT HOST NOT FOUND</span>
                    ) : (
                      <span className="ellipsis">via {hostDetail}</span>
                    )}
                  </div>
                  <div className="pf-rule-actions">
                    <button
                      type="button"
                      className="mini-button pf-start"
                      disabled={startingId === rule.id || resolved.missing}
                      title={resolved.command || 'Vault host not found'}
                      onClick={() => void startRule(rule)}
                    >
                      {startingId === rule.id ? 'STARTING' : 'START'}
                    </button>
                    <span className="pf-rule-spacer" />
                    <button
                      type="button"
                      className="pf-icon-btn"
                      aria-label={`Edit ${title}`}
                      title="Edit forwarding"
                      onClick={() => openEdit(rule)}
                    >
                      <EditIcon />
                    </button>
                    <button
                      type="button"
                      className="pf-icon-btn"
                      aria-label={`Copy SSH command for ${title}`}
                      title="Copy SSH command"
                      onClick={() => copyRuleCommand(rule)}
                    >
                      <CopyIcon />
                    </button>
                    <button
                      type="button"
                      className="pf-icon-btn is-danger"
                      aria-label={`Delete ${title}`}
                      title="Delete forwarding"
                      onClick={() => removeRule(rule)}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
