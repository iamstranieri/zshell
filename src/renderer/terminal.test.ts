import { afterEach, describe, expect, it } from 'vitest'
import {
  clearActiveTerminalSession,
  getActiveTerminalSession,
  openTerminalTab,
  openTerminalTabSession,
  registerTabLabelSetter,
  registerTabOpener,
  registerTabSessionOpener,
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

  it('opens a labelled tab and resolves the new session id', async () => {
    const calls: Array<{ cwd?: string; label?: string }> = []
    cleanup = registerTabSessionOpener(async (options) => {
      calls.push(options)
      return 'pty-9'
    })
    await expect(openTerminalTabSession({ label: 'prod web' })).resolves.toBe('pty-9')
    await expect(openTerminalTabSession()).resolves.toBe('pty-9')
    expect(calls).toEqual([{ label: 'prod web' }, {}])
  })

  it('resolves null when no tab session opener is registered', async () => {
    await expect(openTerminalTabSession({ label: 'prod' })).resolves.toBeNull()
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
