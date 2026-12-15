import { describe, expect, it } from 'vitest'
import type { VaultHost, VaultKey } from './types'
import {
  buildSshCommand,
  isPrivateKeyText,
  isPublicKeyText,
  knownHostLabel,
  parseKnownHostLine,
  parseKnownHosts,
  parseScanTarget,
  parseSshConfig,
  validHostname,
  validUser
} from './vault'

function host(overrides: Partial<VaultHost> = {}): VaultHost {
  return {
    id: 'host-1',
    label: 'prod',
    host: 'example.com',
    user: 'deploy',
    port: 22,
    keyId: '',
    group: '',
    notes: '',
    createdAt: 0,
    ...overrides
  }
}

function key(overrides: Partial<VaultKey> = {}): VaultKey {
  return {
    id: 'key-1',
    label: 'deploy key',
    path: '/Users/me/.ssh/id_ed25519',
    type: 'ED25519',
    bits: 256,
    fingerprint: 'SHA256:abc',
    comment: '',
    source: 'ssh-dir',
    createdAt: 0,
    ...overrides
  }
}

describe('buildSshCommand', () => {
  it('builds a default port command without a key', () => {
    expect(buildSshCommand(host())).toBe('ssh deploy@example.com')
  })

  it('omits the user when empty', () => {
    expect(buildSshCommand(host({ user: '' }))).toBe('ssh example.com')
  })

  it('adds port and a quoted key with identities only', () => {
    const command = buildSshCommand(
      host({ port: 2222, user: 'root' }),
      key({ path: "/Users/me/My Keys/id'ed" })
    )
    expect(command).toBe(
      "ssh -p 2222 -i '/Users/me/My Keys/id'\\''ed' -o IdentitiesOnly=yes root@example.com"
    )
  })

  it('quotes unsafe targets', () => {
    const command = buildSshCommand(host({ host: 'host;rm -rf /', user: '' }))
    expect(command).toBe("ssh 'host;rm -rf /'")
  })
})

describe('parseSshConfig', () => {
  it('parses concrete hosts and skips wildcard patterns', () => {
    const parsed = parseSshConfig(`
# comment
Host prod-web prod-db
  HostName 10.0.0.10
  User deploy
  Port 2222
  IdentityFile "~/.ssh/deploy key"

Host *.internal
  User ignored

Host bastion
  HostName bastion.example.com
  User ops

Host jump
  ProxyJump bastion

Host *
  ServerAliveInterval 60

Match host example.com
  User matched
`)
    expect(parsed).toEqual([
      {
        label: 'prod-web',
        host: 'prod-web',
        hostname: '10.0.0.10',
        user: 'deploy',
        port: 2222,
        identityFile: '~/.ssh/deploy key'
      },
      {
        label: 'prod-db',
        host: 'prod-db',
        hostname: '10.0.0.10',
        user: 'deploy',
        port: 2222,
        identityFile: '~/.ssh/deploy key'
      },
      {
        label: 'bastion',
        host: 'bastion',
        hostname: 'bastion.example.com',
        user: 'ops',
        port: 22,
        identityFile: ''
      },
      {
        label: 'jump',
        host: 'jump',
        hostname: '',
        user: '',
        port: 22,
        identityFile: ''
      }
    ])
  })

  it('supports key=value syntax and ignores bad ports', () => {
    const parsed = parseSshConfig(`
Host web
  HostName=web.example.com
  User=root
  Port=not-a-port
`)
    expect(parsed).toEqual([
      {
        label: 'web',
        host: 'web',
        hostname: 'web.example.com',
        user: 'root',
        port: 22,
        identityFile: ''
      }
    ])
  })
})

