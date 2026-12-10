import { useSyncExternalStore } from 'react'
import { quotePath } from './format'

type CwdSnapshot = {
  cwd: string
  known: boolean
}

let snapshot: CwdSnapshot = { cwd: '', known: false }
let writer: ((data: string) => void) | null = null
let clearer: (() => void) | null = null
let writerToken = 0
const listeners = new Set<() => void>()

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
