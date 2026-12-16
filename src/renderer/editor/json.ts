import { lineColAt, makeIssue, type EditorIssue } from './issues'

export type JsonIssueLocation = {
  offset: number
  to: number
  line: number
  column: number
  message: string
}

type JsonSyntaxFailure = {
  from: number
  to: number
  message: string
}

type JsonParseResult = {
  error: JsonSyntaxFailure | null
  duplicates: Array<{ from: number; to: number; message: string }>
}

type JsoncStripResult = {
  text: string
  error?: { offset: number; message: string }
}

export function stripJsonc(content: string): JsoncStripResult {
  const out = content.split('')
  const length = content.length
  let index = 0

  while (index < length) {
    const char = content[index]

    if (char === '"') {
      index += 1
      while (index < length) {
        const next = content[index]
        if (next === '\\') {
          index += 2
          continue
        }
        index += 1
        if (next === '"') break
      }
      continue
    }

    if (char === '/' && content[index + 1] === '/') {
      while (index < length && content[index] !== '\n') {
        out[index] = ' '
        index += 1
      }
      continue
    }

    if (char === '/' && content[index + 1] === '*') {
      const start = index
      const close = content.indexOf('*/', index + 2)
      if (close < 0) {
        return { text: out.join(''), error: { offset: start, message: 'Unterminated block comment' } }
      }
      for (let cursor = index; cursor < close + 2; cursor += 1) {
        if (content[cursor] !== '\n') out[cursor] = ' '
      }
      index = close + 2
      continue
    }

    index += 1
  }

  let inString = false
  for (let cursor = 0; cursor < length; cursor += 1) {
    const char = content[cursor]
    if (inString) {
      if (char === '\\') {
        cursor += 1
      } else if (char === '"') {
        inString = false
      }
      continue
    }
    if (char === '"') {
      inString = true
      continue
    }
    if (out[cursor] !== ',') continue

    let look = cursor + 1
    while (look < length && /\s/.test(out[look])) look += 1
    if (look < length && (out[look] === '}' || out[look] === ']')) {
      out[cursor] = ' '
    }
  }

  return { text: out.join('') }
}

