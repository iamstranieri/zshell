import type { ReactElement } from 'react'
import type {
  EffectsSettings,
  LayoutSettings,
  Theme,
  WidgetInstance,
  Workspace
} from '../../../shared/types'
import { LinesArea, NumberInput, Select, SettingsField, TextInput, Toggle } from './controls'

function widgetSummary(widgets: WidgetInstance[]): string {
  const counts = new Map<string, number>()
  for (const widget of widgets) {
    counts.set(widget.type, (counts.get(widget.type) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([type, count]) => (count > 1 ? `${type} x${count}` : type))
    .join(', ')
}

function WorkspaceCard({
  workspace,
  index,
  duplicate,
  themes,
  baseWidgets,
  baseLayout,
  baseEffects,
  baseTheme,
  onChange,
  onRemove,
  onDuplicate,
  onEditWidgets
}: {
  workspace: Workspace
  index: number
  duplicate: boolean
  themes: Theme[]
  baseWidgets: WidgetInstance[]
  baseLayout: LayoutSettings
  baseEffects: EffectsSettings
  baseTheme: string
  onChange: (workspace: Workspace) => void
  onRemove: () => void
  onDuplicate: () => void
  onEditWidgets: () => void
}): ReactElement {
  const patch = (value: Partial<Workspace>): void => onChange({ ...workspace, ...value })
  const layout = workspace.layout ?? baseLayout
  const effects = workspace.effects ?? baseEffects
  const theme = workspace.theme ?? baseTheme
  const custom = Array.isArray(workspace.widgets)
  const widgets = workspace.widgets ?? []

  const copyBase = (): void => {
    if (
      !window.confirm(
        `Replace the widgets and layout of "${workspace.label}" with a copy of the base config?`
      )
    ) {
      return
    }
    patch({
      widgets: structuredClone(baseWidgets),
      layout: structuredClone(baseLayout)
    })
  }

  return (
    <div className="settings-card">
      <div className="settings-card-head">
        <div className="settings-card-title">
          <span className="settings-type">{workspace.label || workspace.name}</span>
          <span className={duplicate ? 'settings-error' : 'settings-note'}>
            {duplicate ? 'DUPLICATE NAME' : workspace.name}
          </span>
        </div>
        <div className="workspace-head-actions">
          <button type="button" className="mini-button" onClick={onDuplicate}>
            DUPLICATE
          </button>
          <button type="button" className="mini-button" onClick={onRemove}>
            DELETE
          </button>
        </div>
      </div>

      <div className="settings-grid">
        <SettingsField label="NAME" hint="Stable identifier, no spaces.">
          <TextInput
            value={workspace.name}
            mono
            maxLength={40}
            onChange={(value) => patch({ name: value })}
          />
        </SettingsField>
        <SettingsField label="LABEL">
          <TextInput
            value={workspace.label}
            maxLength={40}
            onChange={(value) => patch({ label: value })}
          />
        </SettingsField>
        <SettingsField label="THEME">
          <Select value={theme} onChange={(value) => patch({ theme: value })}>
            {themes.every((entry) => entry.name !== theme) ? (
              <option value={theme}>{theme.toUpperCase()} (MISSING)</option>
            ) : null}
            {themes.map((entry) => (
              <option value={entry.name} key={entry.name}>
                {entry.label}
              </option>
            ))}
          </Select>
        </SettingsField>
        <SettingsField label="MATCH CWD" hint="One path prefix per line. Longest match wins.">
          <LinesArea
            value={workspace.match?.cwd ?? []}
            rows={3}
            placeholder="~/Sites/infra"
            onChange={(cwd) => patch({ match: cwd.length > 0 ? { cwd } : undefined })}
          />
        </SettingsField>
      </div>

      <div className="settings-card-row">
        <span className="settings-label">WIDGETS</span>
        <span className={custom ? 'settings-note' : 'settings-hint'}>
          {custom ? `${widgets.length} WIDGET${widgets.length === 1 ? '' : 'S'}` : 'INHERITS BASE WIDGETS'}
        </span>
        <span className="settings-spacer" />
        {custom ? (
          <>
            <button type="button" className="mini-button" onClick={onEditWidgets}>
              EDIT WIDGETS
            </button>
            <button type="button" className="mini-button" onClick={copyBase}>
              COPY BASE WIDGETS
            </button>
          </>
        ) : (
          <button type="button" className="mini-button" onClick={copyBase} disabled={baseWidgets.length === 0}>
            COPY BASE WIDGETS
          </button>
        )}
      </div>
      <div className="settings-hint">
        {custom && widgets.length > 0
          ? `${widgetSummary(widgets)}. Grid positions and widget options belong to this workspace.`
          : 'Copy the base widgets to give this workspace its own widgets, positions and options.'}
      </div>

      <div className="settings-card-row">
        <span className="settings-label">LAYOUT</span>
        <span className="settings-hint">
          {layout.columns}x{layout.rows} / GAP {layout.gap} / PAD {layout.padding}
        </span>
        <span className="settings-spacer" />
        <button
          type="button"
          className="mini-button"
          onClick={() => patch({ layout: structuredClone(baseLayout) })}
        >
          COPY BASE LAYOUT
        </button>
      </div>
      <div className="settings-grid settings-grid-4">
        <SettingsField label="COLUMNS">
          <NumberInput
            value={layout.columns}
            min={1}
            max={48}
            onChange={(value) => patch({ layout: { ...layout, columns: value } })}
          />
        </SettingsField>
        <SettingsField label="ROWS">
          <NumberInput
            value={layout.rows}
            min={1}
            max={48}
            onChange={(value) => patch({ layout: { ...layout, rows: value } })}
          />
        </SettingsField>
        <SettingsField label="GAP">
          <NumberInput
            value={layout.gap}
            min={0}
            max={48}
            onChange={(value) => patch({ layout: { ...layout, gap: value } })}
          />
        </SettingsField>
        <SettingsField label="PADDING">
          <NumberInput
            value={layout.padding}
            min={0}
            max={48}
            onChange={(value) => patch({ layout: { ...layout, padding: value } })}
          />
        </SettingsField>
      </div>

      <div className="settings-card-row">
        <span className="settings-label">EFFECTS</span>
        <span className="settings-hint">
          GLOW {effects.glow ?? baseEffects.glow} / SCANLINES{' '}
          {String(effects.scanlines ?? baseEffects.scanlines).toUpperCase()} / BOOT{' '}
          {String(effects.boot ?? baseEffects.boot).toUpperCase()}
        </span>
        <span className="settings-spacer" />
      </div>
      <div className="settings-grid">
        <SettingsField label="GLOW">
          <NumberInput
            value={effects.glow ?? baseEffects.glow}
            min={0}
            max={1}
            step={0.05}
            onChange={(value) => patch({ effects: { ...effects, glow: value } })}
          />
        </SettingsField>
        <div className="settings-checks">
          <Toggle
            label="SCANLINES"
            checked={effects.scanlines ?? baseEffects.scanlines}
            onChange={(value) => patch({ effects: { ...effects, scanlines: value } })}
          />
          <Toggle
            label="BOOT"
            checked={effects.boot ?? baseEffects.boot}
            onChange={(value) => patch({ effects: { ...effects, boot: value } })}
          />
        </div>
      </div>

      <div className="settings-hint">
        Workspace index {index + 1}. A workspace keeps its own theme, effects, layout,
        widgets and widget options. Custom widgets need a terminal. Base widgets:{' '}
        {baseWidgets.length}.
      </div>
    </div>
  )
}

export function WorkspacesSection({
  workspaces,
  themes,
  baseWidgets,
  baseLayout,
  baseEffects,
  baseTheme,
  revision,
  onChange,
  onAdd,
  onDuplicate,
  onEditWidgets,
  onDeleted
}: {
  workspaces: Workspace[]
  themes: Theme[]
  baseWidgets: WidgetInstance[]
  baseLayout: LayoutSettings
  baseEffects: EffectsSettings
  baseTheme: string
  revision: number
  onChange: (workspaces: Workspace[]) => void
  onAdd: () => void
  onDuplicate: (index: number) => void
  onEditWidgets: (index: number) => void
  onDeleted: (index: number) => void
}): ReactElement {
  const update = (index: number, workspace: Workspace): void => {
    onChange(workspaces.map((entry, current) => (current === index ? workspace : entry)))
  }

  const remove = (index: number): void => {
    const workspace = workspaces[index]
    if (!window.confirm(`Delete workspace "${workspace.label}"?`)) return
    onChange(workspaces.filter((_entry, current) => current !== index))
    onDeleted(index)
  }

  return (
    <div className="settings-section">
      <div className="settings-add">
        <button type="button" className="mini-button" onClick={onAdd}>
          ADD WORKSPACE
        </button>
        <span className="settings-note">
          {workspaces.length} WORKSPACE{workspaces.length === 1 ? '' : 'S'} / NEW WORKSPACES START
          AS A FULL COPY OF THE BASE CONFIG
        </span>
      </div>

      <div className="settings-list">
        {workspaces.map((workspace, index) => (
          <WorkspaceCard
            key={`${index}-${revision}`}
            workspace={workspace}
            index={index}
            duplicate={workspaces.some(
              (entry, current) => current !== index && entry.name === workspace.name
            )}
            themes={themes}
            baseWidgets={baseWidgets}
            baseLayout={baseLayout}
            baseEffects={baseEffects}
            baseTheme={baseTheme}
            onChange={(next) => update(index, next)}
            onRemove={() => remove(index)}
            onDuplicate={() => onDuplicate(index)}
            onEditWidgets={() => onEditWidgets(index)}
          />
        ))}
        {workspaces.length === 0 ? (
          <div className="settings-empty">
            NO WORKSPACES. ADD ONE TO SAVE ITS OWN THEME, EFFECTS, LAYOUT, WIDGETS AND WIDGET
            OPTIONS.
          </div>
        ) : null}
      </div>
    </div>
  )
}
