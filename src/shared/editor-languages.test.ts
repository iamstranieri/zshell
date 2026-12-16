import { describe, expect, it } from 'vitest'
import {
  EDITOR_LANGUAGES,
  detectEditorLanguage,
  editorBaseName,
  type EditorLanguageId
} from './editor-languages'

describe('detectEditorLanguage', () => {
  const cases: Array<[string, EditorLanguageId]> = [
    ['/srv/app/Http/Controllers/UserController.php', 'php'],
    ['/srv/app/resources/views/home.blade.php', 'blade'],
    ['/srv/app/resources/js/app.js', 'javascript'],
    ['/srv/app/resources/js/app.jsx', 'jsx'],
    ['/srv/app/vite.config.ts', 'typescript'],
    ['/srv/app/src/main.tsx', 'tsx'],
    ['/srv/app/package.json', 'json'],
    ['/srv/app/composer.lock', 'json'],
    ['/srv/app/tsconfig.json', 'jsonc'],
    ['/srv/app/tsconfig.app.json', 'jsonc'],
    ['/srv/app/data.jsonc', 'jsonc'],
    ['/srv/app/resources/css/app.css', 'css'],
    ['/srv/app/resources/css/app.scss', 'scss'],
    ['/srv/app/resources/css/app.sass', 'sass'],
    ['/srv/app/resources/css/app.less', 'less'],
    ['/srv/app/resources/views/app.html', 'html'],
    ['/srv/app/resources/js/App.vue', 'vue'],
    ['/srv/app/README.md', 'markdown'],
    ['/srv/app/config/services.yaml', 'yaml'],
    ['/srv/app/config/services.yml', 'yaml'],
    ['/srv/app/public/icon.svg', 'xml'],
    ['/srv/app/database/schema.sql', 'sql'],
    ['/srv/app/scripts/train.py', 'python'],
    ['/srv/app/deploy.sh', 'shell'],
    ['/srv/app/.zshrc', 'shell'],
    ['/srv/app/Dockerfile', 'dockerfile'],
    ['/srv/app/Dockerfile.dev', 'dockerfile'],
    ['/srv/app/app.dockerfile', 'dockerfile'],
    ['/srv/app/.env', 'env'],
    ['/srv/app/.env.example', 'env'],
    ['/srv/app/.env.local', 'env'],
    ['/srv/app/nginx.conf', 'nginx'],
    ['/srv/app/php.ini', 'ini'],
    ['/srv/app/.editorconfig', 'ini'],
    ['/srv/app/Cargo.lock', 'toml'],
    ['/srv/app/Cargo.toml', 'toml'],
    ['/srv/app/requests.http', 'http'],
    ['/srv/app/.gitignore', 'text'],
    ['/srv/app/LICENSE', 'text'],
    ['/srv/app/notes.xyz', 'text'],
    ['/srv/app/APP.PHP', 'php'],
    ['/srv/app/README.MD', 'markdown']
  ]

  for (const [filePath, expected] of cases) {
    it(`maps ${filePath} to ${expected}`, () => {
      expect(detectEditorLanguage(filePath).id).toBe(expected)
    })
  }

  it('handles empty and trailing slash paths', () => {
    expect(detectEditorLanguage('').id).toBe('text')
    expect(detectEditorLanguage('/srv/app/').id).toBe('text')
    expect(editorBaseName('/srv/app/index.php')).toBe('index.php')
  })
})

describe('EDITOR_LANGUAGES', () => {
  it('defines labels and formatters for every language', () => {
    const languages = Object.values(EDITOR_LANGUAGES)
    expect(languages.length).toBeGreaterThan(20)
    for (const language of languages) {
      expect(language.label.length).toBeGreaterThan(0)
      expect(language.name.length).toBeGreaterThan(0)
      expect(language.badge.length).toBeGreaterThan(0)
    }
    expect(EDITOR_LANGUAGES.php.formatter).toBe('prettier')
    expect(EDITOR_LANGUAGES.json.formatter).toBe('json')
    expect(EDITOR_LANGUAGES.sql.formatter).toBe('sql')
    expect(EDITOR_LANGUAGES.xml.formatter).toBe('xml')
    expect(EDITOR_LANGUAGES.sass.formatter).toBe('none')
    expect(EDITOR_LANGUAGES.blade.formatter).toBe('none')
    expect(EDITOR_LANGUAGES.text.formatter).toBe('none')
  })
})
