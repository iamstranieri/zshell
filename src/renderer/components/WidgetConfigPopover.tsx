import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactElement
} from 'react'
import { createPortal } from 'react-dom'
import type { WidgetInstance } from '../../shared/types'
import { WIDGETS } from '../../shared/widget-defs'
import {
  sanitizeWidgetOptions,
  type ConfigFieldSpec,
  type ConfigOption,
  type ItemFieldSpec
} from '../../shared/widget-config'
import { useInfo } from '../app-context'
import { cx } from './ui'
import { shortPath } from '../format'

type SaveResult = { ok: boolean; error?: string }

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function TagsControl({
  field,
  value,
  onChange
}: {
  field: Extract<ConfigFieldSpec, { kind: 'tags' }>
  value: unknown
  onChange: (value: string[]) => void
}): ReactElement {
  const values = Array.isArray(value) ? value.map((entry) => String(entry ?? '')) : []
  const [draft, setDraft] = useState('')

  const add = (): void => {
    const next = draft.trim()
    if (!next) return
    onChange([...values, next])
    setDraft('')
  }

  return (
    <div className="wc-tags">
      {values.length > 0 ? (
        <div className="wc-tag-list">
          {values.map((entry, index) => (
            <div className="wc-tag-row" key={index}>
              <input
                className={cx('wc-input', field.mono && 'mono')}
                value={entry}
                aria-label={`${field.label} ${index + 1}`}
                onChange={(event) => {
                  const next = [...values]
                  next[index] = event.target.value
                  onChange(next)
                }}
              />
              <button
                type="button"
                className="mini-button wc-remove"
                aria-label={`Remove ${field.label} ${index + 1}`}
                onClick={() => onChange(values.filter((_item, current) => current !== index))}
              >
                REMOVE
              </button>
            </div>
          ))}
        </div>
      ) : null}
      <div className="wc-tag-add">
        <input
          className={cx('wc-input', field.mono && 'mono')}
          value={draft}
          placeholder={field.placeholder}
          aria-label={`New ${field.label}`}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              add()
            }
          }}
        />
        <button type="button" className="mini-button" onClick={add} disabled={!draft.trim()}>
          {field.addLabel ?? 'ADD'}
        </button>
      </div>
    </div>
  )
}

function ChecklistControl({
  field,
  value,
  onChange
}: {
  field: Extract<ConfigFieldSpec, { kind: 'checklist' }>
  value: unknown
  onChange: (value: string[]) => void
}): ReactElement {
  const current = Array.isArray(value) ? value.map((entry) => String(entry)) : []
  const options: ConfigOption[] = [...field.options]
  for (const entry of current) {
    if (!options.some((option) => option.value === entry)) {
      options.push({ value: entry, label: entry })
    }
  }

  return (
    <div className="wc-checks" role="group" aria-label={field.label}>
      {options.map((option) => {
        const checked = current.includes(option.value)
        return (
          <label className="wc-check" key={option.value}>
            <input
              type="checkbox"
              checked={checked}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...current, option.value]
                    : current.filter((entry) => entry !== option.value)
                )
              }
            />
            <span>{option.label}</span>
          </label>
        )
      })}
    </div>
  )
}

