export type EditorLanguageId =
  | 'php'
  | 'blade'
  | 'javascript'
  | 'jsx'
  | 'typescript'
  | 'tsx'
  | 'json'
  | 'jsonc'
  | 'css'
  | 'scss'
  | 'sass'
  | 'less'
  | 'html'
  | 'vue'
  | 'markdown'
  | 'xml'
  | 'yaml'
  | 'sql'
  | 'python'
  | 'shell'
  | 'dockerfile'
  | 'toml'
  | 'ini'
  | 'env'
  | 'nginx'
  | 'http'
  | 'text'

export type EditorFormatterId = 'prettier' | 'json' | 'sql' | 'xml' | 'none'

export type EditorLanguage = {
  id: EditorLanguageId
  label: string
  name: string
  badge: string
  formatter: EditorFormatterId
}

const LANGUAGE_LIST: EditorLanguage[] = [
  { id: 'php', label: 'PHP', name: 'PHP', badge: 'PHP', formatter: 'prettier' },
  { id: 'blade', label: 'BLADE', name: 'Blade template', badge: 'BLADE', formatter: 'none' },
  { id: 'javascript', label: 'JS', name: 'JavaScript', badge: 'JS', formatter: 'prettier' },
  { id: 'jsx', label: 'JSX', name: 'JavaScript JSX', badge: 'JSX', formatter: 'prettier' },
  { id: 'typescript', label: 'TS', name: 'TypeScript', badge: 'TS', formatter: 'prettier' },
  { id: 'tsx', label: 'TSX', name: 'TypeScript JSX', badge: 'TSX', formatter: 'prettier' },
  { id: 'json', label: 'JSON', name: 'JSON', badge: 'JSON', formatter: 'json' },
  { id: 'jsonc', label: 'JSONC', name: 'JSON with Comments', badge: 'JSONC', formatter: 'prettier' },
  { id: 'css', label: 'CSS', name: 'CSS', badge: 'CSS', formatter: 'prettier' },
  { id: 'scss', label: 'SCSS', name: 'SCSS', badge: 'SCSS', formatter: 'prettier' },
  { id: 'sass', label: 'SASS', name: 'Sass', badge: 'SASS', formatter: 'none' },
  { id: 'less', label: 'LESS', name: 'Less', badge: 'LESS', formatter: 'prettier' },
  { id: 'html', label: 'HTML', name: 'HTML', badge: 'HTML', formatter: 'prettier' },
  { id: 'vue', label: 'VUE', name: 'Vue', badge: 'VUE', formatter: 'prettier' },
  { id: 'markdown', label: 'MD', name: 'Markdown', badge: 'MD', formatter: 'prettier' },
  { id: 'xml', label: 'XML', name: 'XML', badge: 'XML', formatter: 'xml' },
  { id: 'yaml', label: 'YAML', name: 'YAML', badge: 'YAML', formatter: 'prettier' },
  { id: 'sql', label: 'SQL', name: 'SQL', badge: 'SQL', formatter: 'sql' },
  { id: 'python', label: 'PY', name: 'Python', badge: 'PY', formatter: 'none' },
  { id: 'shell', label: 'SH', name: 'Shell', badge: 'SH', formatter: 'none' },
  { id: 'dockerfile', label: 'DOCKER', name: 'Dockerfile', badge: 'DOCKER', formatter: 'none' },
  { id: 'toml', label: 'TOML', name: 'TOML', badge: 'TOML', formatter: 'none' },
  { id: 'ini', label: 'INI', name: 'INI / Config', badge: 'INI', formatter: 'none' },
  { id: 'env', label: 'ENV', name: 'Environment file', badge: 'ENV', formatter: 'none' },
  { id: 'nginx', label: 'NGINX', name: 'Nginx config', badge: 'NGINX', formatter: 'none' },
  { id: 'http', label: 'HTTP', name: 'HTTP request', badge: 'HTTP', formatter: 'none' },
  { id: 'text', label: 'TXT', name: 'Plain text', badge: 'TXT', formatter: 'none' }
]

export const EDITOR_LANGUAGES: Record<EditorLanguageId, EditorLanguage> =
  Object.fromEntries(LANGUAGE_LIST.map((language) => [language.id, language])) as Record<
    EditorLanguageId,
    EditorLanguage
  >

const EXTENSION_MAP: Record<string, EditorLanguageId> = {
  php: 'php',
  phtml: 'php',
  php3: 'php',
  php4: 'php',
  php5: 'php',
  php7: 'php',
  php8: 'php',
  inc: 'php',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'tsx',
  json: 'json',
  jsonc: 'jsonc',
  css: 'css',
  scss: 'scss',
  sass: 'sass',
  less: 'less',
  html: 'html',
  htm: 'html',
  vue: 'vue',
  md: 'markdown',
  markdown: 'markdown',
  mdx: 'markdown',
  mkd: 'markdown',
  xml: 'xml',
  xsl: 'xml',
  xslt: 'xml',
  xsd: 'xml',
  svg: 'xml',
  plist: 'xml',
  rss: 'xml',
  atom: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
  sql: 'sql',
  psql: 'sql',
  mysql: 'sql',
  py: 'python',
  pyw: 'python',
  pyi: 'python',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  ksh: 'shell',
  fish: 'shell',
  toml: 'toml',
  ini: 'ini',
  cfg: 'ini',
  conf: 'ini',
  properties: 'ini',
  env: 'env',
  http: 'http',
  rest: 'http'
}

const SHELL_DOTFILES = new Set([
  '.bashrc',
  '.bash_profile',
  '.bash_login',
  '.bash_logout',
  '.bash_aliases',
  '.zshrc',
  '.zprofile',
  '.zshenv',
  '.zlogin',
  '.zlogout',
  '.profile'
])

const INI_DOTFILES = new Set(['.gitconfig', '.editorconfig', '.npmrc', '.yarnrc'])

const JSONC_FILENAMES = new Set(['devcontainer.json'])

export function editorBaseName(filePath: string): string {
  const clean = String(filePath ?? '').replace(/\\/g, '/')
  const parts = clean.split('/')
  return parts[parts.length - 1] ?? ''
}

export function detectEditorLanguage(filePath: string): EditorLanguage {
  const base = editorBaseName(filePath).toLowerCase()
  if (!base) return EDITOR_LANGUAGES.text

  if (base.endsWith('.blade.php')) return EDITOR_LANGUAGES.blade
  if (base === 'dockerfile' || base.startsWith('dockerfile.') || base.endsWith('.dockerfile')) {
    return EDITOR_LANGUAGES.dockerfile
  }
  if (base === 'nginx.conf') return EDITOR_LANGUAGES.nginx
  if (base === 'composer.lock') return EDITOR_LANGUAGES.json
  if (base === 'cargo.lock') return EDITOR_LANGUAGES.toml
  if (JSONC_FILENAMES.has(base)) return EDITOR_LANGUAGES.jsonc
  if (/^(ts|js)config(\..+)?\.json$/.test(base)) return EDITOR_LANGUAGES.jsonc

  if (base === '.env' || base.startsWith('.env.')) return EDITOR_LANGUAGES.env
  if (SHELL_DOTFILES.has(base)) return EDITOR_LANGUAGES.shell
  if (INI_DOTFILES.has(base)) return EDITOR_LANGUAGES.ini

  const dot = base.lastIndexOf('.')
  if (dot <= 0 || dot === base.length - 1) return EDITOR_LANGUAGES.text
  const extension = base.slice(dot + 1)
  const id = EXTENSION_MAP[extension]
  return id ? EDITOR_LANGUAGES[id] : EDITOR_LANGUAGES.text
}
