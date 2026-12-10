import { describe, expect, it } from 'vitest'
import type { AppConfig, Workspace } from './types'
import { applyWorkspace, matchWorkspace, pickWorkspace } from './workspaces'
import { parseConfig } from './schema'

function config(): AppConfig {
  const parsed = parseConfig({
    widgets: [
      { id: 'term', type: 'terminal', grid: { col: 4, row: 1, w: 6, h: 6 } },
      { id: 'clock', type: 'clock', grid: { col: 1, row: 1, w: 3, h: 1 } }
    ]
  })
  return parsed.config as AppConfig
}

function workspace(name: string, cwd: string[]): Workspace {
  return { name, label: name, match: { cwd } }
}

describe('workspace matching', () => {
  it('matches the longest cwd prefix', () => {
    const list = [
      workspace('sites', ['~/Sites']),
      workspace('client', ['~/Sites/client']),
      workspace('ops', ['/srv/ops'])
    ]

    expect(matchWorkspace(list, '/Users/marco/Sites/client/app', '/Users/marco')?.name).toBe(
      'client'
    )
    expect(matchWorkspace(list, '/Users/marco/Sites/other', '/Users/marco')?.name).toBe(
      'sites'
    )
    expect(matchWorkspace(list, '/srv/ops/app', '/Users/marco')?.name).toBe('ops')
    expect(matchWorkspace(list, '/tmp', '/Users/marco')).toBeNull()
  })

  it('lets a manual workspace win over the cwd match', () => {
    const list = [workspace('sites', ['~/Sites']), workspace('ops', [])]
    expect(pickWorkspace(list, '/Users/marco/Sites/app', '/Users/marco', 'ops')?.name).toBe(
      'ops'
    )
    expect(pickWorkspace(list, '/Users/marco/Sites/app', '/Users/marco', null)?.name).toBe(
      'sites'
    )
  })
})

describe('workspace overrides', () => {
  it('swaps theme, layout and widgets without touching the terminal settings', () => {
    const base = config()
    const parsed = parseConfig({
      workspaces: [
        {
          name: 'focus',
          theme: 'ghost',
          layout: { columns: 1, rows: 1, gap: 0, padding: 0 },
          widgets: [
            { id: 'term', type: 'terminal', grid: { col: 1, row: 1, w: 1, h: 1 } }
          ]
        }
      ],
      widgets: [
        { id: 'term', type: 'terminal', grid: { col: 4, row: 1, w: 6, h: 6 } },
        { id: 'clock', type: 'clock', grid: { col: 1, row: 1, w: 3, h: 1 } }
      ]
    })
    const focus = parsed.config?.workspaces[0]
    expect(focus).toBeDefined()
    expect(focus?.widgets).toHaveLength(1)
    const active = applyWorkspace(parsed.config!, focus!)
    expect(active.app.theme).toBe('ghost')
    expect(active.widgets).toHaveLength(1)
    expect(active.terminal).toEqual(base.terminal)
  })

  it('keeps the terminal widget id aligned with the base terminal', () => {
    const parsed = parseConfig({
      widgets: [
        { id: 'term', type: 'terminal', grid: { col: 1, row: 1, w: 6, h: 6 } }
      ],
      workspaces: [
        {
          name: 'ops',
          widgets: [
            { type: 'terminal', grid: { col: 1, row: 1, w: 6, h: 6 } }
          ]
        }
      ]
    })
    expect(parsed.config?.workspaces[0].widgets?.[0].id).toBe('term')
  })

  it('drops a workspace without a terminal but keeps the config alive', () => {
    const parsed = parseConfig({
      widgets: [{ id: 'term', type: 'terminal', grid: { col: 1, row: 1, w: 6, h: 6 } }],
      workspaces: [
        {
          name: 'bad',
          widgets: [{ type: 'clock', grid: { col: 1, row: 1, w: 3, h: 1 } }]
        }
      ]
    })
    expect(parsed.errors).toEqual([])
    expect(parsed.config?.workspaces).toEqual([])
    expect(parsed.warnings.some((warning) => warning.message.includes('terminal widget'))).toBe(
      true
    )
  })
})

describe('incident parsing', () => {
  it('parses metric rules with a default severity', () => {
    const parsed = parseConfig({
      widgets: [{ id: 'term', type: 'terminal', grid: { col: 1, row: 1, w: 6, h: 6 } }],
      incidents: [
        {
          id: 'cpu-hot',
          label: 'CPU hot',
          metric: 'cpu',
          above: 90,
          for: 30,
          actions: [{ label: 'TOP', command: 'top -o cpu' }]
        }
      ]
    })
    expect(parsed.errors).toEqual([])
    expect(parsed.config?.incidents[0].severity).toBe('warn')
    expect(parsed.config?.incidents[0].above).toBe(90)
  })

  it('warns and drops an incomplete incident rule', () => {
    const parsed = parseConfig({
      widgets: [{ id: 'term', type: 'terminal', grid: { col: 1, row: 1, w: 6, h: 6 } }],
      incidents: [{ id: 'broken', label: 'Broken' }]
    })
    expect(parsed.errors).toEqual([])
    expect(parsed.config?.incidents).toEqual([])
    expect(parsed.warnings.some((warning) => warning.path.startsWith('incidents.0'))).toBe(
      true
    )
  })
})
