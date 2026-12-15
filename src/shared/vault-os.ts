import type { VaultOs } from './types'

export const VAULT_OS_IDS: readonly VaultOs[] = [
  'debian',
  'ubuntu',
  'alpine',
  'arch',
  'fedora',
  'redhat',
  'suse',
  'linux',
  'macos',
  'freebsd',
  'openbsd',
  'netbsd',
  'windows'
]

const OS_LABELS: Record<VaultOs, string> = {
  debian: 'Debian',
  ubuntu: 'Ubuntu',
  alpine: 'Alpine Linux',
  arch: 'Arch Linux',
  fedora: 'Fedora Linux',
  redhat: 'Red Hat Linux',
  suse: 'SUSE Linux',
  linux: 'Linux',
  macos: 'macOS',
  freebsd: 'FreeBSD',
  openbsd: 'OpenBSD',
  netbsd: 'NetBSD',
  windows: 'Windows'
}

const OS_ALIASES: Record<string, VaultOs> = {
  debian: 'debian',
  raspbian: 'debian',
  kali: 'debian',
  ubuntu: 'ubuntu',
  linuxmint: 'ubuntu',
  pop: 'ubuntu',
  elementary: 'ubuntu',
  zorin: 'ubuntu',
  alpine: 'alpine',
  arch: 'arch',
  archlinux: 'arch',
  manjaro: 'arch',
  endeavouros: 'arch',
  fedora: 'fedora',
  rhel: 'redhat',
  redhat: 'redhat',
  centos: 'redhat',
  rocky: 'redhat',
  almalinux: 'redhat',
  alma: 'redhat',
  ol: 'redhat',
  oracle: 'redhat',
  amzn: 'redhat',
  suse: 'suse',
  opensuse: 'suse',
  'opensuseleap': 'suse',
  'opensuse-leap': 'suse',
  'opensuse-tumbleweed': 'suse',
  sles: 'suse',
  freebsd: 'freebsd',
  openbsd: 'openbsd',
  netbsd: 'netbsd',
  darwin: 'macos',
  macos: 'macos',
  windows: 'windows',
  linux: 'linux'
}

export function normalizeVaultOs(value: unknown): VaultOs | null {
  if (typeof value !== 'string') return null
  const cleaned = value.trim().toLowerCase()
  if (!cleaned) return null
  if ((VAULT_OS_IDS as readonly string[]).includes(cleaned)) return cleaned as VaultOs
  return OS_ALIASES[cleaned] ?? null
}

export function vaultOsLabel(os: VaultOs): string {
  return OS_LABELS[os] ?? os
}

export function stripTerminalAnsi(text: string): string {
  return String(text ?? '')
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\u001b[@-_]/g, '')
}

function osFromId(id: string, like: string): VaultOs | null {
  const direct = normalizeVaultOs(id)
  if (direct) return direct
  for (const token of like.toLowerCase().split(/\s+/).filter(Boolean)) {
    const mapped = normalizeVaultOs(token)
    if (mapped) return mapped
  }
  return null
}

function extractOsRelease(text: string): { id: string; like: string; label: string } | null {
  const idMatch = /^ID=(?:"?)([^"\n\r]+)(?:"?)\s*$/m.exec(text)
  if (!idMatch) return null
  const id = idMatch[1].trim().toLowerCase()
  const likeMatch = /^ID_LIKE=(?:"?)([^"\n\r]+)(?:"?)\s*$/m.exec(text)
  const prettyMatch = /^PRETTY_NAME=(?:"?)([^"\n\r]+)(?:"?)\s*$/m.exec(text)
  const nameMatch = /^NAME=(?:"?)([^"\n\r]+)(?:"?)\s*$/m.exec(text)
  const label = (prettyMatch?.[1] || nameMatch?.[1] || '').trim().slice(0, 80)
  return { id, like: likeMatch?.[1]?.trim().toLowerCase() ?? '', label }
}

