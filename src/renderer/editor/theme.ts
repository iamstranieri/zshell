import type { Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'
import type { Theme } from '../../shared/types'

export function editorHighlightStyle(theme: Theme): HighlightStyle {
  const palette = Array.isArray(theme.terminal.palette) ? theme.terminal.palette : []
  const colors = theme.colors
  const pick = (index: number, fallback: string): string => palette[index] || fallback

  const comment = pick(8, colors.faint)
  const red = pick(1, colors.danger)
  const green = pick(2, colors.ok)
  const yellow = pick(3, colors.warn)
  const blue = pick(4, colors.accent)
  const magenta = pick(5, colors.accent)
  const cyan = pick(6, colors.accent)
  const white = pick(7, colors.text)
  const brightRed = pick(9, red)
  const brightGreen = pick(10, green)
  const brightYellow = pick(11, yellow)
  const brightBlue = pick(12, blue)
  const brightMagenta = pick(13, magenta)
  const brightCyan = pick(14, cyan)

  return HighlightStyle.define([
    {
      tag: [t.comment, t.lineComment, t.blockComment, t.docComment],
      color: comment,
      fontStyle: 'italic'
    },
    {
      tag: [
        t.keyword,
        t.controlKeyword,
        t.definitionKeyword,
        t.moduleKeyword,
        t.operatorKeyword,
        t.modifier,
        t.self,
        t.atom
      ],
      color: magenta
    },
    {
      tag: [t.string, t.docString, t.character, t.attributeValue, t.regexp],
      color: green
    },
    {
      tag: [t.number, t.integer, t.float, t.bool, t.unit, t.color, t.null],
      color: yellow
    },
    { tag: [t.escape, t.special(t.string)], color: brightYellow },
    {
      tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName],
      color: cyan
    },
    { tag: [t.typeName, t.className, t.namespace], color: brightYellow },
    { tag: [t.tagName], color: red },
    { tag: [t.attributeName], color: yellow },
    { tag: [t.propertyName], color: brightCyan },
    { tag: [t.variableName, t.definition(t.variableName)], color: white },
    { tag: [t.definition(t.propertyName), t.constant(t.variableName)], color: brightCyan },
    { tag: [t.annotation], color: brightYellow },
    {
      tag: [
        t.operator,
        t.derefOperator,
        t.arithmeticOperator,
        t.logicOperator,
        t.bitwiseOperator,
        t.compareOperator,
        t.updateOperator,
        t.definitionOperator,
        t.typeOperator,
        t.controlOperator
      ],
      color: colors.dim
    },
    {
      tag: [
        t.punctuation,
        t.separator,
        t.bracket,
        t.angleBracket,
        t.squareBracket,
        t.paren,
        t.brace
      ],
      color: colors.dim
    },
    {
      tag: [t.heading, t.heading1, t.heading2, t.heading3, t.heading4, t.heading5, t.heading6],
      color: brightBlue,
      fontWeight: '600'
    },
    { tag: [t.strong], color: white, fontWeight: '600' },
    { tag: [t.emphasis], color: white, fontStyle: 'italic' },
    { tag: [t.link, t.url], color: brightCyan, textDecoration: 'underline' },
    { tag: [t.monospace], color: brightGreen },
    { tag: [t.quote], color: comment, fontStyle: 'italic' },
    { tag: [t.list], color: cyan },
    { tag: [t.contentSeparator], color: comment },
    { tag: [t.strikethrough], textDecoration: 'line-through' },
    { tag: [t.inserted], color: brightGreen },
    { tag: [t.deleted], color: brightRed },
    { tag: [t.changed], color: brightYellow },
    { tag: [t.meta, t.documentMeta, t.processingInstruction], color: brightMagenta },
    { tag: [t.invalid], color: colors.danger, fontWeight: '600' }
  ])
}

