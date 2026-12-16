import { describe, expect, it } from 'vitest'
import { WIDGETS } from './widget-defs'
import type { PortForwardRule, VaultHost, VaultKey } from './types'
import {
  PortForwardRuleSchema,
  buildForwardCommand,
  draftFromRule,
  forwardSpec,
  forwardTitle,
  newForwardDraft,
  parseForwardPort,
  validForwardAddress,
  validForwardBind,
  validForwardHost,
  validateForwardDraft
} from './forward'

const baseHost: VaultHost = {
  id: 'host-1',
  label: 'Prod jump',
  host: 'jump.example.com',
  user: 'deploy',
  port: 2222,
  keyId: 'key-1',
  group: '',
  notes: '',
  createdAt: 1
}

const baseKey: VaultKey = {
  id: 'key-1',
  label: 'Deploy key',
  path: '/Users/me/.ssh/id_ed25519',
  type: 'ed25519',
  bits: 256,
  fingerprint: 'SHA256:test',
  comment: '',
  source: 'ssh-dir',
  createdAt: 1
}

function rule(overrides: Partial<PortForwardRule>): PortForwardRule {
  return {
    id: 'fw-1',
    kind: 'local',
    label: '',
    host: 'prod',
    bindAddress: '',
    destAddress: 'db.internal',
    destPort: 5432,
    localPort: 8080,
    ...overrides
  }
}

describe('portforward widget schema', () => {
  const schema = WIDGETS.portforward.schema

  it('accepts defaults and valid rules', () => {
    expect(schema.safeParse({}).success).toBe(true)
    const result = schema.safeParse({
      rules: [
        rule({ id: 'l' }),
        rule({ id: 'r', kind: 'remote', remotePort: 9000, localPort: undefined }),
        rule({ id: 'd', kind: 'dynamic', destAddress: '', destPort: undefined, localPort: 1080 })
      ]
    })
    expect(result.success).toBe(true)
  })

  it('rejects rules with missing required fields', () => {
    const missingLocal = schema.safeParse({
      rules: [rule({ localPort: undefined })]
    })
    expect(missingLocal.success).toBe(false)

    const missingDest = schema.safeParse({
      rules: [rule({ destAddress: '' })]
    })
    expect(missingDest.success).toBe(false)

    const missingRemotePort = schema.safeParse({
      rules: [rule({ kind: 'remote', remotePort: undefined })]
    })
    expect(missingRemotePort.success).toBe(false)

    const badPort = schema.safeParse({
      rules: [rule({ localPort: 70000 })]
    })
    expect(badPort.success).toBe(false)
  })

  it('rejects unknown keys inside rules', () => {
    expect(
      PortForwardRuleSchema.safeParse({ ...rule({}), extra: true }).success
    ).toBe(false)
  })
})

describe('forward validation helpers', () => {
  it('validates hosts, bind addresses and destination addresses', () => {
    expect(validForwardHost('prod')).toBe(true)
    expect(validForwardHost('deploy@jump.example.com')).toBe(true)
    expect(validForwardHost('bad host')).toBe(false)
    expect(validForwardHost('-oProxyCommand=x')).toBe(false)
    expect(validForwardBind('')).toBe(true)
    expect(validForwardBind('127.0.0.1')).toBe(true)
    expect(validForwardBind('*')).toBe(true)
    expect(validForwardBind('bad bind')).toBe(false)
    expect(validForwardAddress('db.internal')).toBe(true)
    expect(validForwardAddress('10.0.0.5')).toBe(true)
    expect(validForwardAddress('bad addr')).toBe(false)
    expect(validForwardAddress('')).toBe(false)
  })

  it('parses ports from strings', () => {
    expect(parseForwardPort('8080')).toBe(8080)
    expect(parseForwardPort(' 22 ')).toBe(22)
    expect(parseForwardPort('0')).toBeNull()
    expect(parseForwardPort('70000')).toBeNull()
    expect(parseForwardPort('80a')).toBeNull()
    expect(parseForwardPort('')).toBeNull()
  })
})

