import { describe, expect, it } from 'vitest'
import { EDITOR_LANGUAGES } from '../../shared/editor-languages'
import { formatContent } from './format'

describe('formatContent', () => {
  it('leaves empty content alone', async () => {
    const result = await formatContent('  \n', EDITOR_LANGUAGES.json, { tabWidth: 2 })
    expect(result).toEqual({ ok: true, content: '  \n' })
  })

  it('reports when no formatter exists for a language', async () => {
    const result = await formatContent('const x = 1', EDITOR_LANGUAGES.python)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('No formatter')
    expect(result.content).toBe('const x = 1')
  })

  describe('JSON', () => {
    it('pretty prints with two spaces', async () => {
      const result = await formatContent('{"a":1,"b":[1,2]}', EDITOR_LANGUAGES.json, {
        tabWidth: 2
      })
      expect(result.ok).toBe(true)
      expect(result.content).toBe('{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}\n')
    })

    it('honors four space indentation', async () => {
      const result = await formatContent('{"a":{"b":1}}', EDITOR_LANGUAGES.json, {
        tabWidth: 4
      })
      expect(result.ok).toBe(true)
      expect(result.content).toBe('{\n    "a": {\n        "b": 1\n    }\n}\n')
    })

    it('returns a friendly error for invalid JSON', async () => {
      const result = await formatContent('{\n  "a": 1,\n}', EDITOR_LANGUAGES.json)
      expect(result.ok).toBe(false)
      expect(result.error).toMatch(/^Line 2, column 9: Trailing comma/)
      expect(result.content).toBe('{\n  "a": 1,\n}')
    })

    it('preserves large integers and numeric spelling', async () => {
      const result = await formatContent(
        '{"id":12345678901234567890,"ratio":1.0}',
        EDITOR_LANGUAGES.json,
        { tabWidth: 2 }
      )
      expect(result.ok).toBe(true)
      expect(result.content).toBe(
        '{\n  "id": 12345678901234567890,\n  "ratio": 1.0\n}\n'
      )
    })

    it('formats JSONC and keeps comments', async () => {
      const input = '{\n // keep\n "a":1,\n}'
      const result = await formatContent(input, EDITOR_LANGUAGES.jsonc, { tabWidth: 2 })
      expect(result.ok).toBe(true)
      expect(result.content).toContain('// keep')
      expect(result.content).toContain('"a": 1')
    })
  })

  describe('PHP', () => {
    it('formats PHP through the prettier plugin', async () => {
      const result = await formatContent(
        "<?php function foo($a,$b){return 'x';}",
        EDITOR_LANGUAGES.php,
        { tabWidth: 2 }
      )
      expect(result.ok).toBe(true)
      expect(result.content).toBe(
        "<?php function foo($a, $b)\n{\n  return 'x';\n}\n"
      )
    })

    it('keeps single quotes when formatting PHP', async () => {
      const result = await formatContent("<?php $a = 'x'; $b = \"y\";", EDITOR_LANGUAGES.php)
      expect(result.ok).toBe(true)
      expect(result.content).toContain("'x'")
    })

    it('reports syntax errors without changing the source', async () => {
      const input = '<?php function foo($a { return 1; }'
      const result = await formatContent(input, EDITOR_LANGUAGES.php)
      expect(result.ok).toBe(false)
      expect(result.content).toBe(input)
      expect((result.error ?? '').length).toBeGreaterThan(0)
    })
  })

  describe('JavaScript and TypeScript', () => {
    it('formats JavaScript', async () => {
      const result = await formatContent("const a={b:1,c:'x'}", EDITOR_LANGUAGES.javascript)
      expect(result.ok).toBe(true)
      expect(result.content).toBe("const a = { b: 1, c: 'x' };\n")
    })

    it('formats TypeScript', async () => {
      const result = await formatContent('const f=(a:number):number=>a+1', EDITOR_LANGUAGES.typescript)
      expect(result.ok).toBe(true)
      expect(result.content).toBe('const f = (a: number): number => a + 1;\n')
    })

    it('honors four space indentation', async () => {
      const result = await formatContent('function f(){return 1}', EDITOR_LANGUAGES.javascript, {
        tabWidth: 4
      })
      expect(result.ok).toBe(true)
      expect(result.content).toBe('function f() {\n    return 1;\n}\n')
    })
  })

  describe('CSS', () => {
    it('formats CSS', async () => {
      const result = await formatContent('.a{color:red;background:blue}', EDITOR_LANGUAGES.css)
      expect(result.ok).toBe(true)
      expect(result.content).toBe('.a {\n  color: red;\n  background: blue;\n}\n')
    })

    it('formats SCSS nesting', async () => {
      const result = await formatContent(
        '.a{color:red;&:hover{color:blue}}',
        EDITOR_LANGUAGES.scss
      )
      expect(result.ok).toBe(true)
      expect(result.content).toBe(
        '.a {\n  color: red;\n  &:hover {\n    color: blue;\n  }\n}\n'
      )
    })
  })

  describe('Markup and Markdown', () => {
    it('formats HTML', async () => {
      const result = await formatContent(
        '<div><section class="a"><p>Hi</p></section></div>',
        EDITOR_LANGUAGES.html
      )
      expect(result.ok).toBe(true)
      expect(result.content).toBe(
        '<div>\n  <section class="a"><p>Hi</p></section>\n</div>\n'
      )
    })

    it('formats Vue single file components', async () => {
      const input = '<template><div>{{a}}</div></template><script setup>const a=1</script>'
      const result = await formatContent(input, EDITOR_LANGUAGES.vue)
      expect(result.ok).toBe(true)
      expect(result.content).toContain('<template>\n  <div>{{ a }}</div>\n</template>')
      expect(result.content).toContain('<script setup>\nconst a = 1;\n</script>')
    })

    it('formats Markdown lists', async () => {
      const result = await formatContent('# Title\n\n* a\n* b\n', EDITOR_LANGUAGES.markdown)
      expect(result.ok).toBe(true)
      expect(result.content).toBe('# Title\n\n- a\n- b\n')
    })

    it('formats YAML', async () => {
      const result = await formatContent('a:  1\nb:\n - 2\n - 3\n', EDITOR_LANGUAGES.yaml)
      expect(result.ok).toBe(true)
      expect(result.content).toBe('a: 1\nb:\n  - 2\n  - 3\n')
    })
  })

  describe('SQL', () => {
    it('uppercases keywords and breaks clauses', async () => {
      const result = await formatContent(
        'select a,b from users where id=1 and name=\'x\' order by a desc',
        EDITOR_LANGUAGES.sql,
        { tabWidth: 2 }
      )
      expect(result.ok).toBe(true)
      expect(result.content).toContain('SELECT')
      expect(result.content).toContain('\nFROM\n')
      expect(result.content).toContain('\nWHERE\n')
      expect(result.content).toContain('ORDER BY')
      expect(result.content.endsWith('\n')).toBe(true)
    })

    it('honors four space indentation', async () => {
      const result = await formatContent('select a,b from t', EDITOR_LANGUAGES.sql, {
        tabWidth: 4
      })
      expect(result.ok).toBe(true)
      expect(result.content).toBe('SELECT\n    a,\n    b\nFROM\n    t\n')
    })
  })

  describe('XML', () => {
    it('indents nested elements', async () => {
      const result = await formatContent(
        '<root><item id="1"><name>A</name></item><empty/></root>',
        EDITOR_LANGUAGES.xml,
        { tabWidth: 2 }
      )
      expect(result.ok).toBe(true)
      expect(result.content).toBe(
        '<root>\n  <item id="1">\n    <name>A</name>\n  </item>\n  <empty/>\n</root>\n'
      )
    })

    it('keeps mixed text content inline', async () => {
      const result = await formatContent(
        '<root><p>Hello <b>world</b>!</p></root>',
        EDITOR_LANGUAGES.xml
      )
      expect(result.ok).toBe(true)
      expect(result.content).toBe('<root>\n  <p>Hello <b>world</b>!</p>\n</root>\n')
    })

    it('preserves prolog, comments and CDATA', async () => {
      const input =
        '<?xml version="1.0"?><!-- note --><root><script><![CDATA[if (a < b) {}]]></script></root>'
      const result = await formatContent(input, EDITOR_LANGUAGES.xml)
      expect(result.ok).toBe(true)
      expect(result.content).toBe(
        '<?xml version="1.0"?>\n<!-- note -->\n<root>\n  <script>\n    <![CDATA[if (a < b) {}]]>\n  </script>\n</root>\n'
      )
    })

    it('honors four space indentation', async () => {
      const result = await formatContent('<a><b/></a>', EDITOR_LANGUAGES.xml, { tabWidth: 4 })
      expect(result.ok).toBe(true)
      expect(result.content).toBe('<a>\n    <b/>\n</a>\n')
    })

    it('reports malformed XML without changing it', async () => {
      const input = '<root><item></root>'
      const result = await formatContent(input, EDITOR_LANGUAGES.xml)
      expect(result.ok).toBe(false)
      expect(result.content).toBe(input)
      expect(result.error).toContain('Mismatched closing tag')
    })
  })
})
