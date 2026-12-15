import type { KnownHostEntry, VaultHost, VaultKey } from './types'

export type SshConfigHost = {
  label: string
  host: string
  hostname: string
  user: string
  port: number
  identityFile: string
}

export type ParsedKnownHost = {
  hosts: string[]
  hashed: boolean
  marker: string
  keyType: string
  keyData: string
  comment: string
}

const SAFE_TARGET = /^[A-Za-z0-9._@%:+,/[\]=-]+$/
const PRIVATE_KEY_HEADER = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/
const PUBLIC_KEY_LINE =
  /^(ssh-(ed25519|rsa|dss)|ecdsa-sha2-nistp(256|384|521)|sk-(ssh-ed25519|ecdsa-sha2-nistp256)@openssh\.com)\s+[A-Za-z0-9+/]+=*(?:\s+.*)?$/

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

export function normalizePort(value: unknown): number {
  const port = Math.floor(Number(value))
  if (!Number.isFinite(port) || port < 1 || port > 65535) return 22
  return port
}

export function validHostname(value: string): boolean {
  const host = String(value ?? '').trim()
  if (!host || host.length > 253) return false
  if (host.startsWith('-')) return false
  return /^[A-Za-z0-9[][A-Za-z0-9._:%[\]-]*$/.test(host)
}

export function validUser(value: string): boolean {
  const user = String(value ?? '').trim()
  if (!user) return true
  if (user.length > 64 || user.startsWith('-')) return false
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(user)
}

export function isPrivateKeyText(text: string): boolean {
  return PRIVATE_KEY_HEADER.test(String(text ?? '').slice(0, 4096))
}

export function isPublicKeyText(text: string): boolean {
  const firstLine =
    String(text ?? '')
      .trim()
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) ?? ''
  return firstLine.length <= 16384 && PUBLIC_KEY_LINE.test(firstLine)
}

export function buildSshCommand(host: VaultHost, key?: VaultKey | null): string {
  const parts = ['ssh']
  const port = normalizePort(host.port)
  if (port !== 22) parts.push('-p', String(port))
  if (key?.path) {
    parts.push('-i', shellQuote(key.path), '-o', 'IdentitiesOnly=yes')
  }
  const user = String(host.user ?? '').trim()
  const address = String(host.host ?? '').trim()
  const target = user ? `${user}@${address}` : address
  parts.push(SAFE_TARGET.test(target) ? target : shellQuote(target))
  return parts.join(' ')
}

function stripQuotes(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length >= 2) {
    const first = trimmed[0]
    const last = trimmed[trimmed.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1)
    }
  }
  return trimmed
}

export function parseSshConfig(text: string): SshConfigHost[] {
  type Block = {
    aliases: string[]
    hostname: string
    user: string
    port: number
    identityFile: string
  }

  const hosts: SshConfigHost[] = []
  let current: Block | null = null

  const commit = (): void => {
    if (!current) return
    for (const rawAlias of current.aliases) {
      const alias = rawAlias.trim()
      if (!alias || /[*?!]/.test(alias)) continue
      hosts.push({
        label: alias,
        host: alias,
        hostname: current.hostname,
        user: current.user,
        port: current.port,
        identityFile: current.identityFile
      })
    }
  }

  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const match = /^([A-Za-z][A-Za-z0-9]*)(?:\s*=\s*|\s+)(.*)$/.exec(line)
    if (!match) continue
    const key = match[1].toLowerCase()
    const value = match[2].trim()

    if (key === 'host') {
      commit()
      current = {
        aliases: value
          .split(/\s+/)
          .map((token) => stripQuotes(token.replace(/\s+#.*$/, '')))
          .filter((token) => token.length > 0),
        hostname: '',
        user: '',
        port: 22,
        identityFile: ''
      }
      continue
    }

    if (key === 'match') {
      commit()
      current = null
      continue
    }

    if (!current) continue

    if (key === 'hostname') {
      current.hostname = stripQuotes(value)
    } else if (key === 'user') {
      current.user = stripQuotes(value.replace(/\s+#.*$/, ''))
    } else if (key === 'port') {
      const port = Number(value.replace(/\s+#.*$/, ''))
      if (Number.isInteger(port) && port >= 1 && port <= 65535) current.port = port
    } else if (key === 'identityfile') {
      current.identityFile = stripQuotes(value)
    }
  }

  commit()

  const seen = new Set<string>()
  return hosts.filter((entry) => {
    const id = entry.label.toLowerCase()
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

export function parseKnownHostLine(line: string): ParsedKnownHost | null {
  const trimmed = String(line ?? '').trim()
  if (!trimmed || trimmed.startsWith('#')) return null
  const tokens = trimmed.split(/\s+/)
  let marker = ''
  if (tokens[0]?.startsWith('@')) {
    marker = tokens.shift() ?? ''
  }
  if (tokens.length < 3) return null
  const hostField = tokens[0]
  const keyType = tokens[1]
  const keyData = tokens[2]
  if (!hostField || !keyType || !keyData) return null
  if (!/^(ssh-|ecdsa-|sk-)/.test(keyType)) return null
  const hosts = hostField
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  if (hosts.length === 0) return null
  return {
    hosts,
    hashed: hosts[0].startsWith('|'),
    marker,
    keyType,
    keyData,
    comment: tokens.slice(3).join(' ')
  }
}

export function parseKnownHosts(text: string): ParsedKnownHost[] {
  const out: ParsedKnownHost[] = []
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const parsed = parseKnownHostLine(line)
    if (parsed) out.push(parsed)
  }
  return out
}

export function knownHostLabel(entry: Pick<KnownHostEntry, 'hosts' | 'hashed'>): string {
  if (entry.hashed) return 'HASHED HOST'
  return entry.hosts.join(', ')
}

export function parseScanTarget(input: string): { host: string; port: number } | null {
  const value = String(input ?? '').trim()
  if (!value) return null

  const bracket = /^\[([^\]]+)\](?::(\d+))?$/.exec(value)
  if (bracket) {
    const host = bracket[1]
    const port = bracket[2] === undefined ? 22 : Number(bracket[2])
    if (!validHostname(host)) return null
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null
    return { host, port }
  }

  const parts = value.split(':')
  if (parts.length === 2) {
    const port = Number(parts[1])
    const host = parts[0]
    if (!validHostname(host)) return null
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null
    return { host, port }
  }

  if (!validHostname(value)) return null
  return { host: value, port: 22 }
}
