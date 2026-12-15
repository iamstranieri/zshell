export const REMOTE_PROGRAMS = new Set([
  'ssh',
  'autossh',
  'mosh-client',
  'sftp',
  'ftp',
  'telnet'
])

function splitCommandLine(line: string): string[] {
  const tokens: string[] = []
  let current = ''
  let quote: string | null = null
  let escaping = false

  for (const char of String(line ?? '')) {
    if (escaping) {
      current += char
      escaping = false
      continue
    }
    if (char === '\\' && quote !== "'") {
      escaping = true
      continue
    }
    if (quote) {
      if (char === quote) quote = null
      else current += char
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (/\s/.test(char)) {
      if (current) {
        tokens.push(current)
        current = ''
      }
      continue
    }
    current += char
  }
  if (current) tokens.push(current)
  return tokens
}

function looksLikePath(value: string): boolean {
  if (!value.includes('/')) return false
  if (value.startsWith('-')) return false
  return value.startsWith('/') || value.startsWith('~/') || value.startsWith('./') || value.includes('/')
}

function isNumeric(value: string): boolean {
  return /^\d+$/.test(value)
}

export function parseRemoteLabel(program: string, commandLine: string): string {
  const tokens = splitCommandLine(commandLine)
  const args = tokens.length > 1 ? tokens.slice(1) : []
  if (args.length === 0) return program

  const positional: string[] = []
  let login = ''
  let skipNext = false
  let afterDashDash = false

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index]
    if (skipNext) {
      skipNext = false
      continue
    }
    if (afterDashDash) {
      positional.push(token)
      continue
    }
    if (token === '--') {
      afterDashDash = true
      continue
    }
    if (token.startsWith('-')) {
      if (token === '-l' && index + 1 < args.length) {
        login = args[index + 1]
        skipNext = true
        continue
      }
      if (token.startsWith('-l') && token.length > 2) {
        login = token.slice(2)
        continue
      }
      if (token === '-o' && index + 1 < args.length) {
        const option = args[index + 1]
        const userMatch = /^User=(.+)$/i.exec(option)
        if (userMatch) login = userMatch[1]
        skipNext = true
        continue
      }
      if (
        token === '-i' ||
        token === '-F' ||
        token === '-p' ||
        token === '-P' ||
        token === '-J' ||
        token === '-b' ||
        token === '-c' ||
        token === '-D' ||
        token === '-E' ||
        token === '-e' ||
        token === '-I' ||
        token === '-L' ||
        token === '-m' ||
        token === '-O' ||
        token === '-Q' ||
        token === '-R' ||
        token === '-S' ||
        token === '-W' ||
        token === '-w' ||
        token === '-B'
      ) {
        skipNext = true
        continue
      }
      continue
    }
    positional.push(token)
  }

  const useful = positional.filter(
    (token) => !looksLikePath(token) && !(program === 'mosh-client' && isNumeric(token))
  )
  const withUser = useful.find((token) => token.includes('@'))
  let target = ''
  if (withUser) {
    target = withUser
  } else if (program === 'mosh-client' || program === 'telnet') {
    target = useful[0] ?? ''
  } else {
    target = useful[useful.length - 1] ?? ''
  }

  if (!target) return program
  if (login && !target.includes('@')) return `${login}@${target}`.slice(0, 80)
  return target.slice(0, 80)
}