function detectFromBanner(text: string): { os: VaultOs; label: string } | null {
  const patterns: Array<[RegExp, VaultOs, string | null]> = [
    [/^Linux\s+\S+\s+\S+.*\bDebian\b/im, 'debian', 'Debian'],
    [/Debian GNU\/Linux/i, 'debian', 'Debian'],
    [/^Linux\s+\S+\s+\S+.*\bUbuntu\b/im, 'ubuntu', 'Ubuntu'],
    [/Welcome to Ubuntu|\bUbuntu\s+\d+(?:\.\d+)?/i, 'ubuntu', 'Ubuntu'],
    [/Alpine Linux/i, 'alpine', 'Alpine Linux'],
    [/Arch Linux/i, 'arch', 'Arch Linux'],
    [/Fedora(?: Linux| release|\s+\d)/i, 'fedora', 'Fedora Linux'],
    [/Red Hat Enterprise Linux/i, 'redhat', 'Red Hat Enterprise Linux'],
    [/CentOS(?: Linux| Stream)?/i, 'redhat', 'CentOS'],
    [/Rocky Linux/i, 'redhat', 'Rocky Linux'],
    [/AlmaLinux/i, 'redhat', 'AlmaLinux'],
    [/openSUSE|SUSE Linux|SUSE Enterprise/i, 'suse', 'SUSE Linux'],
    [/\bFreeBSD\s+\d/i, 'freebsd', 'FreeBSD'],
    [/\bOpenBSD\s+\d/i, 'openbsd', 'OpenBSD'],
    [/\bNetBSD\s+\d/i, 'netbsd', 'NetBSD'],
    [/Microsoft Windows|Windows\s+(?:Server|\[?Version|\d)/i, 'windows', 'Windows'],
    [/macOS|Mac OS X|Darwin Kernel Version/i, 'macos', 'macOS'],
    [/^Linux\s+\S+\s+\d+\.\d+/im, 'linux', 'Linux']
  ]
  for (const [pattern, os, label] of patterns) {
    if (pattern.test(text)) return { os, label: label ?? vaultOsLabel(os) }
  }
  return null
}

export function detectOsFromText(raw: string): { os: VaultOs; label: string } | null {
  const text = stripTerminalAnsi(raw)
  if (!text) return null
  const release = extractOsRelease(text)
  if (release) {
    const os = osFromId(release.id, release.like)
    if (os) return { os, label: release.label || vaultOsLabel(os) }
  }
  const banner = detectFromBanner(text)
  if (banner) return banner
  if (/^FreeBSD\b/m.test(text)) return { os: 'freebsd', label: 'FreeBSD' }
  if (/^OpenBSD\b/m.test(text)) return { os: 'openbsd', label: 'OpenBSD' }
  if (/^NetBSD\b/m.test(text)) return { os: 'netbsd', label: 'NetBSD' }
  if (/^Darwin\b/m.test(text)) return { os: 'macos', label: 'macOS' }
  if (/^Linux\b/m.test(text)) return { os: 'linux', label: 'Linux' }
  return null
}

export function parseOsProbeOutput(raw: string): { os: VaultOs; label: string; pretty?: string } | null {
  const text = stripTerminalAnsi(raw)
  if (!text) return null
  const release = extractOsRelease(text)
  if (release) {
    const os = osFromId(release.id, release.like)
    if (os) {
      return {
        os,
        label: release.label || vaultOsLabel(os),
        pretty: release.label || undefined
      }
    }
  }
  const swMatch = /ProductName:\s*(.+)/i.exec(text)
  if (swMatch) {
    const versionMatch = /ProductVersion:\s*(.+)/i.exec(text)
    const name = swMatch[1].trim()
    const label = versionMatch ? `${name} ${versionMatch[1].trim()}`.slice(0, 80) : name
    return { os: 'macos', label }
  }
  const banner = detectFromBanner(text)
  if (banner) return banner
  if (/^FreeBSD\b/m.test(text)) return { os: 'freebsd', label: 'FreeBSD' }
  if (/^OpenBSD\b/m.test(text)) return { os: 'openbsd', label: 'OpenBSD' }
  if (/^NetBSD\b/m.test(text)) return { os: 'netbsd', label: 'NetBSD' }
  if (/^Darwin\b/m.test(text)) return { os: 'macos', label: 'macOS' }
  if (/^Linux\b/m.test(text)) return { os: 'linux', label: 'Linux' }
  return null
}

export type VaultOsDetection = {
  os: VaultOs
  label: string
}

const ECHO_SKIP_LIMIT = 16 * 1024
const OUTPUT_BUFFER_LIMIT = 32 * 1024

/**
 * Watches the raw output of a freshly started ssh session. The local shell
 * echoes the typed ssh command first; that line is skipped so a username or
 * hostname like "ubuntu@host" cannot be mistaken for the remote OS banner.
 */
export function createVaultOsDetector(): {
  feed: (chunk: string) => VaultOsDetection | null
} {
  let skippingEcho = true
  let echoBuffer = ''
  let outputBuffer = ''

  return {
    feed(chunk: string): VaultOsDetection | null {
      let data = String(chunk ?? '')
      if (!data) return null
      if (skippingEcho) {
        echoBuffer += data
        const newline = echoBuffer.indexOf('\n')
        if (newline === -1) {
          if (echoBuffer.length < ECHO_SKIP_LIMIT) return null
          data = echoBuffer
          echoBuffer = ''
          skippingEcho = false
        } else {
          data = echoBuffer.slice(newline + 1)
          echoBuffer = ''
          skippingEcho = false
        }
      }
      if (!data) return null
      outputBuffer = (outputBuffer + data).slice(-OUTPUT_BUFFER_LIMIT)
      const parsed = parseOsProbeOutput(outputBuffer)
      if (!parsed) return null
      return { os: parsed.os, label: parsed.label }
    }
  }
}
