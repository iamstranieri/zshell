import { useSyncExternalStore } from 'react'
import { quotePath } from './format'

type CwdSnapshot = {
  cwd: string
  known: boolean
}

export type OpenTerminalTabOptions = {
  cwd?: string
  label?: string
}

let snapshot: CwdSnapshot = { cwd: '', known: false }
let writer: ((data: string) => void) | null = null
let clearer: (() => void) | null = null
let writerToken = 0
let tabOpener: ((cwd?: string) => boolean) | null = null
let tabOpenerToken = 0
let tabSessionOpener: ((options: OpenTerminalTabOptions) => Promise<string | null>) | null = null
let tabSessionToken = 0
let tabLabelSetter: ((label: string | null) => boolean) | null = null
let tabLabelToken = 0
let activeSessionId: string | null = null
const listeners = new Set<() => void>()
const outputListeners = new Set<(sessionId: string, data: string) => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot(): CwdSnapshot {
  return snapshot
}

export function setActiveCwd(cwd: string): void {
  if (!cwd || (snapshot.known && snapshot.cwd === cwd)) return
  snapshot = { cwd, known: true }
  emit()
}

export function registerWriter(
  write: (data: string) => void,
  clear: () => void
): () => void {
  const token = ++writerToken
  writer = write
  clearer = clear
  return () => {
    if (writerToken === token) {
      writer = null
      clearer = null
    }
  }
}

export function registerTabOpener(opener: (cwd?: string) => boolean): () => void {
  const token = ++tabOpenerToken
  tabOpener = opener
  return () => {
    if (tabOpenerToken === token) tabOpener = null
  }
}

export function openTerminalTab(cwd?: string): boolean {
  if (!tabOpener) return false
  return tabOpener(cwd)
}

export function registerTabSessionOpener(
  opener: (options: OpenTerminalTabOptions) => Promise<string | null>
): () => void {
  const token = ++tabSessionToken
  tabSessionOpener = opener
  return () => {
    if (tabSessionToken === token) tabSessionOpener = null
  }
}

export function openTerminalTabSession(
  options: OpenTerminalTabOptions = {}
): Promise<string | null> {
  if (!tabSessionOpener) return Promise.resolve(null)
  return tabSessionOpener(options)
}

export function registerTabLabelSetter(
  setter: (label: string | null) => boolean
): () => void {
  const token = ++tabLabelToken
  tabLabelSetter = setter
  return () => {
    if (tabLabelToken === token) tabLabelSetter = null
  }
}

export function setActiveTabLabel(label: string | null): boolean {
  if (!tabLabelSetter) return false
  return tabLabelSetter(label)
}

export function setActiveTerminalSession(id: string | null): void {
  activeSessionId = id
}

export function clearActiveTerminalSession(id: string): void {
  if (activeSessionId === id) activeSessionId = null
}

export function getActiveTerminalSession(): string | null {
  return activeSessionId
}

export function subscribeTerminalOutput(
  listener: (sessionId: string, data: string) => void
): () => void {
  outputListeners.add(listener)
  return () => {
    outputListeners.delete(listener)
  }
}

export function publishTerminalOutput(sessionId: string, data: string): void {
  if (!sessionId || !data) return
  for (const listener of outputListeners) listener(sessionId, data)
}

export function writeToTerminal(data: string): boolean {
  if (!writer) return false
  writer(data)
  return true
}

export function runInTerminal(command: string): boolean {
  const trimmed = String(command ?? '').replace(/\s+$/, '')
  if (!trimmed) return false
  return writeToTerminal(`${trimmed}\r`)
}

export function cdInTerminal(target: string): boolean {
  if (!target) return false
  return runInTerminal(`cd -- ${quotePath(target)}`)
}

export function clearActiveTerminal(): void {
  clearer?.()
}

export function useTerminalCwd(): CwdSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export function useTerminalKnown(): boolean {
  return useSyncExternalStore(subscribe, () => snapshot.known, () => snapshot.known)
}
