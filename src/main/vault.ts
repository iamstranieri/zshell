import { app, dialog } from 'electron'
import type { BrowserWindow, OpenDialogOptions } from 'electron'
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type {
  KnownHostEntry,
  VaultData,
  VaultHost,
  VaultHostInput,
  VaultHostOsInput,
  VaultKey,
  VaultKeyGenerateInput,
  VaultKeyTextInput,
  VaultPayload,
  VaultResult,
  VaultScanInput,
  VaultSnippet,
  VaultSnippetInput
} from '../shared/types'
import {
  normalizeVaultOs,
  vaultOsLabel
} from '../shared/vault-os'
import {
  isPrivateKeyText,
  isPublicKeyText,
  normalizePort,
  parseKnownHostLine,
  parseSshConfig,
  validHostname,
  validUser
} from '../shared/vault'

const SSH_KEYGEN = '/usr/bin/ssh-keygen'
const SSH_KEYSCAN = '/usr/bin/ssh-keyscan'
const MAX_KEY_BYTES = 1024 * 1024
const MAX_DISCOVERED_KEYS = 80

type KeyMeta = {
  type: string
  bits: number
  fingerprint: string
  comment: string
  publicKey: string
}

type ExecOutput = {
  code: number
  stdout: string
  stderr: string
}

type CachedKeyMeta = {
  mtimeMs: number
  size: number
  meta: KeyMeta | null
}

type VaultSecrets = {
  version: number
  passwords: Record<string, string>
}

const MAX_PASSWORD_LENGTH = 1024

const discoveredMetaCache = new Map<string, CachedKeyMeta>()

function vaultDir(): string {
  return path.join(app.getPath('userData'), 'vault')
}

function vaultFile(): string {
  return path.join(vaultDir(), 'vault.json')
}

function secretsFile(): string {
  return path.join(vaultDir(), 'secrets.json')
}

function readSecrets(): VaultSecrets {
  try {
    const parsed = JSON.parse(fs.readFileSync(secretsFile(), 'utf8')) as Record<
      string,
      unknown
    > | null
    const raw =
      parsed && typeof parsed === 'object' && parsed.passwords && typeof parsed.passwords === 'object'
        ? (parsed.passwords as Record<string, unknown>)
        : {}
    const passwords: Record<string, string> = {}
    for (const [id, value] of Object.entries(raw)) {
      if (typeof value === 'string' && value && value.length <= MAX_PASSWORD_LENGTH) {
        passwords[id] = value
      }
    }
    return { version: 1, passwords }
  } catch {
    return { version: 1, passwords: {} }
  }
}

function writeSecrets(data: VaultSecrets): void {
  const dir = vaultDir()
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  try {
    fs.chmodSync(dir, 0o700)
  } catch {
    // Best effort on directories we do not own.
  }
  const file = secretsFile()
  const tmp = `${file}.tmp`
  const body = `${JSON.stringify({ ...data, version: 1 }, null, 2)}\n`
  fs.writeFileSync(tmp, body, { mode: 0o600 })
  fs.chmodSync(tmp, 0o600)
  fs.renameSync(tmp, file)
  try {
    fs.chmodSync(file, 0o600)
  } catch {
    // Best effort.
  }
}

function setHostPasswordSecret(hostId: string, password: string): void {
  if (!hostId) return
  const secrets = readSecrets()
  if (!password) {
    if (!(hostId in secrets.passwords)) return
    delete secrets.passwords[hostId]
  } else {
    if (secrets.passwords[hostId] === password) return
    secrets.passwords[hostId] = password
  }
  writeSecrets(secrets)
}

function deleteHostPasswordSecret(hostId: string): void {
  if (!hostId) return
  const secrets = readSecrets()
  if (!(hostId in secrets.passwords)) return
  delete secrets.passwords[hostId]
  writeSecrets(secrets)
}

export function getHostPassword(hostId: string): string {
  const id = String(hostId ?? '').trim()
  if (!id) return ''
  return readSecrets().passwords[id] ?? ''
}

function keysDir(): string {
  return path.join(vaultDir(), 'keys')
}

function sshDir(): string {
  return path.join(os.homedir(), '.ssh')
}

function knownHostsPath(): string {
  return path.join(sshDir(), 'known_hosts')
}

