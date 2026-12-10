export type GitFileStatus = {
  code: string
  path: string
  original?: string
}

export type GitStatus = {
  branch: string
  upstream: string | null
  ahead: number
  behind: number
  files: GitFileStatus[]
}

export type GitTreeNode = {
  name: string
  path: string
  dir: boolean
  status?: GitFileStatus
  children: GitTreeNode[]
}

export type GitTreeRow = {
  node: GitTreeNode
  depth: number
}

function unquotePath(value: string): string {
  if (!value.startsWith('"') || !value.endsWith('"')) return value
  return value
    .slice(1, -1)
    .replace(/\\(\\|"|t|n|r|a|b|f|v|[0-7]{1,3})/g, (_match, code: string) => {
      switch (code) {
        case 't':
          return '\t'
        case 'n':
          return '\n'
        case 'r':
          return '\r'
        case 'a':
          return '\x07'
        case 'b':
          return '\b'
        case 'f':
          return '\f'
        case 'v':
          return '\v'
        default:
          if (/^[0-7]{1,3}$/.test(code)) return String.fromCharCode(parseInt(code, 8))
          return code
      }
    })
}

function splitRename(raw: string): { path: string; original?: string } {
  if (raw.startsWith('"')) {
    let escaped = false
    let end = -1
    for (let index = 1; index < raw.length; index += 1) {
      const char = raw[index]
      if (escaped) {
        escaped = false
        continue
      }
      if (char === '\\') {
        escaped = true
        continue
      }
      if (char === '"') {
        end = index
        break
      }
    }
    if (end > 0) {
      const rest = raw.slice(end + 1)
      if (rest.startsWith(' -> ')) {
        return {
          original: unquotePath(raw.slice(0, end + 1)),
          path: unquotePath(rest.slice(4))
        }
      }
    }
    return { path: unquotePath(raw) }
  }

  const arrow = raw.indexOf(' -> ')
  if (arrow < 0) return { path: raw }
  return {
    original: unquotePath(raw.slice(0, arrow)),
    path: unquotePath(raw.slice(arrow + 4))
  }
}

export function parseGitStatus(output: string): GitStatus {
  const lines = String(output ?? '').split(/\r?\n/)
  const header = lines.find((line) => line.startsWith('## ')) ?? ''
  const body = lines.filter((line) => line.length > 0 && !line.startsWith('## '))

  const head = header.replace(/^##\s*/, '')
  const bracket = /\[([^\]]*)\]/.exec(head)
  const sync = bracket?.[1] ?? ''
  const ahead = Number(/ahead (\d+)/.exec(sync)?.[1] ?? 0)
  const behind = Number(/behind (\d+)/.exec(sync)?.[1] ?? 0)

  const withoutSync = head.replace(/\s*\[[^\]]*\]\s*$/, '')
  const dots = withoutSync.indexOf('...')
  const branch = (dots >= 0 ? withoutSync.slice(0, dots) : withoutSync).trim() || '--'
  const upstream = dots >= 0 ? withoutSync.slice(dots + 3).trim() || null : null

  const files: GitFileStatus[] = []
  for (const line of body) {
    if (line.length < 4) continue
    const code = line.slice(0, 2)
    const parsed = splitRename(line.slice(3))
    if (!parsed.path) continue
    files.push({ code, path: parsed.path, original: parsed.original })
  }

  return { branch, upstream, ahead, behind, files }
}

function sortNodes(nodes: GitTreeNode[]): void {
  nodes.sort((a, b) => {
    if (a.dir !== b.dir) return a.dir ? -1 : 1
    return a.name.localeCompare(b.name)
  })
  for (const node of nodes) sortNodes(node.children)
}

export function buildGitTree(files: GitFileStatus[]): GitTreeNode {
  const root: GitTreeNode = { name: '', path: '', dir: true, children: [] }

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean)
    let node = root
    parts.forEach((part, index) => {
      const leaf = index === parts.length - 1
      let child = node.children.find((entry) => entry.name === part && entry.dir !== leaf)
      if (!child) {
        child = {
          name: part,
          path: parts.slice(0, index + 1).join('/'),
          dir: !leaf,
          children: []
        }
        node.children.push(child)
      }
      if (leaf) child.status = file
      node = child
    })
  }

  sortNodes(root.children)
  return root
}

export function flattenGitTree(root: GitTreeNode, limit = 40): { rows: GitTreeRow[]; hidden: number } {
  const all: GitTreeRow[] = []
  const walk = (node: GitTreeNode, depth: number): void => {
    for (const child of node.children) {
      all.push({ node: child, depth })
      if (child.dir) walk(child, depth + 1)
    }
  }
  walk(root, 0)
  const rows = all.slice(0, Math.max(1, limit))
  return { rows, hidden: Math.max(0, all.length - rows.length) }
}

export function statusMark(status?: GitFileStatus): string {
  if (!status) return ''
  if (status.code === '??') return '?'
  if (status.code === '!!') return '!'
  const mark = status.code[0] !== ' ' ? status.code[0] : status.code[1]
  return mark === ' ' ? '?' : mark
}

export function statusTone(
  status?: GitFileStatus
): 'ok' | 'warn' | 'danger' | 'accent' | 'dim' {
  if (!status) return 'dim'
  if (status.code === '??') return 'dim'
  if (status.code.includes('D') || status.code.includes('U')) return 'danger'
  if (status.code.includes('A')) return 'ok'
  if (status.code.includes('R') || status.code.includes('C')) return 'accent'
  return 'warn'
}
