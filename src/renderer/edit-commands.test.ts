import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { handleEditCommand, registerEditTarget, type EditTarget } from './edit-commands'

let clipboard = ''
let unregister: (() => void) | null = null

const root = {
  isConnected: true,
  contains: (node: unknown) => node === root
} as unknown as HTMLElement

function installTarget(overrides: Partial<EditTarget> = {}): {
  target: EditTarget
  calls: string[]
} {
  const calls: string[] = []
  const target: EditTarget = {
    root,
    copy: () => {
      calls.push('copy')
      return 'selected'
    },
    cut: () => {
      calls.push('cut')
      return 'removed'
    },
    paste: (text) => {
      calls.push(`paste:${text}`)
    },
    selectAll: () => {
      calls.push('selectAll')
    },
    undo: () => {
      calls.push('undo')
    },
    redo: () => {
      calls.push('redo')
    },
    deleteSelection: () => {
      calls.push('delete')
    },
    ...overrides
  }
  unregister = registerEditTarget(target)
  return { target, calls }
}

beforeEach(() => {
  clipboard = ''
  ;(globalThis as unknown as { document: unknown }).document = {
    activeElement: root,
    getSelection: () => null
  }
  ;(globalThis as unknown as { window: unknown }).window = {
    zshell: {
      app: {
        clipboardWrite: (text: string) => {
          clipboard = text
          return Promise.resolve()
        },
        clipboardRead: () => Promise.resolve(clipboard)
      }
    }
  }
})

afterEach(() => {
  unregister?.()
  unregister = null
})

describe('handleEditCommand targets', () => {
  it('copies selected text through the clipboard', () => {
    const { calls } = installTarget()
    handleEditCommand('copy')
    expect(calls).toEqual(['copy'])
    expect(clipboard).toBe('selected')
  })

  it('cuts selected text and writes it to the clipboard', () => {
    const { calls } = installTarget()
    handleEditCommand('cut')
    expect(calls).toEqual(['cut'])
    expect(clipboard).toBe('removed')
  })

  it('pastes clipboard text into the target', async () => {
    clipboard = 'pasted'
    const { calls } = installTarget()
    handleEditCommand('paste')
    await Promise.resolve()
    expect(calls).toEqual(['paste:pasted'])
  })

  it('routes pasteAndMatchStyle, selectAll, undo, redo and delete', () => {
    clipboard = 'match'
    const { calls } = installTarget()
    handleEditCommand('pasteAndMatchStyle')
    handleEditCommand('selectAll')
    handleEditCommand('undo')
    handleEditCommand('redo')
    handleEditCommand('delete')
    expect(calls).toEqual(['selectAll', 'undo', 'redo', 'delete'])
    return Promise.resolve().then(() => {
      expect(calls).toEqual(['selectAll', 'undo', 'redo', 'delete', 'paste:match'])
    })
  })

  it('ignores optional target commands when the target does not implement them', () => {
    const calls: string[] = []
    const target: EditTarget = {
      root,
      copy: () => {
        calls.push('copy')
        return null
      },
      paste: () => {
        calls.push('paste')
      },
      selectAll: () => {
        calls.push('selectAll')
      }
    }
    unregister = registerEditTarget(target)
    expect(() => handleEditCommand('cut')).not.toThrow()
    expect(() => handleEditCommand('undo')).not.toThrow()
    expect(() => handleEditCommand('redo')).not.toThrow()
    expect(() => handleEditCommand('delete')).not.toThrow()
    expect(calls).toEqual([])
  })
})