function sshConfigPath(): string {
  return path.join(sshDir(), 'config')
}

function expandHome(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return os.homedir()
  if (trimmed === '~') return os.homedir()
  if (trimmed.startsWith('~/')) return path.join(os.homedir(), trimmed.slice(2))
  return trimmed
}

function safeRealpath(target: string): string {
  const resolved = path.resolve(expandHome(target))
  try {
    return fs.realpathSync(resolved)
  } catch {
    return resolved
  }
}

function isInside(root: string, target: string): boolean {
  const rel = path.relative(path.resolve(root), path.resolve(target))
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel)
}

function slugify(value: string): string {
  const slug = String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 40)
  return slug || 'key'
}

function newId(prefix: string): string {
  const time = Date.now().toString(36)
  const rand = Math.random().toString(36).slice(2, 7)
  return `${prefix}-${time}-${rand}`
}

function firstLine(value: string): string {
  return String(value ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) ?? ''
}

function runFile(
  bin: string,
  args: string[],
  timeout = 8000
): Promise<ExecOutput> {
  return new Promise((resolve) => {
    execFile(
      bin,
      args,
      { timeout, maxBuffer: 512 * 1024, env: process.env },
      (error, stdout, stderr) => {
        const rawCode = (error as NodeJS.ErrnoException | null)?.code
        const numeric = typeof rawCode === 'number' ? rawCode : Number(rawCode)
        resolve({
          code: error ? (Number.isFinite(numeric) ? numeric : 1) : 0,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? '')
        })
      }
    )
  })
}

function emptyVault(): VaultData {
  return { version: 1, hosts: [], keys: [], snippets: [] }
}

function normalizeHost(raw: unknown): VaultHost | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const host = String(record.host ?? '').trim()
  if (!validHostname(host)) return null
  const user = String(record.user ?? '').trim()
  const normalized: VaultHost = {
    id: String(record.id ?? '').trim() || newId('host'),
    label: String(record.label ?? '').trim().slice(0, 60) || host,
    host,
    user: validUser(user) ? user : '',
    port: normalizePort(record.port),
    keyId: String(record.keyId ?? '').trim(),
    group: String(record.group ?? '').trim().slice(0, 40),
    notes: String(record.notes ?? '').trim().slice(0, 400),
    createdAt: Number(record.createdAt) || Date.now()
  }
  const os = normalizeVaultOs(record.os)
  if (os) {
    normalized.os = os
    normalized.osLabel =
      String(record.osLabel ?? '').trim().slice(0, 80) || vaultOsLabel(os)
    normalized.osDetectedAt = Number(record.osDetectedAt) || Date.now()
  }
  return normalized
}

function normalizeKey(raw: unknown): VaultKey | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const keyPath = String(record.path ?? '').trim()
  if (!keyPath) return null
  const source = record.source === 'generated' ? 'generated' : 'imported'
  return {
    id: String(record.id ?? '').trim() || newId('key'),
    label: String(record.label ?? '').trim().slice(0, 60) || path.basename(keyPath),
    path: keyPath,
    publicKeyPath: record.publicKeyPath ? String(record.publicKeyPath) : undefined,
    publicKey: record.publicKey ? String(record.publicKey) : undefined,
    type: String(record.type ?? '').trim() || 'KEY',
    bits: Number(record.bits) || 0,
    fingerprint: String(record.fingerprint ?? '').trim(),
    comment: String(record.comment ?? '').trim(),
    source,
    createdAt: Number(record.createdAt) || Date.now()
  }
}

function normalizeSnippet(raw: unknown): VaultSnippet | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const command = String(record.command ?? '')
  const label = String(record.label ?? '').trim().slice(0, 60)
  if (!command.trim() || !label) return null
  return {
    id: String(record.id ?? '').trim() || newId('snip'),
    label,
    command: command.slice(0, 4000),
    description: String(record.description ?? '').trim().slice(0, 200),
    createdAt: Number(record.createdAt) || Date.now()
  }
}

