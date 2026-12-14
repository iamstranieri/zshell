import type { AppConfig, Workspace } from './types'

function normalizePath(value: string, home: string): string {
  let path = value.trim()
  if (!path) return ''
  if (path === '~') path = home
  else if (path.startsWith('~/')) path = `${home}/${path.slice(2)}`
  path = path.replace(/\/+$/, '')
  return path || '/'
}

function matchesCwd(workspace: Workspace, cwd: string, home: string): number {
  if (!workspace.match || workspace.match.cwd.length === 0) return -1
  let best = -1
  for (const candidate of workspace.match.cwd) {
    const prefix = normalizePath(candidate, home)
    if (!prefix) continue
    if (cwd !== prefix && !cwd.startsWith(`${prefix}/`)) continue
    best = Math.max(best, prefix.length)
  }
  return best
}

export function matchWorkspace(
  workspaces: Workspace[],
  cwd: string,
  home: string
): Workspace | null {
  if (!cwd) return null
  const normalizedCwd = normalizePath(cwd, home)
  let winner: Workspace | null = null
  let winnerLength = -1

  for (const workspace of workspaces) {
    const length = matchesCwd(workspace, normalizedCwd, home)
    if (length > winnerLength) {
      winner = workspace
      winnerLength = length
    }
  }

  return winner
}

export function pickWorkspace(
  workspaces: Workspace[],
  cwd: string,
  home: string,
  manual: string | null
): Workspace | null {
  if (manual) {
    const selected = workspaces.find((workspace) => workspace.name === manual)
    if (selected) return selected
  }
  return matchWorkspace(workspaces, cwd, home)
}

export function applyWorkspace(base: AppConfig, workspace: Workspace | null): AppConfig {
  if (!workspace) return base

  return {
    ...base,
    app: {
      ...base.app,
      theme: workspace.theme ?? base.app.theme,
      effects: { ...base.app.effects, ...workspace.effects }
    },
    layout: workspace.layout ?? base.layout,
    widgets: workspace.widgets ?? base.widgets
  }
}

export function nextWorkspaceName(workspaces: Workspace[]): string {
  const names = new Set(workspaces.map((workspace) => workspace.name))
  let index = 1
  while (names.has(`workspace-${index}`)) index += 1
  return `workspace-${index}`
}

export function snapshotWorkspaceConfig(
  base: AppConfig
): Pick<Workspace, 'theme' | 'effects' | 'layout' | 'widgets'> {
  return {
    theme: base.app.theme,
    effects: structuredClone(base.app.effects),
    layout: structuredClone(base.layout),
    widgets: structuredClone(base.widgets)
  }
}

export function createWorkspace(base: AppConfig, workspaces: Workspace[]): Workspace {
  const name = nextWorkspaceName(workspaces)
  const number = name.replace(/^workspace-/, '')
  return {
    name,
    label: `Workspace ${number}`,
    ...snapshotWorkspaceConfig(base)
  }
}

export function duplicateWorkspace(
  source: Workspace,
  workspaces: Workspace[]
): Workspace {
  const copy = structuredClone(source)
  copy.name = nextWorkspaceName(workspaces)
  copy.label = `${source.label} copy`.slice(0, 40)
  delete copy.match
  return copy
}