describe('known hosts parsing', () => {
  it('parses plain, comma separated and hashed entries', () => {
    const entry = parseKnownHostLine(
      'github.com,140.82.121.4 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI comment here'
    )
    expect(entry).toEqual({
      hosts: ['github.com', '140.82.121.4'],
      hashed: false,
      marker: '',
      keyType: 'ssh-ed25519',
      keyData: 'AAAAC3NzaC1lZDI1NTE5AAAAI',
      comment: 'comment here'
    })

    const hashed = parseKnownHostLine(
      '|1|abcdef|ghijkl ecdsa-sha2-nistp256 AAAAE2VjZHNh'
    )
    expect(hashed?.hashed).toBe(true)
    expect(knownHostLabel(hashed!)).toBe('HASHED HOST')

    const revoked = parseKnownHostLine(
      '@revoked [sftp.example.com]:2022 ssh-ed25519 AAAAC3Nza'
    )
    expect(revoked?.marker).toBe('@revoked')
    expect(revoked?.hosts).toEqual(['[sftp.example.com]:2022'])
    expect(knownHostLabel(revoked!)).toBe('[sftp.example.com]:2022')
  })

  it('skips comments, blanks and malformed lines', () => {
    const entries = parseKnownHosts(`
# comment

not a host line
host.example.com ssh-ed25519 AAAAC3Nza
host.example.com unknown-type AAAAC3Nza
`)
    expect(entries).toHaveLength(1)
    expect(parseKnownHostLine('')).toBeNull()
    expect(parseKnownHostLine('# x')).toBeNull()
  })
})

describe('parseScanTarget', () => {
  it('parses host, host:port, bracketed IPv6 and raw IPv6', () => {
    expect(parseScanTarget('example.com')).toEqual({ host: 'example.com', port: 22 })
    expect(parseScanTarget('example.com:2222')).toEqual({
      host: 'example.com',
      port: 2222
    })
    expect(parseScanTarget('[2001:db8::1]:2200')).toEqual({
      host: '2001:db8::1',
      port: 2200
    })
    expect(parseScanTarget('2001:db8::1')).toEqual({ host: '2001:db8::1', port: 22 })
  })

  it('rejects invalid hosts and ports', () => {
    expect(parseScanTarget('')).toBeNull()
    expect(parseScanTarget('-oProxyCommand=id')).toBeNull()
    expect(parseScanTarget('host with space')).toBeNull()
    expect(parseScanTarget('example.com:0')).toBeNull()
    expect(parseScanTarget('example.com:70000')).toBeNull()
    expect(parseScanTarget('example.com:abc')).toBeNull()
  })
})

describe('input validation', () => {
  it('validates hosts and users', () => {
    expect(validHostname('example.com')).toBe(true)
    expect(validHostname('10.0.0.1')).toBe(true)
    expect(validHostname('2001:db8::1')).toBe(true)
    expect(validHostname('bad host')).toBe(false)
    expect(validHostname('-oProxyCommand')).toBe(false)
    expect(validHostname('host;id')).toBe(false)

    expect(validUser('')).toBe(true)
    expect(validUser('deploy_user-1')).toBe(true)
    expect(validUser('-oProxyCommand')).toBe(false)
    expect(validUser('bad user')).toBe(false)
  })

  it('detects private key headers', () => {
    expect(isPrivateKeyText('-----BEGIN OPENSSH PRIVATE KEY-----\nabc')).toBe(true)
    expect(isPrivateKeyText('-----BEGIN RSA PRIVATE KEY-----\nabc')).toBe(true)
    expect(isPrivateKeyText('ssh-ed25519 AAAAC3Nza')).toBe(false)
    expect(isPrivateKeyText('')).toBe(false)
  })

  it('validates pasted public key lines', () => {
    expect(isPublicKeyText('ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI test@host')).toBe(true)
    expect(isPublicKeyText('ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQ==')).toBe(true)
    expect(isPublicKeyText('ecdsa-sha2-nistp256 AAAAE2VjZHNh')).toBe(true)
    expect(isPublicKeyText('not a key')).toBe(false)
    expect(isPublicKeyText('ssh-ed25519')).toBe(false)
    expect(isPublicKeyText('')).toBe(false)
  })
})