function readVault(): VaultData {
  try {
    const parsed = JSON.parse(fs.readFileSync(vaultFile(), 'utf8')) as Record<
      string,
      unknown
    > | null
    if (!parsed || typeof parsed !== 'object') return emptyVault()
    return {
      version: 1,
      hosts: Array.isArray(parsed.hosts)
        ? parsed.hosts.map(normalizeHost).filter((entry): entry is VaultHost => !!entry)
        : [],
      keys: Array.isArray(parsed.keys)
        ? parsed.keys.map(normalizeKey).filter((entry): entry is VaultKey => !!entry)
        : [],
      snippets: Array.isArray(parsed.snippets)
        ? parsed.snippets
            .map(normalizeSnippet)
            .filter((entry): entry is VaultSnippet => !!entry)
        : []
    }
  } catch {
    return emptyVault()
  }
}

function writeVault(data: VaultData): void {
  const dir = vaultDir()
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  try {
    fs.chmodSync(dir, 0o700)
  } catch {
    // Best effort on directories we do not own.
  }
  const file = vaultFile()
  const tmp = `${file}.tmp`
  const body = `${JSON.stringify({ ...data, version: 1 }, null, 2)}\n`
  fs.writeFileSync(tmp, body, { mode: 0o600 })
  fs.chmodSync(tmp, 0o600)
  fs.renameSync(tmp, file)
  try {
    fs.chmodSync(file, 0o600)
  } catch {
    // Best effort.
  }
}

function readHead(filePath: string, bytes = 256): string {
  let fd: number | null = null
  try {
    fd = fs.openSync(filePath, 'r')
    const buffer = Buffer.alloc(bytes)
    const read = fs.readSync(fd, buffer, 0, bytes, 0)
    return buffer.subarray(0, read).toString('utf8')
  } catch {
    return ''
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd)
      } catch {
        // Ignore close errors.
      }
    }
  }
}

async function inspectKey(filePath: string): Promise<KeyMeta | null> {
  const listed = await runFile(SSH_KEYGEN, ['-l', '-f', filePath], 5000)
  if (listed.code !== 0) return null
  const line =
    listed.stdout
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .find(Boolean) ?? ''
  const match = /^(\d+)\s+(\S+)\s+(.*)\s+\(([^()]+)\)\s*$/.exec(line)
  if (!match) return null

  let publicKey = ''
  const pubPath = `${filePath}.pub`
  try {
    if (fs.existsSync(pubPath)) {
      publicKey = fs.readFileSync(pubPath, 'utf8').trim().slice(0, 16 * 1024)
    }
  } catch {
    publicKey = ''
  }
  if (!publicKey) {
    const derived = await runFile(SSH_KEYGEN, ['-y', '-P', '', '-f', filePath], 4000)
    const candidate = derived.stdout.trim()
    if (derived.code === 0 && candidate.startsWith('ssh-')) {
      publicKey = candidate.slice(0, 16 * 1024)
    }
  }

  return {
    type: match[4].trim(),
    bits: Number(match[1]) || 0,
    fingerprint: match[2],
    comment: match[3].trim(),
    publicKey
  }
}

async function discoverSshKeys(registered: VaultKey[]): Promise<VaultKey[]> {
  const dir = sshDir()
  let entries: fs.Dirent[] = []
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }

  const registeredPaths = new Set(registered.map((key) => safeRealpath(key.path)))
  const found: VaultKey[] = []

  for (const entry of entries) {
    if (found.length >= MAX_DISCOVERED_KEYS) break
    const name = entry.name
    if (name.startsWith('.')) continue
    if (name.endsWith('.pub')) continue
    if (name.endsWith('.old')) continue
    if (/^(known_hosts|authorized_keys|config|environment|rc)/i.test(name)) continue

    const full = path.join(dir, name)
    let stat: fs.Stats
    try {
      stat = fs.statSync(full)
    } catch {
      continue
    }
    if (!stat.isFile() || stat.size > MAX_KEY_BYTES) continue
    if (!isPrivateKeyText(readHead(full))) continue

    const real = safeRealpath(full)
    if (registeredPaths.has(real)) continue

    const cached = discoveredMetaCache.get(full)
    let meta: KeyMeta | null
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      meta = cached.meta
    } else {
      meta = await inspectKey(full)
      discoveredMetaCache.set(full, {
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        meta
      })
    }
    if (!meta) continue

    const pubPath = `${full}.pub`
    found.push({
      id: `ssh-${crypto.createHash('sha1').update(real).digest('hex').slice(0, 10)}`,
      label: name,
      path: full,
      publicKeyPath: fs.existsSync(pubPath) ? pubPath : undefined,
      publicKey: meta.publicKey || undefined,
      type: meta.type,
      bits: meta.bits,
      fingerprint: meta.fingerprint,
      comment: meta.comment,
      source: 'ssh-dir',
      createdAt: Math.floor(stat.mtimeMs) || 0,
      exists: true
    })
  }

  found.sort((a, b) => a.label.localeCompare(b.label))
  return found
}

