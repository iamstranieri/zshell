import { describe, expect, it } from 'vitest'
import { stripRuntimeConfig } from './config-clean'

describe('runtime config cleanup', () => {
  it('removes widget issues from the base widgets', () => {
    const result = stripRuntimeConfig({
      widgets: [
        {
          id: 'foo',
          type: 'foo-widget',
          grid: { col: 1, row: 1, w: 1, h: 1 },
          options: {},
          issue: 'Unknown widget type'
        }
      ]
    }) as { widgets: Array<Record<string, unknown>> }

    expect(result.widgets[0].issue).toBeUndefined()
    expect(result.widgets[0].type).toBe('foo-widget')
  })

  it('removes widget issues from workspace widgets', () => {
    const result = stripRuntimeConfig({
      widgets: [],
      workspaces: [
        {
          name: 'ops',
          widgets: [
            {
              id: 'foo',
              type: 'foo-widget',
              grid: { col: 1, row: 1, w: 1, h: 1 },
              issue: 'Unknown widget type'
            }
          ]
        }
      ]
    }) as { workspaces: Array<{ widgets: Array<Record<string, unknown>> }> }

    expect(result.workspaces[0].widgets[0].issue).toBeUndefined()
  })

  it('leaves non-config values alone', () => {
    expect(stripRuntimeConfig(null)).toBeNull()
    expect(stripRuntimeConfig('x')).toBe('x')
  })
})
