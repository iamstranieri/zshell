import { describe, expect, it } from 'vitest'
import { compareVersions, isNewerVersion, updateCommand } from './update'

describe('version comparison', () => {
  it('orders patch and minor releases', () => {
    expect(compareVersions('0.3.1', '0.3.0')).toBe(1)
    expect(compareVersions('0.3.0', '0.3.1')).toBe(-1)
    expect(compareVersions('0.10.0', '0.9.9')).toBe(1)
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0)
  })

  it('treats a release as newer than its prerelease', () => {
    expect(compareVersions('1.0.0', '1.0.0-beta.2')).toBe(1)
    expect(compareVersions('1.0.0-beta.2', '1.0.0')).toBe(-1)
  })

  it('guards non-version input', () => {
    expect(compareVersions('not-a-version', '1.0.0')).toBe(0)
    expect(isNewerVersion('v0.4.0', '0.3.0')).toBe(true)
  })
})

describe('update commands', () => {
  it('maps install channels to commands', () => {
    expect(updateCommand('npm')).toBe('npm install -g @11metrics/zshell@latest')
    expect(updateCommand('homebrew')).toBe('brew upgrade --cask iamstranieri/zshell/zshell')
    expect(updateCommand('dmg')).toBeNull()
    expect(updateCommand('dev')).toBeNull()
  })
})