async function listAllKeys(vault: VaultData): Promise<VaultKey[]> {
  const registered = vault.keys.map((key) => ({
    ...key,
    exists: fs.existsSync(key.path)
  }))
  const discovered = await discoverSshKeys(registered)
  return [...registered, ...discovered]
}

function readKnownHosts(): KnownHostEntry[] {
  let text = ''
  try {
    text = fs.readFileSync(knownHostsPath(), 'utf8')
  } catch {
    return []
  }

  const entries: KnownHostEntry[] = []
  for (const raw of text.split(/\r?\n/)) {
    const parsed = parseKnownHostLine(raw)
    if (!parsed) continue
    let fingerprint = ''
    try {
      const digest = crypto
        .createHash('sha256')
        .update(Buffer.from(parsed.keyData, 'base64'))
        .digest('base64')
        .replace(/=+$/g, '')
      fingerprint = `SHA256:${digest}`
    } catch {
      fingerprint = ''
    }
    entries.push({
      line: raw.trim(),
      hosts: parsed.hosts,
      hashed: parsed.hashed,
      marker: parsed.marker,
      keyType: parsed.keyType,
      comment: parsed.comment,
      fingerprint
    })
  }
  return entries
}

export async function getVaultPayload(): Promise<VaultPayload> {
  const vault = readVault()
  const keys = await listAllKeys(vault)
  const secrets = readSecrets()
  const hosts = vault.hosts.map((host) => ({
    ...host,
    hasPassword: Boolean(secrets.passwords[host.id])
  }))
  return {
    vault: { ...vault, hosts },
    keys,
    knownHosts: readKnownHosts(),
    paths: {
      vault: vaultFile(),
      keys: keysDir(),
      knownHosts: knownHostsPath(),
      sshConfig: sshConfigPath()
    }
  }
}

async function success(extra: Partial<VaultResult> = {}): Promise<VaultResult> {
  return { ok: true, payload: await getVaultPayload(), ...extra }
}

async function failure(error: string): Promise<VaultResult> {
  return { ok: false, error, payload: await getVaultPayload() }
}

export async function saveHost(input: VaultHostInput): Promise<VaultResult> {
  const host = String(input?.host ?? '').trim()
  if (!validHostname(host)) return failure('INVALID HOST')
  const user = String(input?.user ?? '').trim()
  if (!validUser(user)) return failure('INVALID USER')

  let port = 22
  if (input?.port !== undefined && input?.port !== null && String(input.port).trim() !== '') {
    const parsed = Number(input.port)
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
      return failure('PORT MUST BE 1-65535')
    }
    port = parsed
  }

  const label = String(input?.label ?? '').trim().slice(0, 60) || host
  const group = String(input?.group ?? '').trim().slice(0, 40)
  const notes = String(input?.notes ?? '').trim().slice(0, 400)
  const keyId = String(input?.keyId ?? '').trim()
  const password =
    typeof input?.password === 'string' ? input.password.slice(0, MAX_PASSWORD_LENGTH + 1) : ''
  if (password.length > MAX_PASSWORD_LENGTH) return failure('PASSWORD TOO LONG')
  const clearPassword = input?.clearPassword === true

  const vault = readVault()
  if (keyId) {
    const keys = await listAllKeys(vault)
    if (!keys.some((key) => key.id === keyId && key.exists !== false)) {
      return failure('SELECTED KEY NOT FOUND')
    }
  }

  const existingIndex = input.id
    ? vault.hosts.findIndex((entry) => entry.id === input.id)
    : -1
  const previous = existingIndex >= 0 ? vault.hosts[existingIndex] : null
  const nextHost: VaultHost = {
    id: previous ? previous.id : newId('host'),
    label,
    host,
    user,
    port,
    keyId,
    group,
    notes,
    createdAt: previous ? previous.createdAt : Date.now()
  }
  if (
    previous?.os &&
    previous.host === host &&
    previous.user === user &&
    previous.port === port
  ) {
    nextHost.os = previous.os
    if (previous.osLabel) nextHost.osLabel = previous.osLabel
    if (previous.osDetectedAt) nextHost.osDetectedAt = previous.osDetectedAt
  }
  const hosts = [...vault.hosts]
  if (existingIndex >= 0) hosts[existingIndex] = nextHost
  else hosts.push(nextHost)
  writeVault({ ...vault, hosts })
  try {
    if (clearPassword) setHostPasswordSecret(nextHost.id, '')
    else if (password) setHostPasswordSecret(nextHost.id, password)
  } catch {
    return failure('CANNOT STORE PASSWORD')
  }
  return success({
    id: nextHost.id,
    info: existingIndex >= 0 ? 'HOST UPDATED' : 'HOST SAVED'
  })
}

