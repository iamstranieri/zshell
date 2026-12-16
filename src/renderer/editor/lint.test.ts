import { describe, expect, it } from 'vitest'
import { EditorState, type Extension } from '@codemirror/state'
import { php } from '@codemirror/lang-php'
import { css } from '@codemirror/lang-css'
import { javascript } from '@codemirror/lang-javascript'
import { markdown } from '@codemirror/lang-markdown'
import { xml } from '@codemirror/lang-xml'
import { EDITOR_LANGUAGES } from '../../shared/editor-languages'
import { diagnoseJson, jsonErrorSummary, stripJsonc } from './json'
import {
  collectIssues,
  cssIssues,
  markdownIssues,
  syntaxIssues,
  xmlIssues
} from './lint'
import { lineColAt } from './issues'

function stateOf(doc: string, extension?: Extension): EditorState {
  return EditorState.create({ doc, extensions: extension ? [extension] : [] })
}

describe('JSON diagnostics', () => {
  it('accepts valid JSON', () => {
    expect(diagnoseJson('{"a": 1, "b": [true, null, "x"]}')).toEqual([])
  })

  it('reports a trailing comma at the comma position', () => {
    const content = '{\n  "a": 1,\n}'
    const issues = diagnoseJson(content)
    expect(issues).toHaveLength(1)
    expect(issues[0].severity).toBe('error')
    expect(issues[0].source).toBe('json')
    expect(issues[0].message).toBe('Trailing comma is not allowed in JSON')
    expect(issues[0].from).toBe(content.indexOf(','))
    expect(issues[0].to).toBe(content.indexOf(',') + 1)
  })

  it('reports single-quoted strings', () => {
    const content = "{'a': 1}"
    const issues = diagnoseJson(content)
    expect(issues).toHaveLength(1)
    expect(issues[0].message).toBe('Strings must use double quotes in JSON')
    expect(issues[0].from).toBe(content.indexOf("'"))
  })

  it('reports missing values', () => {
    const content = '{"a": }'
    const issues = diagnoseJson(content)
    expect(issues).toHaveLength(1)
    expect(issues[0].severity).toBe('error')
    expect(issues[0].message).toBe('Unexpected token "}"')
    expect(issues[0].from).toBe(content.indexOf('}'))
  })

  it('reports invalid literals and numbers', () => {
    expect(diagnoseJson('{"a": tru}')[0].message).toBe('Unexpected token "tru"')
    expect(diagnoseJson('{"a": 01}')[0].message).toBe('Invalid number: leading zeros are not allowed')
    expect(diagnoseJson('{"a": 1.}')[0].message).toBe('Invalid number: expected digit after decimal point')
    expect(diagnoseJson('{"a": 1e}')[0].message).toBe('Invalid number: expected digit in exponent')
  })

  it('reports unterminated strings, bad escapes and missing separators', () => {
    expect(diagnoseJson('{"a": "line\n"}')[0].message).toBe('Unterminated string')
    expect(diagnoseJson('{"a": "\\q"}')[0].message).toBe('Invalid escape sequence in string')
    expect(diagnoseJson('{"a": "\\u12x4"}')[0].message).toBe('Invalid Unicode escape sequence')
    expect(diagnoseJson('{"a" 1}')[0].message).toBe('Expected ":" after property name')
    expect(diagnoseJson('{"a": 1 "b": 2}')[0].message).toBe('Expected "," or "}" after property value')
    expect(diagnoseJson('{"a": 1} tail')[0].message).toBe('Unexpected content after the JSON value')
    expect(diagnoseJson('{"a": 1')[0].message).toBe('Unexpected end of input')
  })

  it('reports empty documents', () => {
    const issues = diagnoseJson('   ')
    expect(issues).toHaveLength(1)
    expect(issues[0].message).toBe('Unexpected end of input')
  })

  it('flags duplicate keys as warnings at the second key', () => {
    const content = '{\n  "name": "a",\n  "name": "b"\n}'
    const issues = diagnoseJson(content)
    expect(issues).toHaveLength(1)
    expect(issues[0].severity).toBe('warning')
    expect(issues[0].from).toBe(content.lastIndexOf('"name"'))
    expect(issues[0].message).toContain('Duplicate key "name"')
    expect(issues[0].message).toContain('line 2')
  })

  it('allows nested objects with the same key name', () => {
    expect(diagnoseJson('{"a": {"name": 1}, "b": {"name": 2}}')).toEqual([])
  })

  it('provides a concise error summary', () => {
    const content = '{"a": 1,}'
    let caught: unknown
    try {
      JSON.parse(content)
    } catch (error) {
      caught = error
    }
    const summary = jsonErrorSummary(content, caught)
    expect(summary).toMatch(/^Line 1, column \d+: /)
    expect(summary).toContain('Trailing comma')
  })
})

