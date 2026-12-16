import type { EditorState } from '@codemirror/state'
import { syntaxTree } from '@codemirror/language'
import type { EditorLanguage } from '../../shared/editor-languages'
import { diagnoseJson } from './json'
import { lineEndAt, makeIssue, type EditorIssue } from './issues'

const MAX_ISSUES = 100
const MAX_SYNTAX_ISSUES = 40

function maskRange(chars: string[], from: number, to: number): void {
  for (let index = from; index < to && index < chars.length; index += 1) {
    if (chars[index] !== '\n') chars[index] = ' '
  }
}

export function markdownIssues(content: string): EditorIssue[] {
  const issues: EditorIssue[] = []
  const chars = content.split('')
  const lines = content.split('\n')
  let offset = 0
  let openFence: { char: string; length: number; offset: number } | null = null

  for (const line of lines) {
    const lineOffset = offset
    offset += line.length + 1
    if (!openFence) {
      const match = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
      if (match) {
        openFence = { char: match[1][0], length: match[1].length, offset: lineOffset }
        maskRange(chars, lineOffset, lineOffset + line.length)
      }
    } else {
      const close = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/)
      maskRange(chars, lineOffset, lineOffset + line.length)
      if (close && close[1][0] === openFence.char && close[1].length >= openFence.length) {
        openFence = null
      }
    }
  }

  if (openFence) {
    const end = lineEndAt(content, openFence.offset)
    issues.push(
      makeIssue(
        content,
        openFence.offset,
        Math.max(openFence.offset + 1, Math.min(end, openFence.offset + 3)),
        'error',
        'Unclosed code fence',
        'markdown'
      )
    )
  }

  const masked = chars
    .join('')
    .replace(/(`+)([^`\n]*?)\1(?!`)/g, (match) => ' '.repeat(match.length))

  const headingPattern = /^(#{1,6})([^#\s].*)$/gm
  let match: RegExpExecArray | null
  while ((match = headingPattern.exec(masked))) {
    const from = match.index
    issues.push(
      makeIssue(
        content,
        from,
        Math.min(content.length, from + match[1].length + 1),
        'warning',
        'Add a space after the heading marker',
        'markdown'
      )
    )
  }

  const emptyLinkPattern = /!?\[[^\]]*\]\(\s*\)/g
  while ((match = emptyLinkPattern.exec(masked))) {
    issues.push(
      makeIssue(
        content,
        match.index,
        match.index + match[0].length,
        'warning',
        'Link is missing a URL',
        'markdown'
      )
    )
  }

  const normalizeLabel = (value: string): string =>
    value.trim().replace(/\s+/g, ' ').toLowerCase()

  const definitions = new Set<string>()
  const definitionPattern = /^ {0,3}\[([^\]]+)\]:\s*\S+/gm
  while ((match = definitionPattern.exec(masked))) {
    definitions.add(normalizeLabel(match[1]))
  }

  const referencePattern = /\[([^\]]+)\]\[([^\]]*)\]/g
  while ((match = referencePattern.exec(masked))) {
    const label = normalizeLabel(match[2] || match[1])
    if (!label || definitions.has(label)) continue
    issues.push(
      makeIssue(
        content,
        match.index,
        match.index + match[0].length,
        'warning',
        `Undefined reference link "${label}"`,
        'markdown'
      )
    )
  }

  return issues.sort((a, b) => a.from - b.from)
}

function maskStyles(content: string, lineComments: boolean): { masked: string; issues: EditorIssue[] } {
  const chars = content.split('')
  const issues: EditorIssue[] = []
  const length = content.length
  let index = 0

  while (index < length) {
    const char = content[index]
    const next = content[index + 1]

    if (char === '/' && next === '*') {
      const close = content.indexOf('*/', index + 2)
      if (close < 0) {
        issues.push(
          makeIssue(content, index, Math.min(length, index + 2), 'error', 'Unterminated comment', 'css')
        )
        maskRange(chars, index, length)
        break
      }
      maskRange(chars, index, close + 2)
      index = close + 2
      continue
    }

    if (
      lineComments &&
      char === '/' &&
      next === '/' &&
      (index === 0 || /[\s;{},)]/.test(content[index - 1]))
    ) {
      const end = lineEndAt(content, index)
      maskRange(chars, index, end)
      index = end
      continue
    }

    if (char === '"' || char === "'") {
      const quote = char
      let cursor = index + 1
      let closed = false
      while (cursor < length) {
        const current = content[cursor]
        if (current === '\\') {
          cursor += 2
          continue
        }
        if (current === '\n') break
        cursor += 1
        if (current === quote) {
          closed = true
          break
        }
      }
      maskRange(chars, index + 1, closed ? cursor - 1 : cursor)
      index = cursor
      continue
    }

    index += 1
  }

  return { masked: chars.join(''), issues }
}

export function cssIssues(content: string, lineComments = false): EditorIssue[] {
  const { masked, issues } = maskStyles(content, lineComments)
  const pattern = /(^|[;{]\s*)(--[A-Za-z0-9_-]+|-?[A-Za-z_][\w-]*)\s*:\s*(?=;|})/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(masked))) {
    const from = match.index + match[1].length
    const to = from + match[2].length
    issues.push(
      makeIssue(content, from, to, 'error', `Missing value for "${match[2]}"`, 'css')
    )
  }
  return issues.sort((a, b) => a.from - b.from)
}

export function xmlIssues(content: string): EditorIssue[] {
  const issues: EditorIssue[] = []
  const stack: Array<{ name: string; from: number; to: number }> = []
  const length = content.length
  let index = 0

  while (index < length) {
    const lt = content.indexOf('<', index)
    if (lt < 0) break

    if (content.startsWith('<!--', lt)) {
      const close = content.indexOf('-->', lt + 4)
      if (close < 0) {
        issues.push(
          makeIssue(content, lt, Math.min(length, lt + 4), 'error', 'Unterminated comment', 'xml')
        )
        break
      }
      index = close + 3
      continue
    }

    if (content.startsWith('<![CDATA[', lt)) {
      const close = content.indexOf(']]>', lt + 9)
      if (close < 0) {
        issues.push(
          makeIssue(
            content,
            lt,
            Math.min(length, lt + 9),
            'error',
            'Unterminated CDATA section',
            'xml'
          )
        )
        break
      }
      index = close + 3
      continue
    }

    if (content.startsWith('<?', lt)) {
      const close = content.indexOf('?>', lt + 2)
      if (close < 0) {
        issues.push(
          makeIssue(
            content,
            lt,
            Math.min(length, lt + 2),
            'error',
            'Unterminated processing instruction',
            'xml'
          )
        )
        break
      }
      index = close + 2
      continue
    }

    if (content.startsWith('<!', lt)) {
      let cursor = lt + 2
      let brackets = 0
      let quote = ''
      while (cursor < length) {
        const char = content[cursor]
        if (quote) {
          if (char === quote) quote = ''
        } else if (char === '"' || char === "'") {
          quote = char
        } else if (char === '[') {
          brackets += 1
        } else if (char === ']') {
          brackets = Math.max(0, brackets - 1)
        } else if (char === '>' && brackets === 0) {
          break
        }
        cursor += 1
      }
      if (cursor >= length) {
        issues.push(
          makeIssue(content, lt, Math.min(length, lt + 2), 'error', 'Unterminated declaration', 'xml')
        )
        break
      }
      index = cursor + 1
      continue
    }

    const closing = content[lt + 1] === '/'
    const nameStart = lt + (closing ? 2 : 1)
    if (!/[A-Za-z_]/.test(content[nameStart] ?? '')) {
      index = lt + 1
      continue
    }
    let nameEnd = nameStart
    while (nameEnd < length && /[A-Za-z0-9_.:-]/.test(content[nameEnd])) nameEnd += 1
    const name = content.slice(nameStart, nameEnd)

    let cursor = nameEnd
    let quote = ''
    while (cursor < length) {
      const char = content[cursor]
      if (quote) {
        if (char === quote) quote = ''
      } else if (char === '"' || char === "'") {
        quote = char
      } else if (char === '>') {
        break
      }
      cursor += 1
    }
    if (cursor >= length) {
      issues.push(
        makeIssue(
          content,
          lt,
          Math.min(length, nameEnd + 1),
          'error',
          `Unterminated tag <${closing ? '/' : ''}${name}>`,
          'xml'
        )
      )
      break
    }

    const tagEnd = cursor + 1
    if (closing) {
      const top = stack[stack.length - 1]
      if (!top) {
        issues.push(
          makeIssue(
            content,
            lt,
            Math.min(tagEnd, nameEnd + 1),
            'error',
            `Unexpected closing tag </${name}>`,
            'xml'
          )
        )
      } else if (top.name !== name) {
        issues.push(
          makeIssue(
            content,
            lt,
            Math.min(tagEnd, nameEnd + 1),
            'error',
            `Mismatched closing tag </${name}>, expected </${top.name}>`,
            'xml'
          )
        )
        let matchIndex = -1
        for (let cursorIndex = stack.length - 2; cursorIndex >= 0; cursorIndex -= 1) {
          if (stack[cursorIndex].name === name) {
            matchIndex = cursorIndex
            break
          }
        }
        if (matchIndex >= 0) stack.length = matchIndex
        else stack.pop()
      } else {
        stack.pop()
      }
    } else {
      const selfClosing = content[cursor - 1] === '/'
      if (!selfClosing) {
        stack.push({ name, from: lt, to: Math.min(tagEnd, nameEnd + 1) })
      }
    }
    index = tagEnd
  }

  for (let cursorIndex = stack.length - 1; cursorIndex >= 0; cursorIndex -= 1) {
    const entry = stack[cursorIndex]
    issues.push(
      makeIssue(content, entry.from, entry.to, 'error', `Unclosed tag <${entry.name}>`, 'xml')
    )
  }

  return issues.sort((a, b) => a.from - b.from)
}

function describeUnexpectedToken(content: string, offset: number): string {
  if (offset >= content.length) return 'Unexpected end of input'
  const rest = content.slice(offset)
  const token = rest.match(/^[^\s]{1,16}/)
  if (token) return `Unexpected "${token[0]}"`
  const afterSpace = rest.match(/^\s+(\S{1,16})/)
  if (afterSpace) return `Unexpected "${afterSpace[1]}"`
  return 'Unexpected end of input'
}

export function syntaxIssues(state: EditorState): EditorIssue[] {
  const doc = state.doc
  const content = doc.toString()
  const tree = syntaxTree(state)
  const issues: EditorIssue[] = []
  const seen = new Set<number>()

  tree.iterate({
    enter(node) {
      if (issues.length >= MAX_SYNTAX_ISSUES) return false
      if (!node.type.isError) return
      if (seen.has(node.from)) return
      seen.add(node.from)

      const at = Math.min(node.from, content.length)
      const line = doc.lineAt(at)
      let from = at
      let to = Math.min(node.to, line.to, content.length)

      if (to <= from) {
        if (from >= content.length) {
          from = Math.max(line.from, content.length - 1)
          to = content.length
        } else if (from < line.to) {
          to = from + 1
        } else {
          from = Math.max(line.from, at - 1)
          to = at
        }
      }

      issues.push(
        makeIssue(
          content,
          from,
          Math.max(from, to),
          'error',
          `Syntax error: ${describeUnexpectedToken(content, at)}`,
          'syntax'
        )
      )
      return
    }
  })

  return issues
}

function dedupeIssues(issues: EditorIssue[]): EditorIssue[] {
  const seen = new Set<string>()
  const result: EditorIssue[] = []
  for (const issue of issues) {
    const key = `${issue.source}:${issue.severity}:${issue.from}:${issue.message}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(issue)
    if (result.length >= MAX_ISSUES) break
  }
  return result
}

export function collectIssues(state: EditorState, language: EditorLanguage): EditorIssue[] {
  const content = state.doc.toString()
  let issues: EditorIssue[]

  switch (language.id) {
    case 'json':
      issues = diagnoseJson(content, false)
      break
    case 'jsonc':
      issues = diagnoseJson(content, true)
      break
    case 'markdown':
      issues = [...syntaxIssues(state), ...markdownIssues(content)]
      break
    case 'css':
      issues = [...cssIssues(content, false), ...syntaxIssues(state)]
      break
    case 'scss':
    case 'less':
      issues = [...cssIssues(content, true), ...syntaxIssues(state)]
      break
    case 'xml':
      issues = [...xmlIssues(content), ...syntaxIssues(state)]
      break
    case 'text':
    case 'shell':
    case 'dockerfile':
    case 'toml':
    case 'ini':
    case 'env':
    case 'nginx':
    case 'http':
      issues = []
      break
    default:
      issues = syntaxIssues(state)
      break
  }

  return dedupeIssues(issues)
}
