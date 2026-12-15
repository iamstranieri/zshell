import { createVaultOsDetector, type VaultOsDetection } from '../shared/vault-os'
import { subscribeTerminalOutput } from './terminal'

const WATCH_TIMEOUT_MS = 120_000

type WatchState = {
  hostId: string
  sessionId: string | null
  detector: ReturnType<typeof createVaultOsDetector>
  unsubscribe: () => void
  timer: ReturnType<typeof setTimeout> | null
  finished: boolean
}

let current: WatchState | null = null

function stopWatch(state: WatchState): void {
  if (state.finished) return
  state.finished = true
  state.unsubscribe()
  if (state.timer) clearTimeout(state.timer)
  state.timer = null
  if (current === state) current = null
}

export function cancelVaultOsWatch(): void {
  if (current) stopWatch(current)
}

export function watchVaultHostLogin(options: {
  hostId: string
  sessionId: string | null
  onDetected?: (detection: VaultOsDetection) => void
}): () => void {
  cancelVaultOsWatch()
  const state: WatchState = {
    hostId: options.hostId,
    sessionId: options.sessionId,
    detector: createVaultOsDetector(),
    unsubscribe: () => undefined,
    timer: null,
    finished: false
  }

  state.unsubscribe = subscribeTerminalOutput((sessionId, data) => {
    if (state.finished) return
    if (state.sessionId && sessionId !== state.sessionId) return
    const detected = state.detector.feed(data)
    if (!detected) return
    stopWatch(state)
    const hostId = state.hostId
    options.onDetected?.(detected)
    void window.zshell.vault
      .setHostOs({ id: hostId, os: detected.os, label: detected.label })
      .catch(() => undefined)
  })
  state.timer = setTimeout(() => stopWatch(state), WATCH_TIMEOUT_MS)
  current = state
  return () => stopWatch(state)
}
