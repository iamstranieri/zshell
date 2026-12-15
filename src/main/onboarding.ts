import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { OnboardingStatus } from '../shared/types'

type OnboardingFile = {
  version?: number
  completed?: boolean
  configPath?: string
  completedAt?: number
}

function onboardingPath(): string {
  return path.join(app.getPath('userData'), 'onboarding.json')
}

function readState(): OnboardingFile | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(onboardingPath(), 'utf8')) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as OnboardingFile) : null
  } catch {
    return null
  }
}

function writeState(value: OnboardingFile): void {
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

function normalizedPath(value: string | undefined): string {
  return value ? path.resolve(value) : ''
}

export function markOnboardingPending(configPath: string): void {
  writeState({
    version: 1,
    completed: false,
    configPath: normalizedPath(configPath)
  })
}

export function getOnboardingStatus(
  configPath: string,
  forced = false
): OnboardingStatus {
  const state = readState()
  const target = normalizedPath(configPath)
  const sameConfig = Boolean(state?.configPath) && normalizedPath(state?.configPath) === target
  const completed = Boolean(sameConfig && state?.completed === true)
  const pending = Boolean(state && sameConfig && state.completed !== true)
  return {
    shouldShow: forced || pending,
    fresh: pending,
    completed
  }
}

export function completeOnboarding(configPath: string): { ok: boolean } {
  writeState({
    version: 1,
    completed: true,
    configPath: normalizedPath(configPath),
    completedAt: Date.now()
  })
  return { ok: true }
}
