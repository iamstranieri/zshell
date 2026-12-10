import type { ReactElement } from 'react'
import type {
  EffectsSettings,
  LayoutSettings,
  Theme,
  WidgetInstance,
  Workspace
} from '../../../shared/types'
import { LinesArea, NumberInput, Select, SettingsField, TextInput, Toggle } from './controls'

function nextWorkspaceName(workspaces: Workspace[]): string {
  const names = new Set(workspaces.map((workspace) => workspace.name))
  let index = 1
  while (names.has(`workspace-${index}`)) index += 1
  return `workspace-${index}`
}

function WorkspaceCard({
  workspace,
  index,
  duplicate,
  themes,
  baseWidgets,
  baseLayout,
  baseEffects,
  onChange,
  onRemove,
  onEditWidgets
}: {
  workspace: Workspace
  index: number
  duplicate: boolean
  themes: Theme[]
  baseWidgets: WidgetInstance[]
  baseLayout: LayoutSettings
  baseEffects: EffectsSettings
  onChange: (workspace: Workspace) => void
  onRemove: () => void
  onEditWidgets: () => void
}): ReactElement {
  const patch = (value: Partial<Workspace>): void => onChange({ ...workspace, ...value })
  const layout = workspace.layout
  const effects = workspace.effects
  const custom = Array.isArray(workspace.widgets)

  return (
    <div className="settings-card">
      <div className="settings-card-head">
        <div className="settings-card-title">
          <span className="settings-type">{workspace.label || workspace.name}</span>
          <span className={duplicate ? 'settings-error' : 'settings-note'}>
            {duplicate ? 'DUPLICATE NAME' : workspace.name}
          </span>
        </div>
        <button type="button" className="mini-button" onClick={onRemove}>
          DELETE
        </button>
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
          <Select
            value={workspace.theme ?? ''}
            onChange={(value) => patch({ theme: value || undefined })}
          >
            <option value="">INHERIT BASE</option>
            {themes.map((theme) => (
              <option value={theme.name} key={theme.name}>
                {theme.label}
              </option>
            ))}
            {workspace.theme && themes.every((theme) => theme.name !== workspace.theme) ? (
              <option value={workspace.theme}>
                {workspace.theme.toUpperCase()} (MISSING)
              </option>
            ) : null}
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
          {custom ? `CUSTOM / ${workspace.widgets?.length ?? 0} WIDGETS` : 'INHERIT BASE WIDGETS'}
        </span>
        <span className="settings-spacer" />
        {custom ? (
          <>
            <button type="button" className="mini-button" onClick={onEditWidgets}>
              EDIT WIDGETS
            </button>
            <button
              type="button"
              className="mini-button"
              onClick={() => {
                if (window.confirm(`Reset "${workspace.label}" to the base widgets?`)) {
                  patch({ widgets: undefined })
                }
              }}
            >
              INHERIT
            </button>
          </>
        ) : (
          <button
            type="button"
            className="mini-button"
            onClick={() => {
              if (baseWidgets.length === 0) return
              patch({ widgets: structuredClone(baseWidgets) })
            }}
            disabled={baseWidgets.length === 0}
          >
            CUSTOMIZE
          </button>
        )}
      </div>

      <div className="settings-card-row">
        <span className="settings-label">LAYOUT</span>
        <span className="settings-hint">
          {layout
            ? `${layout.columns}x${layout.rows} / GAP ${layout.gap} / PAD ${layout.padding}`
            : `INHERIT ${baseLayout.columns}x${baseLayout.rows}`}
        </span>
        <span className="settings-spacer" />
        {layout ? (
          <button type="button" className="mini-button" onClick={() => patch({ layout: undefined })}>
            INHERIT
          </button>
        ) : (
          <button
            type="button"
            className="mini-button"
            onClick={() => patch({ layout: structuredClone(baseLayout) })}
          >
            OVERRIDE
          </button>
        )}
      </div>
      {layout ? (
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
      ) : null}

      <div className="settings-card-row">
        <span className="settings-label">EFFECTS</span>
        <span className="settings-hint">
          {effects
            ? `GLOW ${effects.glow ?? baseEffects.glow} / SCANLINES ${String(effects.scanlines ?? baseEffects.scanlines).toUpperCase()} / BOOT ${String(effects.boot ?? baseEffects.boot).toUpperCase()}`
            : 'INHERIT BASE EFFECTS'}
        </span>
        <span className="settings-spacer" />
        {effects ? (
          <button type="button" className="mini-button" onClick={() => patch({ effects: undefined })}>
            INHERIT
          </button>
        ) : (
          <button
            type="button"
            className="mini-button"
            onClick={() => patch({ effects: structuredClone(baseEffects) })}
          >
            OVERRIDE
          </button>
        )}
      </div>
      {effects ? (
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
      ) : null}

      <div className="settings-hint">
        Workspace index {index + 1}. Custom widgets need a terminal widget. Base widgets:{' '}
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
  revision,
  onChange,
  onEditWidgets,
  onDeleted
}: {
  workspaces: Workspace[]
  themes: Theme[]
  baseWidgets: WidgetInstance[]
  baseLayout: LayoutSettings
  baseEffects: EffectsSettings
  revision: number
  onChange: (workspaces: Workspace[]) => void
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

  const add = (): void => {
    const name = nextWorkspaceName(workspaces)
    const number = name.replace('workspace-', '')
    onChange([
      ...workspaces,
      {
        name,
        label: `Workspace ${number}`
      }
    ])
  }

  return (
    <div className="settings-section">
      <div className="settings-add">
        <button type="button" className="mini-button" onClick={add}>
          ADD WORKSPACE
        </button>
        <span className="settings-note">
          {workspaces.length} WORKSPACE{workspaces.length === 1 ? '' : 'S'}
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
            onChange={(next) => update(index, next)}
            onRemove={() => remove(index)}
            onEditWidgets={() => onEditWidgets(index)}
          />
        ))}
        {workspaces.length === 0 ? (
          <div className="settings-empty">
            NO WORKSPACES. ADD ONE, OR USE THE WORKSPACE SWITCHER WITH MANUAL CONFIGS.
          </div>
        ) : null}
      </div>
    </div>
  )
}
