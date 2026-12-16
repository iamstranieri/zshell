import { z } from 'zod'
import type { ForwardKind, PortForwardRule, VaultHost, VaultKey } from './types'
import { normalizePort, shellQuote } from './vault'

export const FORWARD_KINDS: readonly ForwardKind[] = ['local', 'remote', 'dynamic']

export const FORWARD_KIND_LABELS: Record<ForwardKind, string> = {
  local: 'Local',
  remote: 'Remote',
  dynamic: 'Dynamic'
}

export const FORWARD_KIND_TITLES: Record<ForwardKind, string> = {
  local: 'Local Forwarding',
  remote: 'Remote Forwarding',
  dynamic: 'Dynamic Forwarding'
}

export const FORWARD_KIND_DESCRIPTIONS: Record<ForwardKind, string> = {
  local: 'Open a local port and forward it to a destination through an SSH host.',
  remote: 'Open a port on an SSH host and forward it to a local destination.',
  dynamic: 'Run a local SOCKS proxy through an SSH host.'
}

export const FORWARD_KIND_BADGES: Record<ForwardKind, string> = {
  local: 'L',
  remote: 'R',
  dynamic: 'D'
}

const PortNumber = z.number().int().min(1).max(65535)

export const PortForwardRuleSchema = z
  .object({
    id: z.string().min(1).max(80),
    kind: z.enum(['local', 'remote', 'dynamic']),
    label: z.string().max(80).default(''),
    hostId: z.string().max(120).optional(),
    host: z.string().min(1).max(255),
    localPort: PortNumber.optional(),
    remotePort: PortNumber.optional(),
    bindAddress: z.string().max(255).default(''),
    destAddress: z.string().max(255).default(''),
    destPort: PortNumber.optional()
  })
  .strict()
  .superRefine((rule, ctx) => {
    if (rule.kind === 'local' || rule.kind === 'dynamic') {
      if (rule.localPort === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['localPort'],
          message: 'Local port number is required'
        })
      }
    }
    if (rule.kind === 'remote') {
      if (rule.remotePort === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['remotePort'],
          message: 'Remote port number is required'
        })
      }
    }
    if (rule.kind === 'local' || rule.kind === 'remote') {
      if (!rule.destAddress.trim()) {
        ctx.addIssue({
          code: 'custom',
          path: ['destAddress'],
          message: 'Destination address is required'
        })
      }
      if (rule.destPort === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['destPort'],
          message: 'Destination port number is required'
        })
      }
    }
  })

export type ForwardDraft = {
  id: string
  kind: ForwardKind
  label: string
  hostId: string
  host: string
  localPort: string
  remotePort: string
  bindAddress: string
  destAddress: string
  destPort: string
}

export type ForwardDraftField = keyof ForwardDraft

export type ForwardValidation = {
  rule?: PortForwardRule
  errors: Partial<Record<ForwardDraftField, string>>
}

const SAFE_TARGET = /^[A-Za-z0-9._@%:+,/[\]=-]+$/
const SAFE_BIND = /^[A-Za-z0-9._:%*[\]-]+$/
const SAFE_ADDRESS = /^[A-Za-z0-9._:%[\]-]+$/

export function validForwardHost(value: string): boolean {
  const host = String(value ?? '').trim()
  if (!host || host.length > 255 || host.startsWith('-')) return false
  return SAFE_TARGET.test(host)
}

export function validForwardBind(value: string): boolean {
  const bind = String(value ?? '').trim()
  if (!bind) return true
  if (bind.length > 255 || bind.startsWith('-')) return false
  return SAFE_BIND.test(bind)
}

export function validForwardAddress(value: string): boolean {
  const address = String(value ?? '').trim()
  if (!address || address.length > 255 || address.startsWith('-')) return false
  return SAFE_ADDRESS.test(address)
}

export function parseForwardPort(value: unknown): number | null {
  const raw = typeof value === 'string' ? value.trim() : String(value ?? '').trim()
  if (!/^\d+$/.test(raw)) return null
  const port = Number(raw)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  return port
}

function portText(value: number | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
}

export function draftFromRule(rule: PortForwardRule): ForwardDraft {
  return {
    id: rule.id,
    kind: rule.kind,
    label: rule.label ?? '',
    hostId: rule.hostId ?? '',
    host: rule.host ?? '',
    localPort: portText(rule.localPort),
    remotePort: portText(rule.remotePort),
    bindAddress: rule.bindAddress ?? '',
    destAddress: rule.destAddress ?? '',
    destPort: portText(rule.destPort)
  }
}

export function newForwardDraft(
  kind: ForwardKind,
  id: string,
  host?: Pick<VaultHost, 'id' | 'label' | 'host'> | null
): ForwardDraft {
  return {
    id,
    kind,
    label: '',
    hostId: host?.id ?? '',
    host: host?.label?.trim() || host?.host || '',
    localPort: '',
    remotePort: '',
    bindAddress: '',
    destAddress: '',
    destPort: ''
  }
}

