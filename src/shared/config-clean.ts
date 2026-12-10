function stripWidget(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const widget = { ...(value as Record<string, unknown>) }
  delete widget.issue
  return widget
}

function stripWorkspace(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const workspace = { ...(value as Record<string, unknown>) }
  if (Array.isArray(workspace.widgets)) workspace.widgets = workspace.widgets.map(stripWidget)
  return workspace
}

export function stripRuntimeConfig(input: unknown): unknown {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input
  const config = { ...(input as Record<string, unknown>) }
  if (Array.isArray(config.widgets)) config.widgets = config.widgets.map(stripWidget)
  if (Array.isArray(config.workspaces)) config.workspaces = config.workspaces.map(stripWorkspace)
  return config
}
