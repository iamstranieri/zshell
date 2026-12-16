export type IssueSeverity = 'error' | 'warning' | 'info'

export type EditorIssue = {
  from: number
  to: number
  severity: IssueSeverity
  message: string
  source: string
}

export type LineCol = {
  line: number
  column: number
}

export function lineColAt(content: string, offset: number): LineCol {
  const clamped = Math.max(0, Math.min(content.length, offset))
  let line = 1
  let lineStart = 0
  for (let index = 0; index < clamped; index += 1) {
    if (content.charCodeAt(index) === 10) {
      line += 1
      lineStart = index + 1
    }
  }
  return { line, column: clamped - lineStart + 1 }
}

export function lineEndAt(content: string, offset: number): number {
  const clamped = Math.max(0, Math.min(content.length, offset))
  const next = content.indexOf('\n', clamped)
  return next < 0 ? content.length : next
}

export function makeIssue(
  content: string,
  from: number,
  to: number,
  severity: IssueSeverity,
  message: string,
  source: string
): EditorIssue {
  const length = content.length
  const start = Math.max(0, Math.min(length, from))
  const end = Math.max(start, Math.min(length, to))
  return { from: start, to: end, severity, message, source }
}