describe('forward drafts', () => {
  it('creates empty drafts and converts rules round trip', () => {
    const draft = newForwardDraft('dynamic', 'fw-new')
    expect(draft).toMatchObject({
      id: 'fw-new',
      kind: 'dynamic',
      localPort: '',
      remotePort: '',
      host: '',
      hostId: ''
    })
    const remote = rule({
      id: 'fw-2',
      kind: 'remote',
      label: 'Postgres',
      hostId: 'host-1',
      host: 'Prod jump',
      remotePort: 15432,
      localPort: undefined,
      bindAddress: '0.0.0.0'
    })
    expect(draftFromRule(remote)).toEqual({
      id: 'fw-2',
      kind: 'remote',
      label: 'Postgres',
      hostId: 'host-1',
      host: 'Prod jump',
      localPort: '',
      remotePort: '15432',
      bindAddress: '0.0.0.0',
      destAddress: 'db.internal',
      destPort: '5432'
    })
  })

  it('reports field errors for incomplete local, remote and dynamic drafts', () => {
    const emptyLocal = newForwardDraft('local', 'fw-1')
    const local = validateForwardDraft(emptyLocal)
    expect(local.rule).toBeUndefined()
    expect(local.errors.host).toBeTruthy()
    expect(local.errors.localPort).toBeTruthy()
    expect(local.errors.destAddress).toBeTruthy()
    expect(local.errors.destPort).toBeTruthy()

    const remote = validateForwardDraft({
      ...newForwardDraft('remote', 'fw-2'),
      host: 'jump',
      remotePort: '9000',
      destAddress: 'localhost',
      destPort: '3000'
    })
    expect(remote.errors).toEqual({})
    expect(remote.rule).toEqual({
      id: 'fw-2',
      kind: 'remote',
      label: '',
      host: 'jump',
      remotePort: 9000,
      bindAddress: '',
      destAddress: 'localhost',
      destPort: 3000
    })

    const dynamic = validateForwardDraft({
      ...newForwardDraft('dynamic', 'fw-3'),
      host: 'bastion',
      localPort: '1080',
      bindAddress: '127.0.0.1'
    })
    expect(dynamic.errors).toEqual({})
    expect(dynamic.rule).toEqual({
      id: 'fw-3',
      kind: 'dynamic',
      label: '',
      host: 'bastion',
      localPort: 1080,
      bindAddress: '127.0.0.1',
      destAddress: ''
    })
  })

  it('keeps hostId only when a vault host is selected and validates vault label hosts', () => {
    const draft = {
      ...newForwardDraft('local', 'fw-1'),
      hostId: 'host-1',
      host: 'Prod jump (has space)',
      localPort: '8080',
      destAddress: 'db.internal',
      destPort: '5432',
      label: '  DB tunnel  '
    }
    const result = validateForwardDraft(draft)
    expect(result.errors).toEqual({})
    expect(result.rule).toMatchObject({
      hostId: 'host-1',
      host: 'Prod jump (has space)',
      label: 'DB tunnel'
    })

    const badHost = validateForwardDraft({ ...draft, hostId: '' })
    expect(badHost.errors.host).toBeTruthy()
  })
})

describe('forward command building', () => {
  it('builds local forwarding commands with bind address', () => {
    const command = buildForwardCommand(
      rule({ bindAddress: '127.0.0.1', localPort: 8080 })
    )
    expect(command).toBe(
      "ssh -N -o ExitOnForwardFailure=yes -L '127.0.0.1:8080:db.internal:5432' prod"
    )
  })

  it('builds remote forwarding commands for a vault host and key', () => {
    const command = buildForwardCommand(
      rule({
        kind: 'remote',
        hostId: 'host-1',
        host: 'Prod jump',
        remotePort: 9000,
        localPort: undefined,
        destAddress: 'localhost',
        destPort: 3000
      }),
      baseHost,
      baseKey
    )
    expect(command).toBe(
      "ssh -N -o ExitOnForwardFailure=yes -p 2222 -i '/Users/me/.ssh/id_ed25519' -o IdentitiesOnly=yes -R '9000:localhost:3000' deploy@jump.example.com"
    )
  })

  it('builds dynamic forwarding commands', () => {
    const command = buildForwardCommand(
      rule({
        kind: 'dynamic',
        host: 'bastion',
        localPort: 1080,
        bindAddress: '127.0.0.1',
        destAddress: '',
        destPort: undefined
      })
    )
    expect(command).toBe(
      "ssh -N -o ExitOnForwardFailure=yes -D '127.0.0.1:1080' bastion"
    )
  })

  it('brackets IPv6 destination addresses', () => {
    const command = buildForwardCommand(
      rule({ kind: 'local', localPort: 5432, destAddress: '2001:db8::1', destPort: 5432 })
    )
    expect(command).toContain("-L '5432:[2001:db8::1]:5432'")
  })

  it('quotes unsafe custom host targets', () => {
    const command = buildForwardCommand(rule({ host: 'bad host' }))
    expect(command.endsWith("-L '8080:db.internal:5432' 'bad host'")).toBe(true)
  })
})

describe('forward summaries', () => {
  it('derives titles, badges and specs', () => {
    expect(forwardTitle(rule({ label: 'Postgres' }))).toBe('Postgres')
    expect(forwardTitle(rule({ label: '', kind: 'local', localPort: 8080 }))).toBe('LOCAL 8080')
    expect(forwardTitle(rule({ label: '', kind: 'remote', remotePort: 9000 }))).toBe('REMOTE 9000')
    expect(forwardTitle(rule({ label: '', kind: 'dynamic', localPort: 1080 }))).toBe('DYNAMIC 1080')
    expect(forwardSpec(rule({ bindAddress: '127.0.0.1', localPort: 8080 }))).toBe(
      '-L 127.0.0.1:8080:db.internal:5432'
    )
    expect(
      forwardSpec(
        rule({ kind: 'remote', localPort: undefined, remotePort: 9000, destAddress: 'localhost', destPort: 3000 })
      )
    ).toBe('-R 9000:localhost:3000')
    expect(
      forwardSpec(rule({ kind: 'dynamic', localPort: 1080, destAddress: '', destPort: undefined }))
    ).toBe('-D 1080')
  })
})
