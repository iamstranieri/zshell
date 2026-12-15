import { describe, expect, it } from 'vitest'
import { parseRemoteLabel, REMOTE_PROGRAMS } from './remote-label'

describe('remote tab labels', () => {
  it('recognizes remote session programs', () => {
    for (const program of ['ssh', 'autossh', 'mosh-client', 'sftp', 'ftp', 'telnet']) {
      expect(REMOTE_PROGRAMS.has(program)).toBe(true)
    }
    expect(REMOTE_PROGRAMS.has('zsh')).toBe(false)
  })

  it('extracts the ssh target from common invocations', () => {
    expect(parseRemoteLabel('ssh', 'ssh root@hosting.saganaki.it')).toBe(
      'root@hosting.saganaki.it'
    )
    expect(
      parseRemoteLabel(
        'ssh',
        "ssh -p 2222 -i '/Users/me/My Keys/id' -o IdentitiesOnly=yes deploy@example.com"
      )
    ).toBe('deploy@example.com')
    expect(parseRemoteLabel('ssh', 'ssh -l root example.com')).toBe('root@example.com')
  })

  it('handles unquoted key paths with spaces before the target', () => {
    expect(
      parseRemoteLabel(
        'ssh',
        'ssh -i /Users/me/Library/Application Support/ZShell/vault/keys/deploy_abc12 root@example.com'
      )
    ).toBe('root@example.com')
    expect(
      parseRemoteLabel(
        'ssh',
        'ssh -i /Users/me/Library/Application Support/ZShell/vault/keys/deploy_abc12 example.com'
      )
    ).toBe('example.com')
  })

  it('labels mosh, sftp and telnet targets', () => {
    expect(parseRemoteLabel('mosh-client', 'mosh-client example.com 60001')).toBe('example.com')
    expect(parseRemoteLabel('sftp', 'sftp -P 2222 deploy@example.com')).toBe('deploy@example.com')
    expect(parseRemoteLabel('telnet', 'telnet example.com')).toBe('example.com')
    expect(parseRemoteLabel('ssh', 'ssh')).toBe('ssh')
  })
})
