import { useEffect, type ReactElement } from 'react'
import type { Workspace } from '../../shared/types'
import { cx } from './ui'

export function WorkspaceSwitcher({
  workspaces,
  manual,
  active,
  onSelect,
  onClose,
  onManage
}: {
  workspaces: Workspace[]
  manual: string | null
  active: Workspace | null
  onSelect: (name: string | null) => void
  onClose: () => void
  onManage: () => void
}): ReactElement {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="overlay workspace-overlay" role="presentation" onClick={onClose}>
      <div
        className="workspace-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Switch workspace"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="workspace-head">
          <div>
            <div className="workspace-kicker">WORKSPACES</div>
            <div className="workspace-sub">
              A manual choice overrides the terminal directory match.
            </div>
          </div>
          <div className="workspace-head-actions">
            <button type="button" className="mini-button" onClick={onManage}>
              MANAGE
            </button>
            <button type="button" className="mini-button" onClick={onClose}>
              CLOSE
            </button>
          </div>
        </div>

        <div className="workspace-list">
          <button
            type="button"
            className={cx('workspace-option', manual === null && 'is-active')}
            onClick={() => onSelect(null)}
          >
            <span className="workspace-option-main">
              <span className="workspace-option-name">AUTO</span>
              <span className="workspace-option-label">
                {active ? `FOLLOWING ${active.label.toUpperCase()}` : 'BASE CONFIG'}
              </span>
            </span>
            <span className="workspace-option-meta">cwd</span>
          </button>

          {workspaces.map((workspace) => {
            const selected = manual === workspace.name
            const auto = manual === null && active?.name === workspace.name
            return (
              <button
                type="button"
                key={workspace.name}
                className={cx(
                  'workspace-option',
                  selected && 'is-active',
                  auto && 'is-auto'
                )}
                onClick={() => onSelect(workspace.name)}
              >
                <span className="workspace-option-main">
                  <span className="workspace-option-name">
                    {workspace.label.toUpperCase()}
                    {auto ? <span className="workspace-auto">AUTO</span> : null}
                  </span>
                  <span className="workspace-option-label">
                    {workspace.widgets
                      ? `${workspace.widgets.length} WIDGETS`
                      : 'BASE WIDGETS'}
                    {workspace.theme ? ` / ${workspace.theme.toUpperCase()}` : ''}
                  </span>
                  {workspace.match?.cwd.length ? (
                    <span className="workspace-option-match">
                      {workspace.match.cwd.join('  /  ')}
                    </span>
                  ) : (
                    <span className="workspace-option-match">MANUAL ONLY</span>
                  )}
                </span>
                <span className="workspace-option-meta">
                  {selected ? 'ACTIVE' : auto ? 'MATCH' : 'SET'}
                </span>
              </button>
            )
          })}
        </div>

        <div className="workspace-foot">
          <span>CMD+SHIFT+P</span>
          <span>
            {workspaces.length} WORKSPACE{workspaces.length === 1 ? '' : 'S'}
          </span>
        </div>
      </div>
    </div>
  )
}
