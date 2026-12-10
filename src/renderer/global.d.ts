import type { ZShellApi } from '../shared/types'

declare global {
  interface Window {
    zshell: ZShellApi
  }
}

export {}