export async function setHostOs(input: VaultHostOsInput): Promise<VaultResult> {
  const id = String(input?.id ?? '').trim()
  const os = normalizeVaultOs(input?.os)
  if (!os) return failure('UNSUPPORTED SYSTEM')
  const vault = readVault()
  const index = vault.hosts.findIndex((entry) => entry.id === id)
  if (index < 0) return failure('HOST NOT FOUND')
  const existing = vault.hosts[index]
  const label = String(input?.label ?? '').trim().slice(0, 80) || vaultOsLabel(os)
  if (existing.os === os && existing.osLabel === label) {
    return success({ info: 'HOST SYSTEM UNCHANGED' })
  }
  const nextHost: VaultHost = {
    ...existing,
    os,
    osLabel: label,
    osDetectedAt: Date.now()
  }
  const hosts = [...vault.hosts]
  hosts[index] = nextHost
  writeVault({ ...vault, hosts })
  return success({ info: 'HOST SYSTEM DETECTED' })
}

export async function deleteHost(id: string): Promise<VaultResult> {
  const vault = readVault()
  if (!vault.hosts.some((entry) => entry.id === id)) return failure('HOST NOT FOUND')
  writeVault({ ...vault, hosts: vault.hosts.filter((entry) => entry.id !== id) })
  try {
    deleteHostPasswordSecret(id)
  } catch {
    // Host removal still succeeds if the secret file cannot be rewritten.
  }
  return success({ info: 'HOST DELETED' })
}

export async function saveSnippet(input: VaultSnippetInput): Promise<VaultResult> {
  const label = String(input?.label ?? '').trim().slice(0, 60)
  const command = String(input?.command ?? '').slice(0, 4000)
  const description = String(input?.description ?? '').trim().slice(0, 200)
  if (!label) return failure('LABEL REQUIRED')
  if (!command.trim()) return failure('COMMAND REQUIRED')

  const vault = readVault()
  const existingIndex = input.id
    ? vault.snippets.findIndex((entry) => entry.id === input.id)
    : -1
  const nextSnippet: VaultSnippet = {
    id: existingIndex >= 0 ? vault.snippets[existingIndex].id : newId('snip'),
    label,
    command,
    description,
    createdAt: existingIndex >= 0 ? vault.snippets[existingIndex].createdAt : Date.now()
  }
  const snippets = [...vault.snippets]
  if (existingIndex >= 0) snippets[existingIndex] = nextSnippet
  else snippets.push(nextSnippet)
  writeVault({ ...vault, snippets })
  return success({
    id: nextSnippet.id,
    info: existingIndex >= 0 ? 'SNIPPET UPDATED' : 'SNIPPET SAVED'
  })
}

export async function deleteSnippet(id: string): Promise<VaultResult> {
  const vault = readVault()
  if (!vault.snippets.some((entry) => entry.id === id)) {
    return failure('SNIPPET NOT FOUND')
  }
  writeVault({
    ...vault,
    snippets: vault.snippets.filter((entry) => entry.id !== id)
  })
  return success({ info: 'SNIPPET DELETED' })
}