function ItemFieldControl({
  field,
  value,
  onChange
}: {
  field: ItemFieldSpec
  value: unknown
  onChange: (value: unknown) => void
}): ReactElement {
  if (field.kind === 'toggle') {
    return (
      <label className="wc-check wc-item-toggle">
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>{field.label}</span>
      </label>
    )
  }

  if (field.kind === 'select') {
    const current = value === undefined || value === null ? '' : String(value)
    const options = field.options ?? []
    return (
      <label className="wc-item-field">
        <span className="wc-label">{field.label}</span>
        <select
          className="wc-input wc-select"
          value={current}
          onChange={(event) =>
            onChange(field.numeric ? Number(event.target.value) : event.target.value)
          }
        >
          {current === '' ? <option value="">Select</option> : null}
          {current !== '' && !options.some((option) => option.value === current) ? (
            <option value={current}>{current} (custom)</option>
          ) : null}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    )
  }

  if (field.kind === 'number') {
    const display =
      typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
    return (
      <label className="wc-item-field">
        <span className="wc-label">{field.label}</span>
        <input
          className="wc-input mono"
          type="number"
          value={display}
          min={field.min}
          max={field.max}
          step={field.step}
          placeholder={field.placeholder}
          onChange={(event) => {
            const raw = event.target.value
            if (raw === '') {
              onChange(field.optional ? undefined : '')
              return
            }
            const parsed = Number(raw)
            onChange(Number.isFinite(parsed) ? parsed : raw)
          }}
        />
      </label>
    )
  }

  return (
    <label className="wc-item-field">
      <span className="wc-label">{field.label}</span>
      <input
        className={cx('wc-input', field.mono && 'mono')}
        value={typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value)}
        placeholder={field.placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

function ItemsControl({
  field,
  value,
  onChange
}: {
  field: Extract<ConfigFieldSpec, { kind: 'items' }>
  value: unknown
  onChange: (value: Array<Record<string, unknown>>) => void
}): ReactElement {
  const items = Array.isArray(value)
    ? value.filter(
        (entry): entry is Record<string, unknown> =>
          !!entry && typeof entry === 'object' && !Array.isArray(entry)
      )
    : []

  const updateItem = (index: number, key: string, nextValue: unknown): void => {
    const next = items.map((entry) => ({ ...entry }))
    const item = { ...(next[index] ?? {}) }
    if (nextValue === undefined) delete item[key]
    else item[key] = nextValue
    next[index] = item
    onChange(next)
  }

  return (
    <div className="wc-items">
      {items.length === 0 ? (
        <div className="wc-empty">{field.emptyText ?? 'Nothing added yet.'}</div>
      ) : null}
      {items.map((item, index) => {
        const titleValue = field.itemLabelKey ? item[field.itemLabelKey] : undefined
        const title =
          typeof titleValue === 'string' && titleValue.trim()
            ? titleValue.trim()
            : `#${index + 1}`
        return (
          <div className="wc-item" key={index}>
            <div className="wc-item-head">
              <span className="wc-item-title">
                <span className="wc-item-index mono">#{index + 1}</span>
                {title}
              </span>
              <button
                type="button"
                className="mini-button wc-remove"
                onClick={() => onChange(items.filter((_entry, current) => current !== index))}
              >
                REMOVE
              </button>
            </div>
            <div className="wc-item-grid">
              {field.fields.map((sub) => (
                <ItemFieldControl
                  key={sub.key}
                  field={sub}
                  value={item[sub.key]}
                  onChange={(nextValue) => updateItem(index, sub.key, nextValue)}
                />
              ))}
            </div>
          </div>
        )
      })}
      <button
        type="button"
        className="mini-button wc-add"
        onClick={() => onChange([...items, structuredClone(field.newItem)])}
      >
        {field.addLabel ?? 'ADD'}
      </button>
    </div>
  )
}

function ConfigFieldControl({
  field,
  value,
  onChange
}: {
  field: ConfigFieldSpec
  value: unknown
  onChange: (value: unknown) => void
}): ReactElement {
  const full = field.kind === 'tags' || field.kind === 'checklist' || field.kind === 'items'

  if (field.kind === 'toggle') {
    return (
      <div className="wc-field is-toggle">
        <label className="wc-check">
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(event) => onChange(event.target.checked)}
          />
          <span>{field.label}</span>
        </label>
        {field.hint ? <span className="wc-hint">{field.hint}</span> : null}
      </div>
    )
  }

  return (
    <div className={cx('wc-field', full && 'is-full')}>
      <span className="wc-label">{field.label}</span>
      {field.kind === 'number' ? (
        <input
          className="wc-input mono"
          type="number"
          value={typeof value === 'number' && Number.isFinite(value) ? value : ''}
          min={field.min}
          max={field.max}
          step={field.step}
          placeholder={field.placeholder}
          onChange={(event) => {
            const raw = event.target.value
            if (raw === '') {
              onChange(undefined)
              return
            }
            const parsed = Number(raw)
            if (Number.isFinite(parsed)) onChange(parsed)
          }}
        />
      ) : null}
      {field.kind === 'text' ? (
        <input
          className={cx('wc-input', field.mono && 'mono')}
          value={
            typeof value === 'string'
              ? value
              : value === undefined || value === null
                ? ''
                : String(value)
          }
          placeholder={field.placeholder}
          maxLength={field.maxLength}
          spellCheck={false}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : null}
      {field.kind === 'select' ? (
        <select
          className="wc-input wc-select"
          value={value === undefined || value === null ? '' : String(value)}
          onChange={(event) =>
            onChange(field.numeric ? Number(event.target.value) : event.target.value)
          }
        >
          {value === undefined || value === null || value === '' ? (
            <option value="">Select</option>
          ) : null}
          {value !== undefined &&
          value !== null &&
          value !== '' &&
          !field.options.some((option) => option.value === String(value)) ? (
            <option value={String(value)}>{String(value)} (custom)</option>
          ) : null}
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : null}
      {field.kind === 'tags' ? (
        <TagsControl
          field={field}
          value={value}
          onChange={(next) => onChange(next)}
        />
      ) : null}
      {field.kind === 'checklist' ? (
        <ChecklistControl
          field={field}
          value={value}
          onChange={(next) => onChange(next)}
        />
      ) : null}
      {field.kind === 'items' ? (
        <ItemsControl
          field={field}
          value={value}
          onChange={(next) => onChange(next)}
        />
      ) : null}
      {field.hint ? <span className="wc-hint">{field.hint}</span> : null}
    </div>
  )
}

export function WidgetConfigPopover({
  widget,
  fields,
  scopeLabel,
  configPath,
  onClose,
  onSave
}: {
  widget: WidgetInstance
  fields: ConfigFieldSpec[]
  scopeLabel: string
  configPath: string
  onClose: () => void
  onSave: (options: Record<string, unknown>) => Promise<SaveResult>
}): ReactElement {
  const info = useInfo()
  const definition = WIDGETS[widget.type]
  const title = definition?.title ?? widget.type
  const [draft, setDraft] = useState<Record<string, unknown>>(() => ({
    ...structuredClone(definition?.defaults ?? {}),
    ...structuredClone(asRecord(widget.options))
  }))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      if (event.defaultPrevented) return
      event.preventDefault()
      if (!savingRef.current) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (savingRef.current) return
    const cleaned = sanitizeWidgetOptions(fields, draft)
    const parsed = definition?.schema.safeParse(cleaned)
    if (!parsed || !parsed.success) {
      const message = parsed
        ? parsed.error.issues
            .map((issue) => `${issue.path.join('.') || 'options'}: ${issue.message}`)
            .join(' / ')
        : 'Unknown widget type'
      setError(message)
      return
    }
    savingRef.current = true
    setSaving(true)
    setError('')
    try {
      const result = await onSave(cleaned)
      if (!result.ok) {
        setError(result.error || 'Cannot save widget options')
        return
      }
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Cannot save widget options')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const resetDefaults = (): void => {
    setDraft(structuredClone(definition?.defaults ?? {}))
    setError('')
  }

  return createPortal(
    <div
      className="wc-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !savingRef.current) onClose()
      }}
    >
      <div
        className="wc-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`Configure ${title}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="wc-head">
          <div className="wc-title-block">
            <div className="wc-kicker">WIDGET CONFIG</div>
            <div className="wc-title">
              {title}
              <span className="wc-type mono">{widget.id}</span>
            </div>
          </div>
          <button
            type="button"
            className="mini-button"
            onClick={onClose}
            disabled={saving}
          >
            CLOSE
          </button>
        </header>

        {definition?.description ? <p className="wc-desc">{definition.description}</p> : null}

        <form className="wc-form" noValidate onSubmit={(event) => void submit(event)}>
          <div className="wc-body">
            <div className="wc-grid">
              {fields.map((field) => (
                <ConfigFieldControl
                  key={field.key}
                  field={field}
                  value={draft[field.key]}
                  onChange={(value) => {
                    setDraft((current) => {
                      const next = { ...current }
                      if (value === undefined) delete next[field.key]
                      else next[field.key] = value
                      return next
                    })
                    setError('')
                  }}
                />
              ))}
            </div>
            {error ? (
              <div className="wc-error" role="alert">
                {error}
              </div>
            ) : null}
          </div>

          <footer className="wc-foot">
            <span className="wc-path mono" title={configPath}>
              SAVES TO {scopeLabel} / {shortPath(configPath, info.home)}
            </span>
            <div className="wc-actions">
              <button
                type="button"
                className="mini-button"
                onClick={resetDefaults}
                disabled={saving}
              >
                RESET DEFAULTS
              </button>
              <button
                type="button"
                className="mini-button"
                onClick={onClose}
                disabled={saving}
              >
                CANCEL
              </button>
              <button
                type="submit"
                className="mini-button is-primary"
                disabled={saving}
              >
                {saving ? 'SAVING' : 'SAVE'}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>,
    document.body
  )
}
