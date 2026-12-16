import type { EditCommand } from '../shared/types'

export type EditTarget = {
  root: HTMLElement
  copy: () => string | null
  cut?: () => string | null
  paste: (text: string) => void
  selectAll: () => void
  undo?: () => void
  redo?: () => void
  deleteSelection?: () => void
}

const targets = new Set<EditTarget>()

export function registerEditTarget(target: EditTarget): () => void {
  targets.add(target)
  return () => {
    targets.delete(target)
  }
}

function activeTarget(active: Element | null): EditTarget | null {
  if (!active) return null
  for (const target of targets) {
    if (target.root.isConnected && target.root.contains(active)) return target
  }
  return null
}

type TextField = HTMLInputElement | HTMLTextAreaElement

function textField(active: Element | null): TextField | null {
  if (active instanceof HTMLTextAreaElement) return active
  if (active instanceof HTMLInputElement) {
    const nonText = ['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']
    if (!nonText.includes(active.type)) return active
  }
  return null
}

function fieldSupportsSelection(field: TextField): boolean {
  if (field instanceof HTMLTextAreaElement) return true
  return !['number'].includes(field.type)
}

function selectedText(field: TextField): string {
  if (!fieldSupportsSelection(field)) return ''
  const start = field.selectionStart ?? 0
  const end = field.selectionEnd ?? 0
  if (end <= start) return ''
  return field.value.slice(start, end)
}

function replaceFieldSelection(field: TextField, text: string): void {
  if (!fieldSupportsSelection(field)) {
    field.focus()
    if (text) document.execCommand('insertText', false, text)
    return
  }
  const start = field.selectionStart ?? field.value.length
  const end = field.selectionEnd ?? field.value.length
  const next = field.value.slice(0, start) + text + field.value.slice(end)
  const proto =
    field instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (setter) setter.call(field, next)
  else field.value = next
  field.dispatchEvent(new Event('input', { bubbles: true }))
  const caret = start + text.length
  try {
    field.setSelectionRange(caret, caret)
  } catch {
    // Some input types do not expose a selection range.
  }
  window.requestAnimationFrame(() => {
    try {
      if (document.activeElement === field) field.setSelectionRange(caret, caret)
    } catch {
      // Field may have unmounted.
    }
  })
}

export function handleEditCommand(command: EditCommand): void {
  const active = document.activeElement
  const target = activeTarget(active)
  if (target) {
    if (command === 'copy') {
      const text = target.copy()
      if (text) void window.zshell.app.clipboardWrite(text)
      return
    }
    if (command === 'cut') {
      if (target.cut) {
        const text = target.cut()
        if (text) void window.zshell.app.clipboardWrite(text)
      }
      return
    }
    if (command === 'paste' || command === 'pasteAndMatchStyle') {
      void window.zshell.app.clipboardRead().then((text) => {
        if (text) target.paste(text)
      })
      return
    }
    if (command === 'selectAll') {
      target.selectAll()
      return
    }
    if (command === 'undo') {
      target.undo?.()
      return
    }
    if (command === 'redo') {
      target.redo?.()
      return
    }
    if (command === 'delete') {
      target.deleteSelection?.()
      return
    }
    return
  }

  const field = textField(active)
  if (field) {
    if (command === 'selectAll') {
      field.select()
      return
    }
    if (command === 'copy' || command === 'cut') {
      const text = selectedText(field)
      if (text) {
        void window.zshell.app.clipboardWrite(text)
        if (command === 'cut') replaceFieldSelection(field, '')
        return
      }
    }
    if (command === 'paste' || command === 'pasteAndMatchStyle') {
      void window.zshell.app.clipboardRead().then((text) => {
        if (text) replaceFieldSelection(field, text)
      })
      return
    }
    if (command === 'delete') {
      replaceFieldSelection(field, '')
      return
    }
    if (command === 'undo' || command === 'redo') {
      field.focus()
      document.execCommand(command)
      return
    }
  }

  if (command === 'copy' || command === 'cut') {
    const selection = window.getSelection()?.toString()
    if (selection) void window.zshell.app.clipboardWrite(selection)
    return
  }

  if (command === 'selectAll') {
    const container =
      active instanceof Element
        ? active.closest('.card-body, .overlay-panel, .settings-body')
        : null
    if (!container) return
    const selection = window.getSelection()
    if (!selection) return
    const range = document.createRange()
    range.selectNodeContents(container)
    selection.removeAllRanges()
    selection.addRange(range)
  }
}