export async function importSshConfig(): Promise<VaultResult> {
  let text = ''
  try {
    text = fs.readFileSync(sshConfigPath(), 'utf8')
  } catch {
    return success({ info: 'NO ~/.ssh/config FOUND' })
  }

  const parsed = parseSshConfig(text)
  if (parsed.length === 0) {
    return success({ info: 'NO HOSTS IN ~/.ssh/config' })
  }

  const vault = readVault()
  const keys = await listAllKeys(vault)
  const keyByPath = new Map<string, string>()
  for (const key of keys) {
    if (key.exists !== false) keyByPath.set(safeRealpath(key.path), key.id)
  }

  const existing = new Set(
    vault.hosts.map((entry) =>
      `${entry.label}|${entry.host}|${entry.user}|${entry.port}`.toLowerCase()
    )
  )
  const hosts = [...vault.hosts]
  let added = 0

  for (const entry of parsed) {
    const port = normalizePort(entry.port)
    const fingerprint =
      `${entry.label}|${entry.host}|${entry.user}|${port}`.toLowerCase()
    if (existing.has(fingerprint)) continue
    let keyId = ''
    if (entry.identityFile) {
      keyId = keyByPath.get(safeRealpath(entry.identityFile)) ?? ''
    }
    existing.add(fingerprint)
    hosts.push({
      id: newId('host'),
      label: entry.label,
      host: entry.host,
      user: entry.user,
      port,
      keyId,
      group: '',
      notes:
        entry.hostname && entry.hostname !== entry.host
          ? `HostName ${entry.hostname}`
          : '',
      createdAt: Date.now()
    })
    added += 1
  }

  if (added > 0) writeVault({ ...vault, hosts })
  return success({
    info:
      added > 0
        ? `IMPORTED ${added} HOST${added === 1 ? '' : 'S'}`
        : 'NO NEW HOSTS'
  })
}

export async function generateKey(
  input: VaultKeyGenerateInput
): Promise<VaultResult> {
  const label = String(input?.label ?? '').trim().slice(0, 60)
  if (!label) return failure('LABEL REQUIRED')
  const type = input?.type === 'rsa' ? 'rsa' : 'ed25519'
  const bits = type === 'rsa' ? (Number(input?.bits) === 4096 ? 4096 : 3072) : 0
  const passphrase =
    typeof input?.passphrase === 'string' ? input.passphrase.slice(0, 200) : ''
  if (passphrase && passphrase.length < 5) {
    return failure('PASSPHRASE MIN 5 CHARS')
  }
  const comment = String(input?.comment ?? '').trim().slice(0, 120) || label

  const id = newId('key')
  const dir = keysDir()
  const file = path.join(dir, `${slugify(label)}_${id.slice(-5)}`)

  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    fs.chmodSync(dir, 0o700)
  } catch {
    return failure('CANNOT CREATE KEY DIRECTORY')
  }
  if (fs.existsSync(file)) return failure('KEY FILE ALREADY EXISTS')

  const args = ['-q', '-t', type]
  if (bits) args.push('-b', String(bits))
  args.push('-C', comment, '-f', file, '-N', passphrase)
  const result = await runFile(SSH_KEYGEN, args, 15000)
  if (result.code !== 0) {
    for (const target of [file, `${file}.pub`]) {
      try {
        fs.rmSync(target, { force: true })
      } catch {
        // Cleanup is best effort.
      }
    }
    return failure(firstLine(result.stderr) || 'KEY GENERATION FAILED')
  }
  try {
    fs.chmodSync(file, 0o600)
  } catch {
    // Best effort.
  }

  const meta = await inspectKey(file)
  if (!meta) {
    for (const target of [file, `${file}.pub`]) {
      try {
        fs.rmSync(target, { force: true })
      } catch {
        // Cleanup is best effort.
      }
    }
    return failure('KEY GENERATED BUT UNREADABLE')
  }

  const key: VaultKey = {
    id,
    label,
    path: file,
    publicKeyPath: fs.existsSync(`${file}.pub`) ? `${file}.pub` : undefined,
    publicKey: meta.publicKey || undefined,
    type: meta.type,
    bits: meta.bits,
    fingerprint: meta.fingerprint,
    comment: meta.comment || comment,
    source: 'generated',
    createdAt: Date.now()
  }
  const vault = readVault()
  writeVault({ ...vault, keys: [...vault.keys, key] })
  return success({ id, info: 'KEY GENERATED' })
}

