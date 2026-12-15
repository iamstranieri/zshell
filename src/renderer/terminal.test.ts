import { afterEach, describe, expect, it } from 'vitest'
import {
  clearActiveTerminalSession,
  getActiveTerminalSession,
  openTerminalTab,
  registerTabLabelSetter,
  registerTabOpener,
  setActiveTabLabel,
  setActiveTerminalSession
} from './terminal'

describe('terminal navigation helpers', () => {
  let cleanup: (() => void) | null = null

  afterEach(() => {
    cleanup?.()
    cleanup = null
    setActiveTerminalSession(null)
  })

  it('opens a terminal tab through the registered opener', () => {
    const calls: Array<string | undefined> = []
    cleanup = registerTabOpener((cwd) => {
      calls.push(cwd)
      return true
    })
    expect(openTerminalTab('/Users/test/project')).toBe(true)
    expect(openTerminalTab()).toBe(true)
    expect(calls).toEqual(['/Users/test/project', undefined])
  })

  it('returns false when no terminal tab opener is registered', () => {
    expect(openTerminalTab('/tmp')).toBe(false)
  })

  it('sets the active terminal tab label through the registered setter', () => {
    const labels: Array<string | null> = []
    cleanup = registerTabLabelSetter((label) => {
      labels.push(label)
      return true
    })
    expect(setActiveTabLabel('root@example.com')).toBe(true)
    expect(setActiveTabLabel(null)).toBe(true)
    expect(labels).toEqual(['root@example.com', null])
  })

  it('returns false when no tab label setter is registered', () => {
    expect(setActiveTabLabel('root@example.com')).toBe(false)
  })

  it('tracks and clears the active terminal session id', () => {
    setActiveTerminalSession('pty-1')
    expect(getActiveTerminalSession()).toBe('pty-1')
    clearActiveTerminalSession('pty-2')
    expect(getActiveTerminalSession()).toBe('pty-1')
    clearActiveTerminalSession('pty-1')
    expect(getActiveTerminalSession()).toBeNull()
  })
})