export function validateForwardDraft(draft: ForwardDraft): ForwardValidation {
  const errors: Partial<Record<ForwardDraftField, string>> = {}
  const host = draft.host.trim()
  const hostId = draft.hostId.trim()
  const bindAddress = draft.bindAddress.trim()
  const destAddress = draft.destAddress.trim()
  const label = draft.label.trim()

  if (!host) errors.host = 'Host is required'
  else if (!hostId && !validForwardHost(host)) {
    errors.host = 'Use a hostname, vault label or user@host without spaces'
  }
  if (!validForwardBind(bindAddress)) {
    errors.bindAddress = 'Use an IP address, localhost or *'
  }

  let localPort: number | null = null
  let remotePort: number | null = null
  let destPort: number | null = null

  if (draft.kind === 'local' || draft.kind === 'dynamic') {
    localPort = parseForwardPort(draft.localPort)
    if (localPort === null) errors.localPort = 'Enter a port from 1 to 65535'
  }
  if (draft.kind === 'remote') {
    remotePort = parseForwardPort(draft.remotePort)
    if (remotePort === null) errors.remotePort = 'Enter a port from 1 to 65535'
  }
  if (draft.kind === 'local' || draft.kind === 'remote') {
    if (!destAddress) errors.destAddress = 'Destination address is required'
    else if (!validForwardAddress(destAddress)) {
      errors.destAddress = 'Use a hostname or IP address without spaces'
    }
    destPort = parseForwardPort(draft.destPort)
    if (destPort === null) errors.destPort = 'Enter a port from 1 to 65535'
  }

  if (Object.keys(errors).length > 0) return { errors }

  const rule: PortForwardRule = {
    id: draft.id,
    kind: draft.kind,
    label,
    ...(hostId ? { hostId } : {}),
    host,
    bindAddress,
    destAddress: draft.kind === 'dynamic' ? '' : destAddress
  }
  if (draft.kind === 'local') {
    rule.localPort = localPort as number
    rule.destPort = destPort as number
  } else if (draft.kind === 'remote') {
    rule.remotePort = remotePort as number
    rule.destPort = destPort as number
  } else {
    rule.localPort = localPort as number
  }

  return { rule, errors }
}

export function forwardListenPort(rule: PortForwardRule): number | undefined {
  return rule.kind === 'remote' ? rule.remotePort : rule.localPort
}

export function forwardTitle(rule: PortForwardRule): string {
  const label = String(rule.label ?? '').trim()
  if (label) return label
  const port = forwardListenPort(rule)
  return port ? `${rule.kind.toUpperCase()} ${port}` : FORWARD_KIND_LABELS[rule.kind].toUpperCase()
}

export function forwardSpec(rule: PortForwardRule): string {
  const bind = String(rule.bindAddress ?? '').trim()
  const prefix = bind ? `${bind}:` : ''
  const destAddress = String(rule.destAddress ?? '').trim()
  const dest =
    destAddress.includes(':') && !destAddress.startsWith('[') ? `[${destAddress}]` : destAddress
  if (rule.kind === 'local') {
    return `-L ${prefix}${rule.localPort ?? '?'}:${dest}:${rule.destPort ?? '?'}`
  }
  if (rule.kind === 'remote') {
    return `-R ${prefix}${rule.remotePort ?? '?'}:${dest}:${rule.destPort ?? '?'}`
  }
  return `-D ${prefix}${rule.localPort ?? '?'}`
}

export function buildForwardCommand(
  rule: PortForwardRule,
  vaultHost?: VaultHost | null,
  key?: VaultKey | null
): string {
  const parts = ['ssh', '-N', '-o', 'ExitOnForwardFailure=yes']
  if (vaultHost) {
    const port = normalizePort(vaultHost.port)
    if (port !== 22) parts.push('-p', String(port))
    if (key?.path) {
      parts.push('-i', shellQuote(key.path), '-o', 'IdentitiesOnly=yes')
    }
  }

  const bind = String(rule.bindAddress ?? '').trim()
  const prefix = bind ? `${bind}:` : ''
  const destAddress = String(rule.destAddress ?? '').trim()
  const dest =
    destAddress.includes(':') && !destAddress.startsWith('[') ? `[${destAddress}]` : destAddress

  if (rule.kind === 'local') {
    parts.push('-L', shellQuote(`${prefix}${rule.localPort}:${dest}:${rule.destPort}`))
  } else if (rule.kind === 'remote') {
    parts.push('-R', shellQuote(`${prefix}${rule.remotePort}:${dest}:${rule.destPort}`))
  } else {
    parts.push('-D', shellQuote(`${prefix}${rule.localPort}`))
  }

  let target = String(rule.host ?? '').trim()
  if (vaultHost) {
    const user = String(vaultHost.user ?? '').trim()
    const address = String(vaultHost.host ?? '').trim()
    target = user ? `${user}@${address}` : address
  }
  parts.push(SAFE_TARGET.test(target) ? target : shellQuote(target))
  return parts.join(' ')
}
