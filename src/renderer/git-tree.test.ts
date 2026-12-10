import { describe, expect, it } from 'vitest'
import {
  buildGitTree,
  flattenGitTree,
  parseGitStatus,
  statusMark,
  statusTone
} from './git-tree'

describe('git status parsing', () => {
  it('reads the branch, upstream and ahead or behind counts', () => {
    const status = parseGitStatus(
      [
        '## feature/v2...origin/feature/v2 [ahead 2, behind 1]',
        ' M src/app.ts',
        '?? notes/todo.md'
      ].join('\n')
    )
    expect(status.branch).toBe('feature/v2')
    expect(status.upstream).toBe('origin/feature/v2')
    expect(status.ahead).toBe(2)
    expect(status.behind).toBe(1)
    expect(status.files).toHaveLength(2)
    expect(status.files[0]).toEqual({ code: ' M', path: 'src/app.ts', original: undefined })
  })

  it('keeps branch names with dots', () => {
    const status = parseGitStatus('## release/1.2.x...origin/release/1.2.x')
    expect(status.branch).toBe('release/1.2.x')
    expect(status.upstream).toBe('origin/release/1.2.x')
    expect(status.ahead).toBe(0)
    expect(status.behind).toBe(0)
  })

  it('parses renames and quoted paths', () => {
    const status = parseGitStatus(
      [
        '## main',
        'R  old/name.ts -> new/name.ts',
        'R  "a -> b.ts" -> c.ts',
        'R  old.ts -> "new name.ts"'
      ].join('\n')
    )
    expect(status.files[0]).toEqual({
      code: 'R ',
      path: 'new/name.ts',
      original: 'old/name.ts'
    })
    expect(status.files[1]).toEqual({
      code: 'R ',
      path: 'c.ts',
      original: 'a -> b.ts'
    })
    expect(status.files[2]).toEqual({
      code: 'R ',
      path: 'new name.ts',
      original: 'old.ts'
    })
  })
})

describe('git working tree', () => {
  const status = parseGitStatus(
    [
      '## main',
      ' M src/renderer/App.tsx',
      ' M src/shared/types.ts',
      '?? src/renderer/git-tree.ts',
      ' D old.txt',
      '?? README.md'
    ].join('\n')
  )

  it('builds directories before files and nests children', () => {
    const tree = buildGitTree(status.files)
    expect(tree.children.map((node) => node.name)).toEqual(['src', 'old.txt', 'README.md'])
    const src = tree.children.find((node) => node.name === 'src')
    expect(src?.dir).toBe(true)
    expect(src?.children.map((node) => node.name)).toEqual(['renderer', 'shared'])
    const renderer = src?.children.find((node) => node.name === 'renderer')
    expect(renderer?.children.map((node) => node.name)).toEqual(['App.tsx', 'git-tree.ts'])
  })

  it('flattens with depth and respects the limit', () => {
    const tree = buildGitTree(status.files)
    const { rows, hidden } = flattenGitTree(tree, 4)
    expect(rows).toHaveLength(4)
    expect(hidden).toBeGreaterThan(0)
    expect(rows[0].depth).toBe(0)
    expect(rows.some((row) => row.depth > 0)).toBe(true)
  })

  it('maps status codes to marks and tones', () => {
    expect(statusMark({ code: '??', path: 'new.ts' })).toBe('?')
    expect(statusMark({ code: ' M', path: 'edit.ts' })).toBe('M')
    expect(statusTone({ code: 'A ', path: 'added.ts' })).toBe('ok')
    expect(statusTone({ code: ' D', path: 'gone.ts' })).toBe('danger')
    expect(statusTone({ code: ' M', path: 'edit.ts' })).toBe('warn')
  })
})