export function editorTheme(theme: Theme): Extension {
  return [
    EditorView.theme(
      {
        '&': {
          height: '100%',
          color: 'var(--text)',
          backgroundColor: 'var(--bg)',
          fontFamily: 'var(--font-mono)',
          fontSize: 'calc(13px * var(--font-scale))'
        },
        '&.cm-focused': { outline: 'none' },
        '.cm-scroller': {
          fontFamily: 'var(--font-mono)',
          lineHeight: '1.6',
          overflow: 'auto'
        },
        '.cm-content': {
          caretColor: 'var(--accent)',
          padding: '10px 0'
        },
        '.cm-line': { padding: '0 12px' },
        '.cm-cursor, .cm-dropCursor': {
          borderLeftColor: 'var(--accent)',
          borderLeftWidth: '2px'
        },
        '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
          {
            backgroundColor: 'var(--accent-soft)'
          },
        '.cm-activeLine': { backgroundColor: 'var(--panel)' },
        '.cm-gutters': {
          backgroundColor: 'var(--bg-alt)',
          color: 'var(--faint)',
          borderRight: '1px solid var(--line)'
        },
        '.cm-activeLineGutter': {
          backgroundColor: 'var(--panel)',
          color: 'var(--accent)'
        },
        '.cm-lineNumbers .cm-gutterElement': {
          padding: '0 8px 0 12px',
          minWidth: '40px'
        },
        '.cm-foldGutter .cm-gutterElement': {
          padding: '0 4px',
          color: 'var(--faint)',
          cursor: 'pointer'
        },
        '.cm-foldGutter .cm-gutterElement:hover': { color: 'var(--accent)' },
        '.cm-fold-marker': {
          display: 'inline-block',
          width: '0',
          height: '0',
          borderLeft: '4px solid currentColor',
          borderTop: '3px solid transparent',
          borderBottom: '3px solid transparent',
          transition: 'transform 120ms ease'
        },
        '.cm-fold-marker.is-open': { transform: 'rotate(90deg)' },
        '.cm-foldPlaceholder': {
          backgroundColor: 'var(--panel-strong)',
          border: '1px solid var(--line)',
          color: 'var(--dim)',
          padding: '0 6px'
        },
        '.cm-tooltip': {
          backgroundColor: 'var(--bg-alt)',
          color: 'var(--text)',
          border: '1px solid var(--line-strong)',
          borderRadius: '6px',
          fontFamily: 'var(--font-ui)'
        },
        '.cm-tooltip.cm-tooltip-lint': {
          backgroundColor: 'var(--bg-alt)',
          border: '1px solid var(--line-strong)'
        },
        '.cm-diagnostic': {
          fontFamily: 'var(--font-ui)',
          fontSize: 'calc(12px * var(--font-scale))',
          padding: '6px 8px'
        },
        '.cm-diagnostic-error': { borderLeftColor: 'var(--danger)' },
        '.cm-diagnostic-warning': { borderLeftColor: 'var(--warn)' },
        '.cm-diagnostic-info': { borderLeftColor: 'var(--accent)' },
        '.cm-tooltip-autocomplete': {
          fontFamily: 'var(--font-mono)',
          fontSize: 'calc(12px * var(--font-scale))'
        },
        '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
          backgroundColor: 'var(--accent-soft)',
          color: 'var(--text)'
        },
        '.cm-panels': {
          backgroundColor: 'var(--bg-alt)',
          color: 'var(--text)',
          borderColor: 'var(--line)'
        },
        '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--line)' },
        '.cm-search': {
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '6px',
          padding: '8px 10px',
          fontFamily: 'var(--font-ui)',
          fontSize: 'calc(12px * var(--font-scale))'
        },
        '.cm-search br': { display: 'none' },
        '.cm-search label': {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          color: 'var(--dim)',
          fontSize: 'calc(11px * var(--font-scale))',
          letterSpacing: '0.04em'
        },
        '.cm-search input[type="checkbox"]': { accentColor: 'var(--accent)' },
        '.cm-textfield, .cm-search input:not([type])': {
          backgroundColor: 'var(--bg)',
          border: '1px solid var(--line)',
          borderRadius: '6px',
          color: 'var(--text)',
          padding: '4px 7px',
          fontFamily: 'var(--font-mono)',
          fontSize: 'calc(12px * var(--font-scale))',
          outline: 'none'
        },
        '.cm-textfield:focus, .cm-search input:not([type]):focus': {
          borderColor: 'var(--accent)'
        },
        '.cm-button, .cm-search button': {
          backgroundImage: 'none',
          backgroundColor: 'transparent',
          border: '1px solid var(--line)',
          borderRadius: '6px',
          color: 'var(--dim)',
          padding: '4px 8px',
          minHeight: '26px',
          fontFamily: 'var(--font-ui)',
          fontSize: 'calc(11px * var(--font-scale))',
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          cursor: 'pointer'
        },
        '.cm-button:hover, .cm-search button:hover': {
          borderColor: 'var(--accent)',
          color: 'var(--accent)',
          backgroundColor: 'var(--panel)'
        },
        '.cm-search button[name="close"]': {
          borderColor: 'transparent',
          marginLeft: 'auto'
        },
        '.cm-searchMatch': {
          backgroundColor: 'color-mix(in srgb, var(--warn) 26%, transparent)',
          outline: '1px solid color-mix(in srgb, var(--warn) 45%, transparent)'
        },
        '.cm-searchMatch.cm-searchMatch-selected': {
          backgroundColor: 'color-mix(in srgb, var(--accent) 36%, transparent)'
        },
        '.cm-selectionMatch': { backgroundColor: 'var(--panel-strong)' },
        '.cm-matchingBracket': {
          backgroundColor: 'var(--accent-soft)',
          outline: '1px solid var(--line-strong)'
        },
        '.cm-nonmatchingBracket': { color: 'var(--danger)' },
        '.cm-lintRange-error': {
          backgroundImage: 'none',
          textDecoration: 'underline wavy var(--danger)',
          textUnderlineOffset: '3px'
        },
        '.cm-lintRange-warning': {
          backgroundImage: 'none',
          textDecoration: 'underline wavy var(--warn)',
          textUnderlineOffset: '3px'
        },
        '.cm-gutter-lint': { width: '16px' },
        '.cm-gutter-lint .cm-gutterElement': { padding: '0 2px' }
      },
      { dark: true }
    ),
    syntaxHighlighting(editorHighlightStyle(theme))
  ]
}