export async function importKey(
  parent?: BrowserWindow | null
): Promise<VaultResult> {
  const options: OpenDialogOptions = {
    title: 'Import private key',
    defaultPath: fs.existsSync(sshDir()) ? sshDir() : os.homedir(),
    properties: ['openFile', 'showHiddenFiles'],
    buttonLabel: 'Import Key'
  }
  const picked = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options)
  const source = picked.filePaths[0]
  if (picked.canceled || !source) return success({ canceled: true })

  let stat: fs.Stats
  try {
    stat = fs.statSync(source)
  } catch {
    return failure('KEY FILE NOT FOUND')
  }
  if (!stat.isFile()) return failure('NOT A FILE')
  if (stat.size > MAX_KEY_BYTES) return failure('KEY FILE TOO LARGE')
  if (!isPrivateKeyText(readHead(source))) return failure('NOT A PRIVATE KEY FILE')

  const id = newId('key')
  const dir = keysDir()
  const base = path.basename(source).replace(/\.pub$/i, '') || 'key'
  const dest = path.join(dir, `${slugify(base)}_${id.slice(-5)}`)

  const cleanup = (): void => {
    for (const target of [dest, `${dest}.pub`]) {
      try {
        fs.rmSync(target, { force: true })
      } catch {
        // Best effort.
      }
    }
  }

  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    fs.chmodSync(dir, 0o700)
    fs.copyFileSync(source, dest)
    fs.chmodSync(dest, 0o600)
    if (fs.existsSync(`${source}.pub`)) {
      fs.copyFileSync(`${source}.pub`, `${dest}.pub`)
    }
  } catch {
    cleanup()
    return failure('CANNOT STORE KEY')
  }

  const meta = await inspectKey(dest)
  if (!meta) {
    cleanup()
    return failure('INVALID OR UNSUPPORTED KEY')
  }

  const vault = readVault()
  const duplicate = vault.keys.find((key) => key.fingerprint === meta.fingerprint)
  if (duplicate) {
    cleanup()
    return failure(`KEY ALREADY STORED AS ${duplicate.label}`)
  }

  const key: VaultKey = {
    id,
    label: base.slice(0, 60),
    path: dest,
    publicKeyPath: fs.existsSync(`${dest}.pub`) ? `${dest}.pub` : undefined,
    publicKey: meta.publicKey || undefined,
    type: meta.type,
    bits: meta.bits,
    fingerprint: meta.fingerprint,
    comment: meta.comment,
    source: 'imported',
    createdAt: Date.now()
  }
  writeVault({ ...vault, keys: [...vault.keys, key] })
  return success({ id, info: 'KEY IMPORTED' })
}

export async function importKeyText(input: VaultKeyTextInput): Promise<VaultResult> {
  const label = String(input?.label ?? '').trim().slice(0, 60)
  if (!label) return failure('LABEL REQUIRED')

  const rawPrivate = String(input?.privateKey ?? '')
  if (rawPrivate.length > 64 * 1024) return failure('PRIVATE KEY IS TOO LARGE')
  if (!isPrivateKeyText(rawPrivate)) return failure('INVALID PRIVATE KEY')
  const privateKey = `${rawPrivate.replace(/\r\n?/g, '\n').replace(/\s+$/, '')}\n`

  const rawPublic = String(input?.publicKey ?? '').trim()
  if (rawPublic && !isPublicKeyText(rawPublic)) return failure('INVALID PUBLIC KEY')
  const publicLine = rawPublic
    ? rawPublic
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean) ?? ''
    : ''

  const id = newId('key')
  const dir = keysDir()
  const dest = path.join(dir, `${slugify(label)}_${id.slice(-5)}`)

  const cleanup = (): void => {
    for (const target of [dest, `${dest}.pub`]) {
      try {
        fs.rmSync(target, { force: true })
      } catch {
        // Best effort.
      }
    }
  }

  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    fs.chmodSync(dir, 0o700)
    fs.writeFileSync(dest, privateKey, { mode: 0o600 })
    fs.chmodSync(dest, 0o600)
    if (publicLine) {
      fs.writeFileSync(`${dest}.pub`, `${publicLine}\n`, { mode: 0o644 })
    }
  } catch {
    cleanup()
    return failure('CANNOT STORE KEY')
  }

  const meta = await inspectKey(dest)
  if (!meta) {
    cleanup()
    return failure('INVALID OR UNSUPPORTED KEY')
  }

  const vault = readVault()
  const duplicate = vault.keys.find((key) => key.fingerprint === meta.fingerprint)
  if (duplicate) {
    cleanup()
    return failure(`KEY ALREADY STORED AS ${duplicate.label}`)
  }

  const key: VaultKey = {
    id,
    label,
    path: dest,
    publicKeyPath: publicLine ? `${dest}.pub` : undefined,
    publicKey: meta.publicKey || publicLine || undefined,
    type: meta.type,
    bits: meta.bits,
    fingerprint: meta.fingerprint,
    comment: meta.comment,
    source: 'imported',
    createdAt: Date.now()
  }
  writeVault({ ...vault, keys: [...vault.keys, key] })
  return success({ id, info: 'KEY SAVED' })
}