describe('JSONC diagnostics', () => {
  it('strips comments and trailing commas while keeping offsets', () => {
    const content = '{\n  // note\n  "a": [1, 2,], /* block */\n  "b": "x // y",\n}'
    const stripped = stripJsonc(content)
    expect(stripped.error).toBeUndefined()
    expect(stripped.text.length).toBe(content.length)
    expect(stripped.text).not.toContain('// note')
    expect(stripped.text).toContain('"x // y"')
    expect(() => JSON.parse(stripped.text)).not.toThrow()
  })

  it('accepts JSONC with comments and trailing commas', () => {
    const content = '{\n  // compiler options\n  "strict": true,\n}'
    expect(diagnoseJson(content, true)).toEqual([])
  })

  it('reports unterminated block comments', () => {
    const issues = diagnoseJson('{\n  /* broken\n  "a": 1\n}', true)
    expect(issues).toHaveLength(1)
    expect(issues[0].message).toBe('Unterminated block comment')
    expect(issues[0].from).toBe('{\n  /* broken\n  "a": 1\n}'.indexOf('/*'))
  })

  it('still flags real syntax errors in JSONC', () => {
    const issues = diagnoseJson('{\n  "a":\n}', true)
    expect(issues.length).toBeGreaterThan(0)
    expect(issues[0].severity).toBe('error')
  })
})

describe('Markdown diagnostics', () => {
  it('flags an unclosed code fence', () => {
    const issues = markdownIssues('# Title\n\n```js\nconst a = 1;\n')
    expect(issues.some((issue) => issue.message === 'Unclosed code fence')).toBe(true)
  })

  it('accepts a closed code fence and ignores headings inside it', () => {
    const issues = markdownIssues('```md\n#NoSpace\n```\n')
    expect(issues).toEqual([])
  })

  it('flags headings without a space after the marker', () => {
    const issues = markdownIssues('#Title\n\n## Subtitle\n')
    expect(issues).toHaveLength(1)
    expect(issues[0].message).toBe('Add a space after the heading marker')
    expect(issues[0].from).toBe(0)
  })

  it('flags empty links and ignores inline code', () => {
    const issues = markdownIssues('See [docs]() and `[x]()` here.')
    expect(issues).toHaveLength(1)
    expect(issues[0].message).toBe('Link is missing a URL')
    expect(issues[0].from).toBe(4)
  })

  it('flags undefined reference links', () => {
    const content = 'Read [the docs][guide].\n\n[api]: https://example.com\n'
    const issues = markdownIssues(content)
    expect(issues).toHaveLength(1)
    expect(issues[0].message).toBe('Undefined reference link "guide"')
    expect(issues[0].from).toBe(5)
  })

  it('accepts defined reference links', () => {
    const content = 'Read [the docs][guide] and [guide][].\n\n[guide]: https://example.com\n'
    expect(markdownIssues(content)).toEqual([])
  })
})

describe('CSS diagnostics', () => {
  it('flags declarations with no value', () => {
    const issues = cssIssues('.card { color: ; background: red; }')
    expect(issues).toHaveLength(1)
    expect(issues[0].message).toBe('Missing value for "color"')
    expect(issues[0].from).toBe('.card { '.length)
  })

  it('ignores comments, strings and line comments in SCSS', () => {
    expect(cssIssues('.a { content: "color: ;"; color: red; }')).toEqual([])
    expect(cssIssues('.a { // color: ;\n color: red; }', true)).toEqual([])
    expect(cssIssues('.a { /* color: ; */ color: red; }')).toEqual([])
  })

  it('reports an unterminated comment', () => {
    const issues = cssIssues('.a { /* broken')
    expect(issues.some((issue) => issue.message === 'Unterminated comment')).toBe(true)
  })

  it('collects syntax errors from the CSS parser', () => {
    const state = stateOf('.a { color: red;\n.b { color: blue; }', css())
    const issues = collectIssues(state, EDITOR_LANGUAGES.css)
    expect(issues.length).toBeGreaterThan(0)
    expect(issues[0].source).toBe('syntax')
    expect(issues[0].severity).toBe('error')
  })
})

