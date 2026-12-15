import { useEffect, useState, type ReactElement } from 'react'
import type { WidgetInstance } from '../../../shared/types'
import { WIDGETS, WIDGET_LIST } from '../../../shared/widget-defs'
import {
  COL_ALIGNMENTS,
  COL_ALIGN_LABELS,
  GRID_COLUMNS,
  GRID_ROWS,
  MACRO_COLUMNS,
  ROW_ALIGNMENTS,
  ROW_ALIGN_LABELS,
  addStandardWidget,
  alignedRect,
  autoPlaceStandardWidget,
  canAddWidget,
  findPlacementForPreset,
  matchAlignment,
  matchSizePreset,
  placementOptions,
  rectCollides,
  sizePresetsFor,
  type AlignCol,
  type AlignRow,
  type WidgetSizePreset
} from '../../../shared/widget-layout'
import { Select, SettingsField, TextInput } from './controls'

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
  widgets,
  index,
  onChange,
  onRemove,
  onAutoPlace,
  placeIssue,
  onError
}: {
  widget: WidgetInstance
  widgets: WidgetInstance[]
  index: number
  onChange: (widget: WidgetInstance) => void
  onRemove: () => void
  onAutoPlace: () => void
  placeIssue: string
  onError: (index: number, message: string | null) => void
}): ReactElement {
  const definition = WIDGETS[widget.type]
  const [optionsText, setOptionsText] = useState(() =>
    JSON.stringify(widget.options ?? {}, null, 2)
  )
  const [error, setError] = useState('')

  const presets = sizePresetsFor(widget.type)
  const currentPreset = matchSizePreset(widget.type, widget.grid)
  const alignment = currentPreset
    ? matchAlignment(currentPreset, widget.grid)
    : { col: null, row: null }
  const currentOptions = currentPreset
    ? placementOptions(currentPreset, widgets, index)
    : null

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

  const changeSize = (value: string): void => {
    if (value === 'custom') return
    const preset = presets.find((entry) => entry.id === value)
    if (!preset) return
    const placement = findPlacementForPreset(preset, widgets, index, {
      col: alignment.col,
      row: alignment.row
    })
    if (!placement) return
    onChange({ ...widget, grid: placement.grid })
  }

  const changeColumn = (value: string): void => {
    if (!currentPreset || value === 'custom') return
    const col = value as AlignCol
    const rows: AlignRow[] = [
      ...(alignment.row ? [alignment.row] : []),
      ...ROW_ALIGNMENTS.filter((entry) => entry !== alignment.row)
    ]
    for (const row of rows) {
      const grid = alignedRect(currentPreset, col, row)
      if (grid && !rectCollides(grid, widgets, index)) {
        onChange({ ...widget, grid })
        return
      }
    }
  }

  const changeRow = (value: string): void => {
    if (!currentPreset || value === 'custom') return
    const row = value as AlignRow
    const cols: AlignCol[] = [
      ...(alignment.col ? [alignment.col] : []),
      ...COL_ALIGNMENTS.filter((entry) => entry !== alignment.col)
    ]
    for (const col of cols) {
      const grid = alignedRect(currentPreset, col, row)
      if (grid && !rectCollides(grid, widgets, index)) {
        onChange({ ...widget, grid })
        return
      }
    }
  }

  const sizeAvailable = (preset: WidgetSizePreset): boolean =>
    preset.id === currentPreset?.id ||
    placementOptions(preset, widgets, index).any

  const colValue = alignment.col ?? 'custom'
  const rowValue = alignment.row ?? 'custom'

  let summary = ''
  if (!currentPreset) {
    summary = `Custom size from the config (${widget.grid.w}/${GRID_COLUMNS} units wide, ${widget.grid.h} of ${GRID_ROWS} rows). Choose a size below to snap it to the 4-column grid.`
  } else if (!alignment.col || !alignment.row) {
    const colText = alignment.col ? COL_ALIGN_LABELS[alignment.col] : 'custom column'
    const rowText = alignment.row ? ROW_ALIGN_LABELS[alignment.row] : 'custom row'
    summary = `${currentPreset.label} size, ${colText}, ${rowText}. Choose a column or row to snap it to the standard grid.`
  } else {
    summary = `${currentPreset.label} size: ${COL_ALIGN_LABELS[alignment.col]}, ${ROW_ALIGN_LABELS[alignment.row]} (${currentPreset.w} of ${MACRO_COLUMNS} columns, ${currentPreset.h} of ${GRID_ROWS} rows).`
  }

  return (
    <div className="settings-card" data-widget-card={widget.id}>
      <div className="settings-card-head">
        <div className="settings-card-title">
          <span className="settings-widget-name">{definition?.title ?? widget.type}</span>
          <span className="settings-note mono">{widget.type}</span>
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

      <div className="settings-grid settings-grid-three">
        <SettingsField label="SIZE">
          <Select value={currentPreset?.id ?? 'custom'} onChange={changeSize}>
            {!currentPreset ? (
              <option value="custom" disabled>
                Custom (current)
              </option>
            ) : null}
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id} disabled={!sizeAvailable(preset)}>
                {preset.label}
              </option>
            ))}
          </Select>
        </SettingsField>
        <SettingsField label="COLUMN">
          <Select value={colValue} onChange={changeColumn}>
            {!alignment.col ? (
              <option value="custom" disabled>
                Custom
              </option>
            ) : null}
            {COL_ALIGNMENTS.map((col) => (
              <option
                key={col}
                value={col}
                disabled={
                  !currentPreset ||
                  (col !== alignment.col && !currentOptions?.col[col])
                }
              >
                {COL_ALIGN_LABELS[col]}
              </option>
            ))}
          </Select>
        </SettingsField>
        <SettingsField label="ROW">
          <Select value={rowValue} onChange={changeRow}>
            {!alignment.row ? (
              <option value="custom" disabled>
                Custom
              </option>
            ) : null}
            {ROW_ALIGNMENTS.map((row) => (
              <option
                key={row}
                value={row}
                disabled={
                  !currentPreset ||
                  (row !== alignment.row && !currentOptions?.row[row])
                }
              >
                {ROW_ALIGN_LABELS[row]}
              </option>
            ))}
          </Select>
        </SettingsField>
      </div>

      <div className="settings-card-row">
        <span className="settings-hint" aria-live="polite">
          {placeIssue ? placeIssue : summary}
        </span>
        <span className="settings-spacer" />
        <button
          type="button"
          className="mini-button"
          title="Move to the first free standard position"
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
  revision,
  onChange,
  onValidityChange
}: {
  widgets: WidgetInstance[]
  revision: number
  onChange: (widgets: WidgetInstance[]) => void
  onValidityChange: (valid: boolean) => void
}): ReactElement {
  const [query, setQuery] = useState('')
  const [errors, setErrors] = useState<Record<number, string>>({})
  const [placeIssues, setPlaceIssues] = useState<Record<string, string>>({})
  const [addIssue, setAddIssue] = useState('')

  useEffect(() => {
    onValidityChange(Object.keys(errors).length === 0)
  }, [errors, onValidityChange])

  const setOptionsError = (index: number, message: string | null): void => {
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
    const result = autoPlaceStandardWidget(widgets, index)
    if (result.issue) {
      const widget = widgets[index]
      setPlaceIssues(widget ? { [widget.id]: result.issue } : {})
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

  const add = (type: string): void => {
    const result = addStandardWidget(widgets, type)
    if (result.issue) {
      setAddIssue(result.issue)
      return
    }
    setAddIssue('')
    setPlaceIssues({})
    onChange(result.widgets)
    window.requestAnimationFrame(() => {
      const cards = document.querySelectorAll('[data-widget-card]')
      const last = cards[cards.length - 1]
      if (last instanceof HTMLElement) last.scrollIntoView({ block: 'nearest' })
    })
  }

  const availability = new Map<string, boolean>()
  for (const entry of WIDGET_LIST) {
    availability.set(entry.type, canAddWidget(widgets, entry.type))
  }
  const needle = query.trim().toLowerCase()
  const filtered = WIDGET_LIST.filter((entry) => {
    if (!needle) return true
    return `${entry.title} ${entry.type} ${entry.description}`.toLowerCase().includes(needle)
  })

  return (
    <div className="settings-widgets-layout">
      <aside className="settings-widget-palette" aria-label="Widget library">
        <div className="settings-palette-head">
          <span className="settings-label">ADD WIDGET</span>
          <span className="settings-note">{WIDGET_LIST.length} TYPES</span>
        </div>
        <p className="settings-hint">
          Click a widget to place it on the standard 4-column dashboard grid.
        </p>
        <input
          className="settings-input settings-palette-filter"
          value={query}
          placeholder="Filter widgets"
          aria-label="Filter widgets"
          spellCheck={false}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="settings-palette-list">
          {filtered.map((entry) => {
            const available = availability.get(entry.type) !== false
            return (
              <button
                key={entry.type}
                type="button"
                className="settings-palette-item"
                disabled={!available}
                title={
                  available
                    ? `Add ${entry.title}`
                    : `No free standard position for ${entry.title}`
                }
                onClick={() => add(entry.type)}
              >
                <span className="settings-palette-title">{entry.title}</span>
                <span className="settings-palette-desc">{entry.description}</span>
              </button>
            )
          })}
          {filtered.length === 0 ? (
            <div className="settings-empty">NO WIDGETS MATCH THIS FILTER.</div>
          ) : null}
        </div>
      </aside>

      <div className="settings-widgets-main">
        <div className="settings-card-row">
          <span className="settings-label">DASHBOARD</span>
          <span className="settings-hint">
            {widgets.length} WIDGET{widgets.length === 1 ? '' : 'S'} on the fixed{' '}
            {MACRO_COLUMNS}-column grid. Disabled choices overlap another widget or do not fit.
          </span>
        </div>
        {addIssue ? (
          <div className="settings-error" role="alert">
            {addIssue}
          </div>
        ) : null}
        <div className="settings-list">
          {widgets.map((widget, index) => (
            <WidgetCard
              key={`${index}-${revision}`}
              widget={widget}
              widgets={widgets}
              index={index}
              onChange={(next) => update(index, next)}
              onRemove={() => remove(index)}
              placeIssue={placeIssues[widget.id] ?? ''}
              onAutoPlace={() => autoPlace(index)}
              onError={setOptionsError}
            />
          ))}
          {widgets.length === 0 ? (
            <div className="settings-empty">
              NO WIDGETS. ADD ONE FROM THE LIST ON THE LEFT.
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
