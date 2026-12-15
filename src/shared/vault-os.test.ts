import { describe, expect, it } from 'vitest'
import {
  createVaultOsDetector,
  detectOsFromText,
  normalizeVaultOs,
  parseOsProbeOutput,
  stripTerminalAnsi,
  vaultOsLabel
} from './vault-os'

describe('vault OS normalization', () => {
  it('normalizes known ids and aliases', () => {
    expect(normalizeVaultOs('Debian')).toBe('debian')
    expect(normalizeVaultOs('rocky')).toBe('redhat')
    expect(normalizeVaultOs('opensuse-leap')).toBe('suse')
    expect(normalizeVaultOs('darwin')).toBe('macos')
    expect(normalizeVaultOs('something-else')).toBeNull()
    expect(vaultOsLabel('freebsd')).toBe('FreeBSD')
  })

  it('strips ANSI sequences from terminal output', () => {
    expect(stripTerminalAnsi('\u001b[32mDebian GNU/Linux\u001b[0m')).toBe('Debian GNU/Linux')
    expect(stripTerminalAnsi('\u001b]0;title\u0007hello')).toBe('hello')
  })
})

describe('OS probe parsing', () => {
  it('reads Debian os-release output', () => {
    const parsed = parseOsProbeOutput(`
PRETTY_NAME="Debian GNU/Linux 12 (bookworm)"
NAME="Debian GNU/Linux"
ID=debian
ID_LIKE=debian
VERSION_ID="12"
Linux
Linux 6.1.0-18-amd64
`)
    expect(parsed).toMatchObject({ os: 'debian', label: 'Debian GNU/Linux 12 (bookworm)' })
  })

  it('maps ID_LIKE distros to a supported family', () => {
    expect(
      parseOsProbeOutput(`
NAME="Linux Mint"
ID=linuxmint
ID_LIKE="ubuntu debian"
PRETTY_NAME="Linux Mint 22"
Linux
`)
    ).toMatchObject({ os: 'ubuntu', label: 'Linux Mint 22' })

    expect(
      parseOsProbeOutput(`
NAME="Rocky Linux"
ID="rocky"
ID_LIKE="rhel centos fedora"
PRETTY_NAME="Rocky Linux 9.4 (Blue Onyx)"
Linux
`)
    ).toMatchObject({ os: 'redhat', label: 'Rocky Linux 9.4 (Blue Onyx)' })
  })

  it('detects macOS, BSD and generic Linux from uname and sw_vers output', () => {
    expect(
      parseOsProbeOutput('ProductName:\tmacOS\nProductVersion:\t15.5\nBuildVersion:\t24F74')
    ).toMatchObject({ os: 'macos', label: 'macOS 15.5' })
    expect(parseOsProbeOutput('Darwin\nDarwin 24.5.0')).toMatchObject({ os: 'macos' })
    expect(parseOsProbeOutput('FreeBSD\nFreeBSD 14.1-RELEASE')).toMatchObject({
      os: 'freebsd'
    })
    expect(parseOsProbeOutput('Linux\nLinux 6.8.0-generic')).toMatchObject({
      os: 'linux',
      label: 'Linux'
    })
    expect(parseOsProbeOutput('OpenBSD\nOpenBSD 7.5')).toMatchObject({ os: 'openbsd' })
    expect(parseOsProbeOutput('NetBSD\nNetBSD 10.0')).toMatchObject({ os: 'netbsd' })
  })

  it('returns null when output has no recognizable system', () => {
    expect(parseOsProbeOutput('')).toBeNull()
    expect(parseOsProbeOutput('permission denied')).toBeNull()
  })
})

describe('terminal banner detection', () => {
  it('detects Debian from the login banner', () => {
    expect(
      detectOsFromText(`
Linux eu-1.app.11metrics.ai 6.12.118+deb13-amd64 #1 SMP PREEMPT_DYNAMIC Debian 6.12.118-1 x86_64

The programs included with the Debian GNU/Linux system are free software;
`)
    ).toMatchObject({ os: 'debian', label: 'Debian' })
  })

  it('detects other distro banners with ANSI codes', () => {
    expect(detectOsFromText('\u001b[1mWelcome to Alpine Linux 3.20\u001b[0m')).toMatchObject({
      os: 'alpine'
    })
    expect(detectOsFromText('Welcome to Ubuntu 22.04.3 LTS (GNU/Linux 6.2 x86_64)')).toMatchObject({
      os: 'ubuntu'
    })
    expect(detectOsFromText('Rocky Linux 9.4')).toMatchObject({ os: 'redhat' })
    expect(detectOsFromText('FreeBSD 14.1-RELEASE')).toMatchObject({ os: 'freebsd' })
  })

  it('returns null for a plain local prompt', () => {
    expect(detectOsFromText('iamstranieri@MacBookAir ~ % ssh debian@host')).toBeNull()
  })
})

describe('ssh login output detector', () => {
  it('ignores the echoed local ssh command before the remote banner', () => {
    const detector = createVaultOsDetector()
    expect(detector.feed('marco@MacBook ~ % ssh ubuntu@ubuntu-prod\r\n')).toBeNull()
    expect(detector.feed('Welcome to Ubuntu 22.04.3 LTS (GNU/Linux 6.2 x86_64)')).toMatchObject({
      os: 'ubuntu',
      label: 'Ubuntu'
    })
  })

  it('waits for the echoed command line before parsing output', () => {
    const detector = createVaultOsDetector()
    expect(detector.feed('ssh debian@eu-1-app.11metrics-ai')).toBeNull()
    expect(detector.feed('\r\nLinux eu-1-app 6.12.118+deb13-amd64 #1 SMP Debian 6.12.118-1 x86_64\r\n')).toMatchObject({
      os: 'debian',
      label: 'Debian'
    })
  })

  it('detects banners split across output chunks', () => {
    const detector = createVaultOsDetector()
    expect(detector.feed('~ % ssh root@host\r\n\u001b[1mWelcome to Al')).toBeNull()
    expect(detector.feed('pine Linux 3.20\u001b[0m\r\n')).toMatchObject({ os: 'alpine' })
  })

  it('detects /etc/os-release and sw_vers output from a remote shell', () => {
    const releaseDetector = createVaultOsDetector()
    expect(releaseDetector.feed('ssh debian@host\r\n')).toBeNull()
    expect(releaseDetector.feed('PRETTY_NAME="Debian GNU/Linux 12 (bookworm)"\r\nID=debian\r\n')).toMatchObject({
      os: 'debian',
      label: 'Debian GNU/Linux 12 (bookworm)'
    })

    const macDetector = createVaultOsDetector()
    expect(macDetector.feed('ssh user@mac\r\n')).toBeNull()
    expect(macDetector.feed('ProductName:\tmacOS\r\nProductVersion:\t15.5\r\n')).toMatchObject({
      os: 'macos',
      label: 'macOS 15.5'
    })
  })

  it('does not guess an OS from local or remote prompts alone', () => {
    const localDetector = createVaultOsDetector()
    expect(localDetector.feed('marco@ubuntu-laptop ~ % ssh deploy@server\r\n')).toBeNull()
    expect(localDetector.feed('deploy@server password: ')).toBeNull()
    expect(localDetector.feed('Permission denied (publickey).\r\n')).toBeNull()

    const remoteDetector = createVaultOsDetector()
    expect(remoteDetector.feed('~ % ssh deploy@ubuntu-prod\r\n')).toBeNull()
    expect(remoteDetector.feed('deploy@ubuntu-prod:~$ ')).toBeNull()
  })
})
