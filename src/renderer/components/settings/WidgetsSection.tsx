import { useEffect, useState, type ReactElement } from 'react'
import type { LayoutSettings, WidgetInstance } from '../../../shared/types'
import { WIDGETS, WIDGET_LIST } from '../../../shared/widget-defs'
import { autoPlaceWidget, placeWidget } from '../../../shared/grid'
import { NumberInput, Select, SettingsField, TextInput } from './controls'

function optionsError(type: string, parsed: unknown): string | null {
  const definition = WIDGETS[type]
  if (!definition) return `UNKNOWN WIDGET TYPE ${type}`
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return 'OPTIONS MUST BE A JSON OBJECT'
  }
  const result = definition.schema.safeParse(parsed)
  if (result.success) return null
  return result.error.issues
    .map((issue) => `${issue.path.join('.') || 'options'}: ${issue.message}`)
    .join(' / ')
}

function WidgetCard({
  widget,
  index,
  onChange,
  onRemove,
  placeIssue,
  onAutoPlace,
  onError
}: {
  widget: WidgetInstance
  index: number
  onChange: (widget: WidgetInstance) => void
  onRemove: () => void
  placeIssue: string
  onAutoPlace: () => void
  onError: (index: number, message: string | null) => void
}): ReactElement {
  const definition = WIDGETS[widget.type]
  const [optionsText, setOptionsText] = useState(() =>
    JSON.stringify(widget.options ?? {}, null, 2)
  )
  const [error, setError] = useState('')

  const changeOptions = (text: string): void => {
    setOptionsText(text)
    try {
      const parsed = JSON.parse(text)
      const issue = optionsError(widget.type, parsed)
      setError(issue ?? '')
      onError(index, issue)
      if (!issue) onChange({ ...widget, options: parsed as Record<string, unknown> })
    } catch {
      setError('INVALID JSON')
      onError(index, 'INVALID JSON')
    }
  }

  const patchGrid = (key: 'col' | 'row' | 'w' | 'h', value: number): void => {
    onChange({ ...widget, grid: { ...widget.grid, [key]: value } })
  }

  return (
    <div className="settings-card">
      <div className="settings-card-head">
        <div className="settings-card-title">
          <span className="settings-type">{widget.type.toUpperCase()}</span>
          <span className="settings-note">{definition?.title ?? widget.type}</span>
        </div>
        <button type="button" className="mini-button" onClick={onRemove}>
          REMOVE
        </button>
      </div>

      <div className="settings-grid">
        <SettingsField label="ID">
          <TextInput
            value={widget.id}
            mono
            onChange={(value) => onChange({ ...widget, id: value })}
          />
        </SettingsField>
        <SettingsField label="TYPE">
          <span className="settings-static mono">{widget.type}</span>
        </SettingsField>
      </div>

      <div className="settings-grid settings-grid-4">
        <SettingsField label="COL">
          <NumberInput value={widget.grid.col} min={1} onChange={(value) => patchGrid('col', value)} />
        </SettingsField>
        <SettingsField label="ROW">
          <NumberInput value={widget.grid.row} min={1} onChange={(value) => patchGrid('row', value)} />
        </SettingsField>
        <SettingsField label="W">
          <NumberInput value={widget.grid.w} min={1} onChange={(value) => patchGrid('w', value)} />
        </SettingsField>
        <SettingsField label="H">
          <NumberInput value={widget.grid.h} min={1} onChange={(value) => patchGrid('h', value)} />
        </SettingsField>
      </div>
      <div className="settings-card-row">
        <span className="settings-hint" aria-live="polite">
          {placeIssue
            ? placeIssue
            : `Placed at ${widget.grid.col},${widget.grid.row} at ${widget.grid.w}x${widget.grid.h}.`}
        </span>
        <span className="settings-spacer" />
        <button
          type="button"
          className="mini-button"
          title="Find the first free space and a fitting size for this widget"
          onClick={onAutoPlace}
        >
          AUTOPLACE
        </button>
      </div>

      <SettingsField label="OPTIONS" hint={definition?.description} wide>
        <textarea
          className={
            error
              ? 'settings-input settings-textarea mono is-error'
              : 'settings-input settings-textarea mono'
          }
          value={optionsText}
          rows={Math.min(14, Math.max(5, optionsText.split('\n').length))}
          spellCheck={false}
          onChange={(event) => changeOptions(event.target.value)}
        />
        <span className={error ? 'settings-error' : 'settings-hint'}>
          {error || 'Validated against the widget schema.'}
        </span>
      </SettingsField>
    </div>
  )
}