function parseJsonText(text: string): JsonParseResult {
  const length = text.length
  const duplicates: Array<{ from: number; to: number; message: string }> = []
  let index = 0

  const error = (from: number, to: number, message: string): never => {
    const start = Math.max(0, Math.min(length, from))
    const end = Math.max(start, Math.min(length, to))
    throw { from: start, to: end, message } satisfies JsonSyntaxFailure
  }

  const skipWhitespace = (): void => {
    while (index < length) {
      const char = text[index]
      if (char === ' ' || char === '\t' || char === '\n' || char === '\r') index += 1
      else break
    }
  }

  const tokenAt = (position: number): { token: string; length: number } => {
    const wordMatch = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(text.slice(position))
    if (wordMatch) return { token: wordMatch[0], length: wordMatch[0].length }
    const char = text[position] ?? ''
    return { token: char, length: Math.max(1, char.length) }
  }

  const parseString = (): string => {
    const start = index
    index += 1
    while (index < length) {
      const char = text[index]
      const code = text.charCodeAt(index)
      if (char === '"') {
        index += 1
        return text.slice(start, index)
      }
      if (char === '\\') {
        const escapeStart = index
        index += 1
        if (index >= length) error(start, start + 1, 'Unterminated string')
        const escape = text[index]
        if (escape === 'u') {
          for (let offset = 1; offset <= 4; offset += 1) {
            const next = text[index + offset] ?? ''
            if (!/^[0-9a-fA-F]$/.test(next)) {
              error(escapeStart, escapeStart + 2, 'Invalid Unicode escape sequence')
            }
          }
          index += 5
          continue
        }
        if ('"\\/bfnrt'.includes(escape)) {
          index += 1
          continue
        }
        error(escapeStart, index + 1, 'Invalid escape sequence in string')
      }
      if (code < 0x20) {
        if (char === '\n' || char === '\r') error(start, start + 1, 'Unterminated string')
        error(index, index + 1, 'Invalid control character in string')
      }
      index += 1
    }
    return error(start, start + 1, 'Unterminated string')
  }

  const parseNumber = (): void => {
    const start = index
    if (text[index] === '-') index += 1
    if (index >= length) error(start, start + 1, 'Invalid number')

    if (text[index] === '0') {
      index += 1
      if (index < length && /[0-9]/.test(text[index])) {
        error(index, index + 1, 'Invalid number: leading zeros are not allowed')
      }
    } else if (/[1-9]/.test(text[index])) {
      index += 1
      while (index < length && /[0-9]/.test(text[index])) index += 1
    } else {
      error(start, start + 1, 'Invalid number')
    }

    if (text[index] === '.') {
      const dotIndex = index
      index += 1
      if (index >= length || !/[0-9]/.test(text[index])) {
        error(dotIndex, Math.min(length, dotIndex + 1), 'Invalid number: expected digit after decimal point')
      }
      while (index < length && /[0-9]/.test(text[index])) index += 1
    }

    if (text[index] === 'e' || text[index] === 'E') {
      const exponentIndex = index
      index += 1
      if (text[index] === '+' || text[index] === '-') index += 1
      if (index >= length || !/[0-9]/.test(text[index])) {
        error(
          exponentIndex,
          Math.min(length, exponentIndex + 1),
          'Invalid number: expected digit in exponent'
        )
      }
      while (index < length && /[0-9]/.test(text[index])) index += 1
    }
  }

  const parseLiteral = (word: string): void => {
    if (text.startsWith(word, index)) {
      index += word.length
      return
    }
    const { token, length: tokenLength } = tokenAt(index)
    error(index, index + tokenLength, `Unexpected token ${JSON.stringify(token)}`)
  }

  const parseValue = (): void => {
    skipWhitespace()
    if (index >= length) error(index, index, 'Unexpected end of input')
    const char = text[index]
    if (char === '{') {
      parseObject()
      return
    }
    if (char === '[') {
      parseArray()
      return
    }
    if (char === '"') {
      parseString()
      return
    }
    if (char === "'") {
      error(index, index + 1, 'Strings must use double quotes in JSON')
    }
    if (char === '-' || (char >= '0' && char <= '9')) {
      parseNumber()
      return
    }
    if (char === 't') {
      parseLiteral('true')
      return
    }
    if (char === 'f') {
      parseLiteral('false')
      return
    }
    if (char === 'n') {
      parseLiteral('null')
      return
    }
    if (/[A-Za-z_$]/.test(char)) {
      const { token, length: tokenLength } = tokenAt(index)
      error(index, index + tokenLength, `Unexpected token ${JSON.stringify(token)}`)
    }
    error(index, index + 1, `Unexpected token ${JSON.stringify(char)}`)
  }

  const parseObject = (): void => {
    index += 1
    const seen = new Map<string, number>()
    skipWhitespace()
    if (text[index] === '}') {
      index += 1
      return
    }

    for (;;) {
      skipWhitespace()
      if (index >= length) error(index, index, 'Unexpected end of input')
      const char = text[index]
      if (char === "'") error(index, index + 1, 'Strings must use double quotes in JSON')
      if (char !== '"') {
        error(index, index + 1, 'Expected a double-quoted property name')
      }

      const keyStart = index
      const rawKey = parseString()
      const keyEnd = index
      let key = rawKey.slice(1, -1)
      try {
        key = JSON.parse(rawKey) as string
      } catch {
        key = rawKey.slice(1, -1)
      }
      const previous = seen.get(key)
      if (previous !== undefined) {
        duplicates.push({
          from: keyStart,
          to: keyEnd,
          message: `Duplicate key ${JSON.stringify(key)} (first defined on line ${lineColAt(text, previous).line})`
        })
      } else {
        seen.set(key, keyStart)
      }

      skipWhitespace()
      if (text[index] !== ':') {
        if (index >= length) error(index, index, 'Unexpected end of input, expected ":"')
        error(index, index + 1, 'Expected ":" after property name')
      }
      index += 1
      parseValue()
      skipWhitespace()
      if (index >= length) error(index, index, 'Unexpected end of input')

      const next = text[index]
      if (next === ',') {
        const commaIndex = index
        index += 1
        skipWhitespace()
        if (text[index] === '}') {
          error(commaIndex, commaIndex + 1, 'Trailing comma is not allowed in JSON')
        }
        continue
      }
      if (next === '}') {
        index += 1
        return
      }
      error(index, index + 1, 'Expected "," or "}" after property value')
    }
  }

  const parseArray = (): void => {
    index += 1
    skipWhitespace()
    if (text[index] === ']') {
      index += 1
      return
    }

    for (;;) {
      parseValue()
      skipWhitespace()
      if (index >= length) error(index, index, 'Unexpected end of input')
      const next = text[index]
      if (next === ',') {
        const commaIndex = index
        index += 1
        skipWhitespace()
        if (text[index] === ']') {
          error(commaIndex, commaIndex + 1, 'Trailing comma is not allowed in JSON')
        }
        continue
      }
      if (next === ']') {
        index += 1
        return
      }
      error(index, index + 1, 'Expected "," or "]" after array element')
    }
  }

  try {
    parseValue()
    skipWhitespace()
    if (index < length) {
      error(index, index + 1, 'Unexpected content after the JSON value')
    }
    return { error: null, duplicates }
  } catch (thrown) {
    if (
      thrown &&
      typeof thrown === 'object' &&
      'from' in thrown &&
      'to' in thrown &&
      'message' in thrown
    ) {
      return { error: thrown as JsonSyntaxFailure, duplicates: [] }
    }
    throw thrown
  }
}

