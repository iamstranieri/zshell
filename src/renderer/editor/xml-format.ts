type XmlNode =
  | { kind: 'text'; value: string }
  | { kind: 'raw'; value: string }
  | {
      kind: 'element'
      name: string
      open: string
      close: string
      selfClosing: boolean
      children: XmlNode[]
    }

type OpenElement = {
  name: string
  open: string
  children: XmlNode[]
}

function parseXml(content: string): XmlNode[] {
  const root: XmlNode[] = []
  const stack: OpenElement[] = []
  const current = (): XmlNode[] => (stack.length ? stack[stack.length - 1].children : root)
  let index = 0

  const pushText = (value: string): void => {
    if (value) current().push({ kind: 'text', value })
  }

  while (index < content.length) {
    const lt = content.indexOf('<', index)
    if (lt < 0) {
      pushText(content.slice(index))
      break
    }
    if (lt > index) pushText(content.slice(index, lt))

    if (content.startsWith('<!--', lt)) {
      const close = content.indexOf('-->', lt + 4)
      if (close < 0) throw new Error('Unterminated comment')
      current().push({ kind: 'raw', value: content.slice(lt, close + 3).trim() })
      index = close + 3
      continue
    }

    if (content.startsWith('<![CDATA[', lt)) {
      const close = content.indexOf(']]>', lt + 9)
      if (close < 0) throw new Error('Unterminated CDATA section')
      current().push({ kind: 'raw', value: content.slice(lt, close + 3).trim() })
      index = close + 3
      continue
    }

    if (content.startsWith('<?', lt)) {
      const close = content.indexOf('?>', lt + 2)
      if (close < 0) throw new Error('Unterminated processing instruction')
      current().push({ kind: 'raw', value: content.slice(lt, close + 2).trim() })
      index = close + 2
      continue
    }

    if (content.startsWith('<!', lt)) {
      let cursor = lt + 2
      let brackets = 0
      let quote = ''
      while (cursor < content.length) {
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
      if (cursor >= content.length) throw new Error('Unterminated declaration')
      current().push({ kind: 'raw', value: content.slice(lt, cursor + 1).trim() })
      index = cursor + 1
      continue
    }

    let cursor = lt + 1
    let quote = ''
    while (cursor < content.length) {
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
    if (cursor >= content.length) throw new Error('Unterminated tag')
    const tagText = content.slice(lt, cursor + 1)

    if (/^<\//.test(tagText)) {
      const nameMatch = tagText.match(/^<\/\s*([A-Za-z_][\w:.-]*)/)
      if (!nameMatch) throw new Error('Malformed closing tag')
      const name = nameMatch[1]
      const top = stack.pop()
      if (!top) throw new Error(`Unexpected closing tag </${name}>`)
      if (top.name !== name) throw new Error(`Mismatched closing tag </${name}>`)
      current().push({
        kind: 'element',
        name,
        open: top.open,
        close: tagText,
        selfClosing: false,
        children: top.children
      })
      index = cursor + 1
      continue
    }

    const openMatch = tagText.match(/^<\s*([A-Za-z_][\w:.-]*)/)
    if (!openMatch) {
      pushText(tagText)
      index = cursor + 1
      continue
    }

    const name = openMatch[1]
    const selfClosing = /\/\s*>$/.test(tagText)
    if (selfClosing) {
      current().push({ kind: 'element', name, open: tagText, close: '', selfClosing: true, children: [] })
    } else {
      stack.push({ name, open: tagText, children: [] })
    }
    index = cursor + 1
  }

  if (stack.length > 0) {
    throw new Error(`Unclosed tag <${stack[stack.length - 1].name}>`)
  }
  return root
}

function inlineNode(node: XmlNode): string {
  if (node.kind === 'text') return node.value
  if (node.kind === 'raw') return node.value
  if (node.selfClosing) return node.open
  return `${node.open}${node.children.map(inlineNode).join('')}${node.close}`
}

function renderNode(node: XmlNode, depth: number, unit: string): string[] {
  const pad = unit.repeat(depth)

  if (node.kind === 'text') {
    const value = node.value.trim()
    return value ? [pad + value] : []
  }
  if (node.kind === 'raw') {
    return [pad + node.value]
  }
  if (node.selfClosing) {
    return [pad + node.open]
  }

  const meaningful = node.children.filter(
    (child) => !(child.kind === 'text' && child.value.trim() === '')
  )
  if (meaningful.length === 0) {
    return [pad + node.open + node.close]
  }

  const hasText = meaningful.some((child) => child.kind === 'text')
  const hasMarkup = meaningful.some((child) => child.kind !== 'text')

  if (hasText && !hasMarkup) {
    const text = meaningful
      .map((child) => (child.kind === 'text' ? child.value : ''))
      .join('')
      .trim()
    return [pad + node.open + text + node.close]
  }

  if (hasText && hasMarkup) {
    const inner = meaningful.map(inlineNode).join('').trim()
    return [pad + node.open + inner + node.close]
  }

  const lines = [pad + node.open]
  for (const child of meaningful) {
    lines.push(...renderNode(child, depth + 1, unit))
  }
  lines.push(pad + node.close)
  return lines
}

export function formatXml(content: string, tabWidth: number): string {
  const nodes = parseXml(content)
  const unit = ' '.repeat(tabWidth)
  const lines: string[] = []
  for (const node of nodes) {
    lines.push(...renderNode(node, 0, unit))
  }
  const rendered = lines.join('\n').trimEnd()
  return rendered ? `${rendered}\n` : content
}
