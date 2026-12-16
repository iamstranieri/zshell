import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement
} from 'react'
import { EditorState, Text, type Compartment } from '@codemirror/state'
import { redo, undo } from '@codemirror/commands'
import { EditorView } from '@codemirror/view'
import type { Theme } from '../../shared/types'
import { detectEditorLanguage, type EditorLanguage } from '../../shared/editor-languages'
import { registerEditTarget } from '../edit-commands'
import { useInfo } from '../app-context'
import { useTheme } from '../theme'
import { cx } from '../components/ui'
import { formatBytes, shortPath } from '../format'
import type { EditorIssue } from './issues'
import { collectIssues } from './lint'
import { formatContent } from './format'
import { buildEditorExtensions, indentExtension } from './setup'

export type EditorFileTarget = {
  path: string
  name: string
}

type CursorInfo = {
  line: number
  column: number
  lines: number
  selected: number
}

type Feedback = {
  tone: 'ok' | 'warn' | 'danger' | 'dim'
  message: string
}

type Prompt =
  | null
  | { kind: 'close' }
  | { kind: 'reload' }
  | { kind: 'conflict' }

function storedIndent(): number {
  try {
    return Number(localStorage.getItem('zshell.editor.indent')) === 4 ? 4 : 2
  } catch {
    return 2
  }
}

function storedWrap(): boolean {
  try {
    const raw = localStorage.getItem('zshell.editor.wrap')
    return raw === null ? true : raw !== '0'
  } catch {
    return true
  }
}

function lineColumnToOffset(doc: Text, lineNumber: number, column: number): number {
  const line = doc.line(Math.max(1, Math.min(doc.lines, lineNumber)))
  return line.from + Math.max(0, Math.min(line.length, column - 1))
}

function severityLabel(severity: EditorIssue['severity']): string {
  if (severity === 'error') return 'ERR'
  if (severity === 'warning') return 'WARN'
  return 'INFO'
}