export function WidgetsSection({
  widgets,
  layout,
  revision,
  onChange,
  onValidityChange
}: {
  widgets: WidgetInstance[]
  layout: LayoutSettings
  revision: number
  onChange: (widgets: WidgetInstance[]) => void
  onValidityChange: (valid: boolean) => void
}): ReactElement {
  const [type, setType] = useState('clock')
  const [errors, setErrors] = useState<Record<number, string>>({})
  const [placeIssues, setPlaceIssues] = useState<Record<string, string>>({})
  const [addIssue, setAddIssue] = useState('')

  useEffect(() => {
    onValidityChange(Object.keys(errors).length === 0)
  }, [errors, onValidityChange])

  const setError = (index: number, message: string | null): void => {
    setErrors((previous) => {
      const next = { ...previous }
      if (message) next[index] = message
      else delete next[index]
      return next
    })
  }

  const update = (index: number, widget: WidgetInstance): void => {
    setPlaceIssues({})
    onChange(widgets.map((entry, current) => (current === index ? widget : entry)))
  }

  const autoPlace = (index: number): void => {
    const widget = widgets[index]
    if (!widget) return
    const result = autoPlaceWidget(widgets, index, layout.columns, layout.rows)
    if (result.issue) {
      setPlaceIssues({ [widget.id]: result.issue })
      return
    }
    setPlaceIssues({})
    onChange(result.widgets)
  }

  const remove = (index: number): void => {
    const widget = widgets[index]
    if (!window.confirm(`Remove widget "${widget.id}"?`)) return
    setPlaceIssues({})
    setErrors((previous) => {
      const next: Record<number, string> = {}
      for (const [key, value] of Object.entries(previous)) {
        const current = Number(key)
        if (current === index) continue
        next[current > index ? current - 1 : current] = value
      }
      return next
    })
    onChange(widgets.filter((_entry, current) => current !== index))
  }

  const add = (): void => {
    const result = placeWidget(widgets, type, layout.columns, layout.rows)
    if (result.issue) {
      setAddIssue(result.issue)
      return
    }
    setAddIssue('')
    setPlaceIssues({})
    onChange(result.widgets)
  }

  return (
    <div className="settings-section">
      <div className="settings-add">
        <Select value={type} onChange={setType}>
          {WIDGET_LIST.map((entry) => (
            <option value={entry.type} key={entry.type}>
              {entry.title}
            </option>
          ))}
        </Select>
        <button type="button" className="mini-button" onClick={add}>
          ADD WIDGET
        </button>
        <span className="settings-note">
          {widgets.length} WIDGET{widgets.length === 1 ? '' : 'S'} / {layout.columns}x{layout.rows}
        </span>
      </div>
      {addIssue ? <div className="settings-error">{addIssue}</div> : null}

      <div className="settings-list">
        {widgets.map((widget, index) => (
          <WidgetCard
            key={`${index}-${revision}`}
            widget={widget}
            index={index}
            onChange={(next) => update(index, next)}
            onRemove={() => remove(index)}
            placeIssue={placeIssues[widget.id] ?? ''}
            onAutoPlace={() => autoPlace(index)}
            onError={setError}
          />
        ))}
        {widgets.length === 0 ? (
          <div className="settings-empty">NO WIDGETS. ADD ONE ABOVE.</div>
        ) : null}
      </div>
    </div>
  )
}