function parseReported(
  content: string,
  jsonc: boolean
): { reported: string; stripError?: { offset: number; message: string } } {
  if (!jsonc) return { reported: content }
  const stripped = stripJsonc(content)
  if (stripped.error) return { reported: content, stripError: stripped.error }
  return { reported: stripped.text }
}

export function locateJsonError(
  content: string,
  jsonc = false
): JsonIssueLocation | null {
  const { reported, stripError } = parseReported(content, jsonc)
  if (stripError) {
    const location = lineColAt(content, stripError.offset)
    return {
      offset: stripError.offset,
      to: Math.min(content.length, stripError.offset + 2),
      line: location.line,
      column: location.column,
      message: stripError.message
    }
  }
  const parsed = parseJsonText(reported)
  if (!parsed.error) return null
  const from = Math.max(0, Math.min(content.length, parsed.error.from))
  const location = lineColAt(content, from)
  return {
    offset: from,
    to: Math.max(from, Math.min(content.length, parsed.error.to)),
    line: location.line,
    column: location.column,
    message: parsed.error.message
  }
}

export function diagnoseJson(content: string, jsonc = false): EditorIssue[] {
  const { reported, stripError } = parseReported(content, jsonc)
  if (stripError) {
    return [
      makeIssue(
        content,
        stripError.offset,
        Math.min(content.length, stripError.offset + 2),
        'error',
        stripError.message,
        'json'
      )
    ]
  }

  const parsed = parseJsonText(reported)
  if (parsed.error) {
    return [
      makeIssue(
        content,
        parsed.error.from,
        Math.max(parsed.error.from, parsed.error.to),
        'error',
        parsed.error.message,
        'json'
      )
    ]
  }

  return parsed.duplicates.map((duplicate) =>
    makeIssue(content, duplicate.from, duplicate.to, 'warning', duplicate.message, 'json')
  )
}

export function jsonErrorSummary(content: string, _error?: unknown): string {
  const located = locateJsonError(content, false)
  if (!located) return 'Invalid JSON'
  return `Line ${located.line}, column ${located.column}: ${located.message}`
}
