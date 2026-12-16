import { Compartment, EditorState, type Extension } from '@codemirror/state'
import {
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import {
  LanguageDescription,
  LanguageSupport,
  StreamLanguage,
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit
} from '@codemirror/language'
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap
} from '@codemirror/autocomplete'
import { lintGutter, lintKeymap, linter, type Diagnostic } from '@codemirror/lint'
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search'
import { php } from '@codemirror/lang-php'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { css } from '@codemirror/lang-css'
import { sass } from '@codemirror/lang-sass'
import { html } from '@codemirror/lang-html'
import { vue } from '@codemirror/lang-vue'
import { markdown } from '@codemirror/lang-markdown'
import { xml } from '@codemirror/lang-xml'
import { yaml } from '@codemirror/lang-yaml'
import { sql } from '@codemirror/lang-sql'
import { python } from '@codemirror/lang-python'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { javascript as legacyJavaScriptMode } from '@codemirror/legacy-modes/mode/javascript'
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile'
import { toml } from '@codemirror/legacy-modes/mode/toml'
import { properties } from '@codemirror/legacy-modes/mode/properties'
import { nginx } from '@codemirror/legacy-modes/mode/nginx'
import { http } from '@codemirror/legacy-modes/mode/http'
import type { Theme } from '../../shared/types'
import type { EditorLanguage } from '../../shared/editor-languages'
import { collectIssues } from './lint'
import type { EditorIssue } from './issues'
import { editorTheme } from './theme'

const MARKDOWN_CODE_LANGUAGES: LanguageDescription[] = [
  LanguageDescription.of({
    name: 'javascript',
    alias: ['js', 'jsx', 'mjs', 'cjs'],
    load: async () => javascript({ jsx: true })
  }),
  LanguageDescription.of({
    name: 'typescript',
    alias: ['ts', 'tsx'],
    load: async () => javascript({ jsx: true, typescript: true })
  }),
  LanguageDescription.of({
    name: 'json',
    alias: ['jsonc'],
    load: async () => json()
  }),
  LanguageDescription.of({
    name: 'css',
    alias: ['scss', 'less'],
    load: async () => css()
  }),
  LanguageDescription.of({
    name: 'html',
    alias: ['htm', 'vue'],
    load: async () => html()
  }),
  LanguageDescription.of({
    name: 'php',
    alias: ['blade'],
    load: async () => php()
  }),
  LanguageDescription.of({
    name: 'sql',
    load: async () => sql()
  }),
  LanguageDescription.of({
    name: 'python',
    alias: ['py'],
    load: async () => python()
  }),
  LanguageDescription.of({
    name: 'yaml',
    alias: ['yml'],
    load: async () => yaml()
  }),
  LanguageDescription.of({
    name: 'xml',
    alias: ['svg'],
    load: async () => xml()
  }),
  LanguageDescription.of({
    name: 'shell',
    alias: ['sh', 'bash', 'zsh'],
    support: new LanguageSupport(StreamLanguage.define(shell))
  })
]

function foldMarker(open: boolean): HTMLElement {
  const marker = document.createElement('span')
  marker.className = open ? 'cm-fold-marker is-open' : 'cm-fold-marker'
  marker.setAttribute('aria-hidden', 'true')
  return marker
}

export function languageSupportFor(language: EditorLanguage): Extension {
  switch (language.id) {
    case 'php':
    case 'blade':
      return php()
    case 'javascript':
      return javascript()
    case 'jsx':
      return javascript({ jsx: true })
    case 'typescript':
      return javascript({ typescript: true })
    case 'tsx':
      return javascript({ jsx: true, typescript: true })
    case 'json':
      return json()
    case 'jsonc':
      return StreamLanguage.define(legacyJavaScriptMode)
    case 'css':
      return css()
    case 'scss':
      return sass()
    case 'sass':
      return sass({ indented: true })
    case 'less':
      return css()
    case 'html':
      return html()
    case 'vue':
      return vue()
    case 'markdown':
      return markdown({ codeLanguages: MARKDOWN_CODE_LANGUAGES })
    case 'xml':
      return xml()
    case 'yaml':
      return yaml()
    case 'sql':
      return sql()
    case 'python':
      return python()
    case 'shell':
      return StreamLanguage.define(shell)
    case 'dockerfile':
      return StreamLanguage.define(dockerFile)
    case 'toml':
      return StreamLanguage.define(toml)
    case 'ini':
    case 'env':
      return StreamLanguage.define(properties)
    case 'nginx':
      return StreamLanguage.define(nginx)
    case 'http':
      return StreamLanguage.define(http)
    default:
      return []
  }
}

export function indentExtension(width: number): Extension {
  const size = width === 4 ? 4 : 2
  return [EditorState.tabSize.of(size), indentUnit.of(' '.repeat(size))]
}

function toDiagnostic(issue: EditorIssue, docLength: number): Diagnostic {
  const from = Math.max(0, Math.min(docLength, issue.from))
  const to = Math.max(from, Math.min(docLength, issue.to))
  return {
    from,
    to,
    severity: issue.severity,
    message: issue.message,
    source: issue.source
  }
}

export type EditorExtensionConfig = {
  language: EditorLanguage
  theme: Theme
  indentWidth: number
  wrap: boolean
  onIssues: (issues: EditorIssue[]) => void
}

export type EditorExtensionSet = {
  extensions: Extension[]
  wrapCompartment: Compartment
  indentCompartment: Compartment
}

export function buildEditorExtensions(config: EditorExtensionConfig): EditorExtensionSet {
  const wrapCompartment = new Compartment()
  const indentCompartment = new Compartment()

  const lintSource = (view: EditorView): Diagnostic[] => {
    const issues = collectIssues(view.state, config.language)
    queueMicrotask(() => config.onIssues(issues))
    return issues.map((issue) => toDiagnostic(issue, view.state.doc.length))
  }

  const extensions: Extension[] = [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    foldGutter({ markerDOM: foldMarker }),
    drawSelection(),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    autocompletion(),
    rectangularSelection(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    search({ top: false }),
    lintGutter(),
    indentCompartment.of(indentExtension(config.indentWidth)),
    wrapCompartment.of(config.wrap ? EditorView.lineWrapping : []),
    languageSupportFor(config.language),
    linter(lintSource, { delay: 350 }),
    editorTheme(config.theme),
    keymap.of([
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
      ...foldKeymap,
      ...completionKeymap,
      ...lintKeymap,
      indentWithTab
    ])
  ]

  return { extensions, wrapCompartment, indentCompartment }
}