describe('XML diagnostics', () => {
  it('accepts balanced XML with comments and prolog', () => {
    const content =
      '<?xml version="1.0"?>\n<!-- note -->\n<root><item id="1">value</item><br/></root>'
    expect(xmlIssues(content)).toEqual([])
  })

  it('flags mismatched closing tags', () => {
    const issues = xmlIssues('<root><item></root>')
    expect(issues).toHaveLength(1)
    expect(issues[0].message).toBe('Mismatched closing tag </root>, expected </item>')
  })

  it('flags unclosed tags', () => {
    const issues = xmlIssues('<root><item>')
    expect(issues.map((issue) => issue.message)).toEqual([
      'Unclosed tag <root>',
      'Unclosed tag <item>'
    ])
  })

  it('flags an unexpected closing tag', () => {
    const issues = xmlIssues('<root></root></extra>')
    expect(issues.some((issue) => issue.message === 'Unexpected closing tag </extra>')).toBe(true)
  })

  it('handles attributes containing angle brackets', () => {
    expect(xmlIssues('<root expr="a > b"><child/></root>')).toEqual([])
  })
})

describe('syntax linter across languages', () => {
  it('flags invalid JavaScript', () => {
    const state = stateOf('const a = ;', javascript())
    const issues = syntaxIssues(state)
    expect(issues.length).toBeGreaterThan(0)
    expect(issues[0].message).toContain('Syntax error')
  })

  it('flags invalid TypeScript', () => {
    const state = stateOf('const a: = 1;', javascript({ typescript: true }))
    expect(syntaxIssues(state).length).toBeGreaterThan(0)
  })

  it('flags invalid PHP', () => {
    const state = stateOf('<?php function foo($a { return 1; }', php())
    const issues = collectIssues(state, EDITOR_LANGUAGES.php)
    expect(issues.length).toBeGreaterThan(0)
    expect(issues[0].severity).toBe('error')
  })

  it('flags missing semicolons in PHP', () => {
    const state = stateOf('<?php function foo($a) { return $a }', php())
    expect(syntaxIssues(state).length).toBeGreaterThan(0)
  })

  it('does not flag valid PHP', () => {
    const doc = "<?php\n\nfunction greet(string $name): string\n{\n    return 'Hello ' . $name;\n}\n"
    const state = stateOf(doc, php())
    expect(collectIssues(state, EDITOR_LANGUAGES.php)).toEqual([])
  })

  it('flags invalid Markdown fences through collectIssues', () => {
    const content = '```php\n<?php echo 1;\n'
    const state = stateOf(content, markdown())
    const issues = collectIssues(state, EDITOR_LANGUAGES.markdown)
    expect(issues.some((issue) => issue.source === 'markdown')).toBe(true)
  })

  it('does not flag valid XML through the XML language', () => {
    const state = stateOf('<root><a>ok</a></root>', xml())
    expect(collectIssues(state, EDITOR_LANGUAGES.xml)).toEqual([])
  })

  it('deduplicates identical parser errors', () => {
    const state = stateOf('function f( { return 1; }', javascript())
    const issues = syntaxIssues(state)
    const keys = issues.map((issue) => `${issue.from}:${issue.message}`)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('lineColAt', () => {
  it('computes 1-based line and column', () => {
    const content = 'abc\ndef\n'
    expect(lineColAt(content, 0)).toEqual({ line: 1, column: 1 })
    expect(lineColAt(content, 4)).toEqual({ line: 2, column: 1 })
    expect(lineColAt(content, 6)).toEqual({ line: 2, column: 3 })
    expect(lineColAt(content, 8)).toEqual({ line: 3, column: 1 })
    expect(lineColAt(content, 999)).toEqual({ line: 3, column: 1 })
  })
})