export async function deleteKey(id: string): Promise<VaultResult> {
  const vault = readVault()
  const key = vault.keys.find((entry) => entry.id === id)
  if (!key) return failure('ONLY STORED KEYS CAN BE DELETED')

  const dir = keysDir()
  for (const target of [key.path, key.publicKeyPath, `${key.path}.pub`]) {
    if (!target || !isInside(dir, target)) continue
    try {
      fs.rmSync(target, { force: true })
    } catch {
      // Best effort.
    }
  }

  writeVault({
    ...vault,
    keys: vault.keys.filter((entry) => entry.id !== id),
    hosts: vault.hosts.map((host) =>
      host.keyId === id ? { ...host, keyId: '' } : host
    )
  })
  return success({ info: 'KEY DELETED' })
}

export async function removeKnownHosts(lines: string[]): Promise<VaultResult> {
  const targets = new Set(
    (Array.isArray(lines) ? lines : [])
      .map((line) => String(line ?? '').trim())
      .filter(Boolean)
  )
  if (targets.size === 0) return failure('NO ENTRY SELECTED')

  const file = knownHostsPath()
  let text = ''
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch {
    return failure('KNOWN_HOSTS NOT FOUND')
  }

  const kept = text.split(/\r?\n/).filter((raw) => !targets.has(raw.trim()))
  const next = kept.join('\n')
  if (next === text) return success({ info: 'ENTRY NOT FOUND' })

  try {
    fs.copyFileSync(file, `${file}.old`)
    const tmp = `${file}.zshell.tmp`
    fs.writeFileSync(tmp, next, { mode: 0o600 })
    fs.chmodSync(tmp, 0o600)
    fs.renameSync(tmp, file)
  } catch {
    return failure('CANNOT UPDATE KNOWN_HOSTS')
  }
  return success({ info: 'KNOWN HOST REMOVED' })
}

export async function scanKnownHost(input: VaultScanInput): Promise<VaultResult> {
  const host = String(input?.host ?? '').trim()
  if (!validHostname(host)) return failure('INVALID HOST')
  const port = input?.port === undefined ? 22 : Number(input.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return failure('PORT MUST BE 1-65535')
  }

  const result = await runFile(
    SSH_KEYSCAN,
    ['-T', '6', '-p', String(port), host],
    9000
  )
  const lines = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
  const valid = lines.filter((line) => parseKnownHostLine(line) !== null)
  if (valid.length === 0) {
    return failure(firstLine(result.stderr) || 'NO KEYS RECEIVED')
  }

  const file = knownHostsPath()
  let existing = ''
  try {
    existing = fs.readFileSync(file, 'utf8')
  } catch {
    existing = ''
  }
  const existingLines = new Set(existing.split(/\r?\n/).map((line) => line.trim()))
  const fresh = valid.filter((line) => !existingLines.has(line))
  if (fresh.length === 0) return success({ info: 'KNOWN HOST ALREADY PRESENT' })

  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
    if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.old`)
    const prefix = existing.length > 0 && !existing.endsWith('\n') ? '\n' : ''
    const tmp = `${file}.zshell.tmp`
    fs.writeFileSync(tmp, `${existing}${prefix}${fresh.join('\n')}\n`, {
      mode: 0o600
    })
    fs.chmodSync(tmp, 0o600)
    fs.renameSync(tmp, file)
  } catch {
    return failure('CANNOT UPDATE KNOWN_HOSTS')
  }

  return success({
    info: `ADDED ${fresh.length} KEY${fresh.length === 1 ? '' : 'S'}`
  })
}