export function FileEditorPopover({
  file,
  onClose
}: {
  file: EditorFileTarget
  onClose: () => void
}): ReactElement {
  const info = useInfo()
  const theme = useTheme()
  const language = useMemo(() => detectEditorLanguage(file.path), [file.path])

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [loadError, setLoadError] = useState('')
  const [retryToken, setRetryToken] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [cursor, setCursor] = useState<CursorInfo>({ line: 1, column: 1, lines: 1, selected: 0 })
  const [issues, setIssues] = useState<EditorIssue[]>([])
  const [showIssues, setShowIssues] = useState(false)
  const [indentWidth, setIndentWidth] = useState(storedIndent)
  const [wrap, setWrap] = useState(storedWrap)
  const [saving, setSaving] = useState(false)
  const [formatting, setFormatting] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [prompt, setPrompt] = useState<Prompt>(null)
  const [fileSize, setFileSize] = useState(0)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  const compartmentsRef = useRef<{
    wrapCompartment: Compartment
    indentCompartment: Compartment
  } | null>(null)
  const initialContentRef = useRef('')
  const savedDocRef = useRef<Text | null>(null)
  const savedMtimeRef = useRef(0)
  const eolRef = useRef<'\n' | '\r\n'>('\n')
  const mountedRef = useRef(true)
  const dirtyRef = useRef(false)
  const issuesRef = useRef<EditorIssue[]>([])
  const savingRef = useRef(false)
  const formattingRef = useRef(false)
  const feedbackTimerRef = useRef<number | null>(null)
  const previousFocusRef = useRef<Element | null>(null)
  const initialThemeRef = useRef<Theme>(theme)
  const initialLanguageRef = useRef<EditorLanguage>(language)

  const applyDirty = useCallback((next: boolean): void => {
    if (dirtyRef.current === next) return
    dirtyRef.current = next
    setDirty(next)
  }, [])

  const showFeedback = useCallback(
    (tone: Feedback['tone'], message: string, ttl = 3200): void => {
      setFeedback({ tone, message })
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current)
      feedbackTimerRef.current = window.setTimeout(() => {
        feedbackTimerRef.current = null
        setFeedback(null)
      }, ttl)
    },
    []
  )

  const handleIssues = useCallback((next: EditorIssue[]): void => {
    if (!mountedRef.current) return
    issuesRef.current = next
    setIssues(next)
  }, [])

  useEffect(() => {
    previousFocusRef.current = document.activeElement
    return () => {
      const previous = previousFocusRef.current
      if (previous instanceof HTMLElement && previous.isConnected) {
        try {
          previous.focus()
        } catch {
          // The trigger may have unmounted.
        }
      }
    }
  }, [])

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current)
        feedbackTimerRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    mountedRef.current = true
    setStatus('loading')
    setLoadError('')

    void (async () => {
      try {
        const result = await window.zshell.fs.read(file.path)
        if (cancelled) return
        if (!result.ok) {
          setLoadError(result.error || 'Cannot read file')
          setStatus('error')
          return
        }
        initialContentRef.current = result.content
        initialThemeRef.current = theme
        initialLanguageRef.current = language
        savedMtimeRef.current = result.mtime
        eolRef.current = result.eol
        setFileSize(result.size)
        setStatus('ready')
      } catch (error) {
        if (cancelled) return
        setLoadError(error instanceof Error ? error.message : 'Cannot read file')
        setStatus('error')
      }
    })()

    return () => {
      cancelled = true
      mountedRef.current = false
    }
  }, [file.path, retryToken])

  useEffect(() => {
    if (status !== 'ready') return
    const parent = containerRef.current
    if (!parent) return

    const built = buildEditorExtensions({
      language: initialLanguageRef.current,
      theme: initialThemeRef.current,
      indentWidth,
      wrap,
      onIssues: handleIssues
    })

    const extensions = [
      ...built.extensions,
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          const baseline = savedDocRef.current
          applyDirty(!baseline || !update.state.doc.eq(baseline))
        }
        if (update.docChanged || update.selectionSet) {
          const main = update.state.selection.main
          const line = update.state.doc.lineAt(main.head)
          setCursor({
            line: line.number,
            column: main.head - line.from + 1,
            lines: update.state.doc.lines,
            selected: main.to - main.from
          })
        }
      })
    ]

    const view = new EditorView({
      state: EditorState.create({ doc: initialContentRef.current, extensions }),
      parent
    })
    viewRef.current = view
    compartmentsRef.current = {
      wrapCompartment: built.wrapCompartment,
      indentCompartment: built.indentCompartment
    }
    savedDocRef.current = view.state.doc
    applyDirty(false)

    const getSelectionText = (): string | null => {
      const { from, to } = view.state.selection.main
      return to > from ? view.state.sliceDoc(from, to) : null
    }
    const deleteSelection = (): void => {
      const { from, to } = view.state.selection.main
      if (to > from) {
        view.dispatch({ changes: { from, to, insert: '' }, selection: { anchor: from } })
      } else if (to < view.state.doc.length) {
        view.dispatch({ changes: { from: to, to: to + 1, insert: '' } })
      }
    }
    const unregisterEdit = registerEditTarget({
      root: view.contentDOM,
      copy: getSelectionText,
      cut: () => {
        const text = getSelectionText()
        if (!text) return null
        const { from, to } = view.state.selection.main
        view.dispatch({ changes: { from, to, insert: '' }, selection: { anchor: from } })
        view.focus()
        return text
      },
      paste: (text) => {
        view.dispatch(view.state.replaceSelection(text))
        view.focus()
      },
      selectAll: () => {
        view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } })
        view.focus()
      },
      undo: () => {
        undo(view)
        view.focus()
      },
      redo: () => {
        redo(view)
        view.focus()
      },
      deleteSelection: () => {
        deleteSelection()
        view.focus()
      }
    })

    const initialIssues = collectIssues(view.state, initialLanguageRef.current)
    issuesRef.current = initialIssues
    setIssues(initialIssues)

    const main = view.state.selection.main
    const line = view.state.doc.lineAt(main.head)
    setCursor({
      line: line.number,
      column: main.head - line.from + 1,
      lines: view.state.doc.lines,
      selected: 0
    })
    view.focus()

    return () => {
      unregisterEdit()
      view.destroy()
      if (viewRef.current === view) viewRef.current = null
      compartmentsRef.current = null
    }
  }, [status, applyDirty, handleIssues])

  const reloadFromDisk = useCallback(async (): Promise<void> => {
    const view = viewRef.current
    if (!view) return
    setPrompt(null)
    try {
      const result = await window.zshell.fs.read(file.path)
      if (!mountedRef.current || viewRef.current !== view) return
      if (!result.ok) {
        showFeedback('danger', result.error || 'Cannot reload file', 5000)
        return
      }
      const head = view.state.selection.main.head
      const currentLine = view.state.doc.lineAt(head)
      const lineNumber = currentLine.number
      const column = head - currentLine.from + 1
      const nextDoc = Text.of(result.content.split('\n'))
      const anchor = lineColumnToOffset(nextDoc, lineNumber, column)
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: result.content },
        selection: { anchor },
        scrollIntoView: true
      })
      savedDocRef.current = view.state.doc
      savedMtimeRef.current = result.mtime
      eolRef.current = result.eol
      setFileSize(result.size)
      applyDirty(false)
      showFeedback('ok', 'RELOADED FROM DISK')
    } catch (error) {
      if (!mountedRef.current) return
      showFeedback('danger', error instanceof Error ? error.message : 'Cannot reload file', 5000)
    }
  }, [file.path, applyDirty, showFeedback])

  const handleSave = useCallback(
    async (force = false): Promise<boolean> => {
      const view = viewRef.current
      if (!view || savingRef.current) return false
      const content = view.state.doc.toString()
      const outgoing =
        eolRef.current === '\r\n' ? content.replace(/\n/g, '\r\n') : content
      savingRef.current = true
      setSaving(true)
      try {
        const result = await window.zshell.fs.write(file.path, outgoing, {
          expectedMtime: savedMtimeRef.current,
          force
        })
        if (!mountedRef.current) return result.ok
        if (!result.ok) {
          if (result.conflict) {
            setPrompt({ kind: 'conflict' })
            showFeedback('warn', 'FILE CHANGED ON DISK', 5000)
          } else {
            showFeedback('danger', result.error || 'SAVE FAILED', 5000)
          }
          return false
        }
        const savedDoc = Text.of(content.split('\n'))
        savedDocRef.current = savedDoc
        savedMtimeRef.current = result.mtime
        setFileSize(result.size)
        setPrompt(null)
        applyDirty(!view.state.doc.eq(savedDoc))
        showFeedback('ok', 'SAVED')
        return true
      } catch (error) {
        if (mountedRef.current) {
          showFeedback('danger', error instanceof Error ? error.message : 'SAVE FAILED', 5000)
        }
        return false
      } finally {
        savingRef.current = false
        if (mountedRef.current) setSaving(false)
      }
    },
    [file.path, applyDirty, showFeedback]
  )

  const handleFormat = useCallback(async (): Promise<void> => {
    const view = viewRef.current
    if (!view || formattingRef.current) return
    formattingRef.current = true
    setFormatting(true)
    try {
      const current = view.state.doc.toString()
      const result = await formatContent(current, initialLanguageRef.current, {
        tabWidth: indentWidth
      })
      if (!mountedRef.current || viewRef.current !== view) return
      if (!result.ok) {
        showFeedback('danger', result.error || 'FORMAT FAILED', 6000)
        if (issuesRef.current.length > 0) setShowIssues(true)
        return
      }
      if (result.content === current) {
        showFeedback('dim', 'ALREADY FORMATTED')
        return
      }
      const head = view.state.selection.main.head
      const currentLine = view.state.doc.lineAt(head)
      const lineNumber = currentLine.number
      const column = head - currentLine.from + 1
      const nextDoc = Text.of(result.content.split('\n'))
      const anchor = lineColumnToOffset(nextDoc, lineNumber, column)
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: result.content },
        selection: { anchor },
        scrollIntoView: true
      })
      view.focus()
      showFeedback('ok', 'FORMATTED')
    } catch (error) {
      if (mountedRef.current) {
        showFeedback('danger', error instanceof Error ? error.message : 'FORMAT FAILED', 6000)
      }
    } finally {
      formattingRef.current = false
      if (mountedRef.current) setFormatting(false)
    }
  }, [indentWidth, showFeedback])

  const requestClose = useCallback((): void => {
    if (status === 'ready' && dirtyRef.current) {
      setPrompt({ kind: 'close' })
      return
    }
    onClose()
  }, [status, onClose])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        if (prompt) {
          event.preventDefault()
          setPrompt(null)
          return
        }
        if (!event.defaultPrevented) {
          event.preventDefault()
          requestClose()
        }
        return
      }
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 's') {
        if (status !== 'ready') return
        event.preventDefault()
        if (savingRef.current) return
        if (prompt?.kind === 'close') {
          setPrompt(null)
          void handleSave().then((ok) => {
            if (ok) onClose()
          })
          return
        }
        if (prompt?.kind === 'conflict') {
          setPrompt(null)
          void handleSave(true)
          return
        }
        if (prompt?.kind === 'reload') return
        void handleSave()
        return
      }
      if (
        event.shiftKey &&
        event.altKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        event.key.toLowerCase() === 'f'
      ) {
        if (status !== 'ready') return
        event.preventDefault()
        void handleFormat()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [prompt, status, requestClose, handleSave, handleFormat, onClose])

  const changeIndent = (next: number): void => {
    const value = next === 4 ? 4 : 2
    setIndentWidth(value)
    try {
      localStorage.setItem('zshell.editor.indent', String(value))
    } catch {
      // Storage may be unavailable.
    }
    const view = viewRef.current
    const compartment = compartmentsRef.current?.indentCompartment
    if (view && compartment) {
      view.dispatch({ effects: compartment.reconfigure(indentExtension(value)) })
    }
  }

  const toggleWrap = (): void => {
    const next = !wrap
    setWrap(next)
    try {
      localStorage.setItem('zshell.editor.wrap', next ? '1' : '0')
    } catch {
      // Storage may be unavailable.
    }
    const view = viewRef.current
    const compartment = compartmentsRef.current?.wrapCompartment
    if (view && compartment) {
      view.dispatch({
        effects: compartment.reconfigure(next ? EditorView.lineWrapping : [])
      })
    }
  }

  const copyPath = (): void => {
    void window.zshell.app
      .clipboardWrite(file.path)
      .then(() => showFeedback('ok', 'PATH COPIED'))
      .catch(() => showFeedback('danger', 'CLIPBOARD FAILED', 4000))
  }

  const jumpToIssue = (issue: EditorIssue): void => {
    const view = viewRef.current
    if (!view) return
    const length = view.state.doc.length
    const from = Math.max(0, Math.min(length, issue.from))
    const to = Math.max(from, Math.min(length, issue.to))
    view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true })
    view.focus()
  }

  const issueLocation = (offset: number): string => {
    const view = viewRef.current
    if (!view) return ''
    const doc = view.state.doc
    const clamped = Math.max(0, Math.min(doc.length, offset))
    const line = doc.lineAt(clamped)
    return `${line.number}:${clamped - line.from + 1}`
  }

  const errorCount = issues.filter((issue) => issue.severity === 'error').length
  const warningCount = issues.filter((issue) => issue.severity === 'warning').length
  const jsonErrors = issues.filter(
    (issue) => issue.source === 'json' && issue.severity === 'error'
  ).length
  const isJson = language.id === 'json' || language.id === 'jsonc'
  const eolLabel = eolRef.current === '\r\n' ? 'CRLF' : 'LF'
  const ready = status === 'ready'

  return (
    <div
      className="editor-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (prompt) setPrompt(null)
        else requestClose()
      }}
    >
      <div
        className="editor-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${file.name}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="editor-head">
          <div className="editor-title">
            <span className="editor-lang-badge" title={language.name}>
              {language.badge}
            </span>
            <div className="editor-title-main">
              <div className="editor-filename-row">
                <span className="editor-filename">{file.name}</span>
                {dirty ? <span className="editor-dirty">UNSAVED</span> : null}
              </div>
              <div className="editor-filepath mono" title={file.path}>
                {shortPath(file.path, info.home)}
              </div>
            </div>
          </div>
          <div className="editor-head-right">
            {feedback ? (
              <span
                className={cx('editor-feedback', `tone-${feedback.tone}`)}
                title={feedback.message}
                role="status"
                aria-live="polite"
              >
                {feedback.message}
              </span>
            ) : null}
            <button
              type="button"
              className="mini-button editor-close-button"
              onClick={requestClose}
              aria-label="Close editor"
            >
              CLOSE
            </button>
          </div>
        </header>

        <div className="editor-toolbar">
          <div className="editor-tool-group">
            <button
              type="button"
              className="mini-button"
              onClick={() => void handleFormat()}
              disabled={!ready || formatting || saving}
              title="Format document (Shift+Alt+F)"
            >
              {formatting ? 'FORMATTING' : 'FORMAT'}
            </button>
            <button
              type="button"
              className={cx('mini-button', dirty && 'is-primary')}
              onClick={() => void handleSave()}
              disabled={!ready || !dirty || saving}
              title="Save file (Cmd+S)"
            >
              {saving ? 'SAVING' : 'SAVE'}
            </button>
            <button
              type="button"
              className="mini-button"
              onClick={() => {
                if (dirtyRef.current) setPrompt({ kind: 'reload' })
                else void reloadFromDisk()
              }}
              disabled={!ready || saving}
              title="Reload file from disk"
            >
              RELOAD
            </button>
            <button
              type="button"
              className="mini-button"
              onClick={copyPath}
              title="Copy full file path"
            >
              COPY PATH
            </button>
            <label className="editor-indent" title="Indentation width">
              <span>INDENT</span>
              <select
                className="editor-select"
                aria-label="Indentation width"
                value={indentWidth}
                onChange={(event) => changeIndent(Number(event.target.value))}
              >
                <option value={2}>2 SPACES</option>
                <option value={4}>4 SPACES</option>
              </select>
            </label>
            <button
              type="button"
              className={cx('mini-button', wrap && 'is-active')}
              onClick={toggleWrap}
              aria-pressed={wrap}
              title="Toggle line wrapping"
            >
              {wrap ? 'WRAP ON' : 'WRAP OFF'}
            </button>
          </div>

          <div className="editor-tool-group editor-tool-group-right">
            {isJson ? (
              <span
                className={cx(
                  'editor-chip',
                  jsonErrors > 0 ? 'editor-chip-danger' : 'editor-chip-ok'
                )}
                title={
                  jsonErrors > 0
                    ? `${language.name} failed validation`
                    : `${language.name} passed validation`
                }
              >
                {language.label} {jsonErrors > 0 ? 'INVALID' : 'VALID'}
              </span>
            ) : null}
            <button
              type="button"
              className={cx(
                'mini-button editor-issues-toggle',
                issues.length > 0 && (errorCount > 0 ? 'is-danger' : 'is-warn'),
                showIssues && 'is-open'
              )}
              onClick={() => setShowIssues((value) => !value)}
              aria-expanded={showIssues}
              disabled={!ready}
              title="Toggle problems panel"
            >
              ISSUES {issues.length}
            </button>
          </div>
        </div>

        {prompt ? (
          <div
            className={cx('editor-prompt', prompt.kind === 'conflict' && 'is-warn')}
            role="alert"
          >
            <span className="editor-prompt-text">
              {prompt.kind === 'close'
                ? 'UNSAVED CHANGES. SAVE BEFORE CLOSING?'
                : prompt.kind === 'reload'
                  ? 'RELOAD FROM DISK AND DISCARD LOCAL CHANGES?'
                  : 'FILE CHANGED ON DISK. OVERWRITE OR RELOAD?'}
            </span>
            <span className="editor-prompt-actions">
              {prompt.kind === 'close' ? (
                <>
                  <button
                    type="button"
                    className="mini-button is-primary"
                    disabled={saving}
                    onClick={() => {
                      setPrompt(null)
                      void handleSave().then((ok) => {
                        if (ok) onClose()
                      })
                    }}
                  >
                    SAVE
                  </button>
                  <button
                    type="button"
                    className="mini-button"
                    onClick={() => {
                      setPrompt(null)
                      onClose()
                    }}
                  >
                    DISCARD
                  </button>
                  <button
                    type="button"
                    className="mini-button"
                    onClick={() => setPrompt(null)}
                  >
                    CANCEL
                  </button>
                </>
              ) : prompt.kind === 'reload' ? (
                <>
                  <button
                    type="button"
                    className="mini-button is-primary"
                    onClick={() => void reloadFromDisk()}
                  >
                    RELOAD
                  </button>
                  <button
                    type="button"
                    className="mini-button"
                    onClick={() => setPrompt(null)}
                  >
                    CANCEL
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="mini-button is-primary"
                    disabled={saving}
                    onClick={() => {
                      setPrompt(null)
                      void handleSave(true)
                    }}
                  >
                    OVERWRITE
                  </button>
                  <button
                    type="button"
                    className="mini-button"
                    onClick={() => void reloadFromDisk()}
                  >
                    RELOAD FROM DISK
                  </button>
                  <button
                    type="button"
                    className="mini-button"
                    onClick={() => setPrompt(null)}
                  >
                    CANCEL
                  </button>
                </>
              )}
            </span>
          </div>
        ) : null}

        <div className="editor-body">
          {status === 'loading' ? (
            <div className="editor-state">
              <div className="editor-state-title">OPENING FILE</div>
              <div className="editor-state-copy mono">{file.name}</div>
            </div>
          ) : null}
          {status === 'error' ? (
            <div className="editor-state editor-state-error" role="alert">
              <div className="editor-state-title">CANNOT OPEN FILE</div>
              <p className="editor-state-copy">{loadError}</p>
              <div className="editor-state-actions">
                <button
                  type="button"
                  className="mini-button"
                  onClick={() => setRetryToken((value) => value + 1)}
                >
                  RETRY
                </button>
                <button type="button" className="mini-button" onClick={onClose}>
                  CLOSE
                </button>
              </div>
            </div>
          ) : null}
          {status === 'ready' ? <div ref={containerRef} className="editor-cm" /> : null}
        </div>

        {showIssues && ready ? (
          <div className="editor-issues" role="region" aria-label="Problems">
            {issues.length === 0 ? (
              <div className="editor-issues-empty">NO ISSUES FOUND</div>
            ) : (
              <div className="editor-issues-list">
                {issues.map((issue, index) => (
                  <button
                    type="button"
                    className={cx('editor-issue', `is-${issue.severity}`)}
                    key={`${issue.source}-${issue.from}-${index}`}
                    onClick={() => jumpToIssue(issue)}
                    title={issue.message}
                  >
                    <span className="editor-issue-sev">{severityLabel(issue.severity)}</span>
                    <span className="editor-issue-loc mono">{issueLocation(issue.from)}</span>
                    <span className="editor-issue-src">{issue.source}</span>
                    <span className="editor-issue-msg">{issue.message}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}

        <footer className="editor-status">
          <div className="editor-status-group mono">
            <span>
              Ln {cursor.line}, Col {cursor.column}
            </span>
            {cursor.selected > 0 ? <span>{cursor.selected} SELECTED</span> : null}
            <span>{cursor.lines} LINES</span>
          </div>
          <div className="editor-status-group">
            {errorCount > 0 || warningCount > 0 ? (
              <>
                {errorCount > 0 ? (
                  <span className="tone-danger">{errorCount} ERROR{errorCount === 1 ? '' : 'S'}</span>
                ) : null}
                {warningCount > 0 ? (
                  <span className="tone-warn">
                    {warningCount} WARNING{warningCount === 1 ? '' : 'S'}
                  </span>
                ) : null}
              </>
            ) : (
              <span className="tone-ok">NO ISSUES</span>
            )}
            <span className="mono">{language.label}</span>
            <span className="mono">SPACES: {indentWidth}</span>
            <span className="mono">{eolLabel}</span>
            <span className="mono">UTF-8</span>
            <span className="mono">{formatBytes(fileSize)}</span>
          </div>
        </footer>
      </div>
    </div>
  )
}
