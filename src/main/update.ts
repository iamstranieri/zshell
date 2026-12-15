import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { UpdateChannel, UpdateInfo } from '../shared/types'
import { isNewerVersion, updateCommand } from '../shared/update'
import { httpGet } from './integrations'

const REGISTRY_URL = 'https://registry.npmjs.org/@11metrics%2Fzshell/latest'
export const RELEASES_URL = 'https://github.com/iamstranieri/zshell/releases/latest'
const CACHE_MS = 5 * 60 * 1000

let cache: { info: UpdateInfo; at: number } | null = null

function detectChannel(): UpdateChannel {
  if (!app.isPackaged) return 'dev'

  const executable = process.execPath
  const home = process.env.HOME || app.getPath('home')
  const userApp = path.join(home, 'Applications', 'ZShell.app')
  if (
    executable.includes('/Application Support/ZShell/runtime/') ||
    executable.startsWith(`${userApp}${path.sep}`)
  ) {
    return 'npm'
  }
  if (
    executable.includes('/Caskroom/') ||
    fs.existsSync('/opt/homebrew/Caskroom/zshell') ||
    fs.existsSync('/usr/local/Caskroom/zshell')
  ) {
    return 'homebrew'
  }
  if (executable.startsWith('/Applications/')) return 'dmg'
  return 'npm'
}

export async function checkForUpdate(force = false): Promise<UpdateInfo> {
  const channel = detectChannel()
  const current = app.getVersion()
  const base: UpdateInfo = {
    current,
    latest: null,
    available: false,
    channel,
    command: updateCommand(channel),
    releasesUrl: RELEASES_URL,
    checkedAt: Date.now()
  }

  if (!force && cache && base.checkedAt - cache.at < CACHE_MS) {
    return cache.info
  }

  try {
    const response = await httpGet({ url: REGISTRY_URL, timeout: 8000 })
    if (response.status !== 200) {
      throw new Error(`Registry returned ${response.status}`)
    }
    const parsed = JSON.parse(response.body) as { version?: unknown }
    const latest = typeof parsed.version === 'string' ? parsed.version : ''
    if (!latest) throw new Error('No version in registry response')

    const info: UpdateInfo = {
      ...base,
      latest,
      available: isNewerVersion(latest, current)
    }
    cache = { info, at: Date.now() }
    return info
  } catch (error) {
    return {
      ...base,
      error: error instanceof Error ? error.message : 'Update check failed'
    }
  }
}
