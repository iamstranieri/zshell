import {
  createVaultOsDetector,
  VAULT_OS_PROBE_COMMAND,
  type VaultOsDetection
} from '../shared/vault-os'
import { subscribeTerminalOutput } from './terminal'

const WATCH_TIMEOUT_MS = 180_000
const PROBE_DELAY_MS = 250
const MAX_PROBE_ATTEMPTS = 3

type WatchState = {
  hostId: string
  sessionId: string | null
  detector: ReturnType<typeof createVaultOsDetector>
  unsubscribe: () => void
  timer: ReturnType<typeof setTimeout> | null
  probeTimer: ReturnType<typeof setTimeout> | null
  probeAttempts: number
  probeSent: boolean
  finished: boolean
}

let current: WatchState | null = null

function stopWatch(state: WatchState): void {
  if (state.finished) return
  state.finished = true
  state.unsubscribe()
  if (state.timer) clearTimeout(state.timer)
  if (state.probeTimer) clearTimeout(state.probeTimer)
  state.timer = null
  state.probeTimer = null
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
    probeTimer: null,
    probeAttempts: 0,
    probeSent: false,
    finished: false
  }

  const scheduleProbe = (targetSession: string): void => {
    if (state.finished || state.probeSent || state.probeTimer) return
    if (state.probeAttempts >= MAX_PROBE_ATTEMPTS) return
    state.probeTimer = setTimeout(() => {
      state.probeTimer = null
      if (state.finished || state.probeSent || !state.detector.isPromptReady()) return
      state.probeAttempts += 1
      void window.zshell.pty
        .isRemote(targetSession)
        .then((remote) => {
          if (state.finished || state.probeSent) return
          if (!remote) {
            if (state.detector.isPromptReady()) scheduleProbe(targetSession)
            return
          }
          state.probeSent = true
          window.zshell.pty.input(targetSession, `${VAULT_OS_PROBE_COMMAND}\r`)
        })
        .catch(() => undefined)
    }, PROBE_DELAY_MS)
  }

  state.unsubscribe = subscribeTerminalOutput((sessionId, data) => {
    if (state.finished) return
    if (state.sessionId && sessionId !== state.sessionId) return
    const detected = state.detector.feed(data)
    if (detected) {
      stopWatch(state)
      const hostId = state.hostId
      options.onDetected?.(detected)
      void window.zshell.vault
        .setHostOs({ id: hostId, os: detected.os, label: detected.label })
        .catch(() => undefined)
      return
    }
    if (!state.probeSent && state.detector.isPromptReady()) {
      scheduleProbe(state.sessionId ?? sessionId)
    }
  })
  state.timer = setTimeout(() => stopWatch(state), WATCH_TIMEOUT_MS)
  current = state
  return () => stopWatch(state)
}
