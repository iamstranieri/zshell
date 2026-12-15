import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { OnboardingStatus } from '../shared/types'

function onboardingPath(): string {
  return path.join(app.getPath('userData'), 'onboarding.json')
}

function writeState(value: Record<string, unknown>): void {
  const file = onboardingPath()
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`)
    fs.renameSync(tmp, file)
  } catch {
    // A read-only user data directory must not block the app.
  }
}

export function markOnboardingPending(): void {
  writeState({ version: 1, completed: false })
}

export function readOnboardingCompleted(): boolean {
  try {
    const parsed = JSON.parse(fs.readFileSync(onboardingPath(), 'utf8')) as {
      completed?: unknown
    }
    return parsed?.completed === true
  } catch {
    return false
  }
}

export function getOnboardingStatus(forced = false): OnboardingStatus {
  const file = onboardingPath()
  const exists = fs.existsSync(file)
  const completed = readOnboardingCompleted()
  const pending = exists && !completed
  return {
    shouldShow: forced || pending,
    fresh: pending,
    completed
  }
}

export function completeOnboarding(): { ok: boolean } {
  writeState({ version: 1, completed: true, completedAt: Date.now() })
  return { ok: true }
}
