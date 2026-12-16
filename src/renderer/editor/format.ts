import type { Options, Plugin } from 'prettier'
import type { EditorLanguage, EditorLanguageId } from '../../shared/editor-languages'
import { locateJsonError } from './json'
import { formatXml } from './xml-format'

export type FormatResult = {
  ok: boolean
  content: string
  error?: string
}

export type FormatOptions = {
  tabWidth?: number
}

type PluginId = 'babel' | 'estree' | 'postcss' | 'html' | 'markdown' | 'yaml' | 'typescript' | 'php'

const PRETTIER_PLANS: Partial<
  Record<EditorLanguageId, { parser: string; plugins: PluginId[]; singleQuote: boolean }>
> = {
  php: { parser: 'php', plugins: ['php'], singleQuote: true },
  javascript: { parser: 'babel', plugins: ['babel', 'estree'], singleQuote: true },
  jsx: { parser: 'babel', plugins: ['babel', 'estree'], singleQuote: true },
  typescript: { parser: 'typescript', plugins: ['typescript', 'estree'], singleQuote: true },
  tsx: { parser: 'typescript', plugins: ['typescript', 'estree'], singleQuote: true },
  json: { parser: 'json', plugins: ['babel', 'estree'], singleQuote: false },
  jsonc: { parser: 'json', plugins: ['babel', 'estree'], singleQuote: false },
  css: { parser: 'css', plugins: ['postcss'], singleQuote: false },
  scss: { parser: 'scss', plugins: ['postcss'], singleQuote: false },
  less: { parser: 'less', plugins: ['postcss'], singleQuote: false },
  html: {
    parser: 'html',
    plugins: ['html', 'postcss', 'babel', 'estree', 'typescript'],
    singleQuote: false
  },
  vue: {
    parser: 'vue',
    plugins: ['html', 'postcss', 'babel', 'estree', 'typescript'],
    singleQuote: false
  },
  markdown: {
    parser: 'markdown',
    plugins: ['markdown', 'babel', 'estree', 'postcss', 'typescript', 'yaml'],
    singleQuote: false
  },
  yaml: { parser: 'yaml', plugins: ['yaml'], singleQuote: false }
}

function pluginFromModule(module: unknown): Plugin {
  let candidate: any = module
  for (let depth = 0; depth < 4; depth += 1) {
    if (
      candidate &&
      typeof candidate === 'object' &&
      (candidate.parsers || candidate.printers || candidate.languages)
    ) {
      return candidate as Plugin
    }
    if (candidate && typeof candidate === 'object' && 'default' in candidate) {
      candidate = candidate.default
    } else {
      break
    }
  }
  return (candidate ?? module) as Plugin
}

async function loadPlugin(id: PluginId): Promise<Plugin> {
  switch (id) {
    case 'babel':
      return pluginFromModule(await import('prettier/plugins/babel'))
    case 'estree':
      return pluginFromModule(await import('prettier/plugins/estree'))
    case 'postcss':
      return pluginFromModule(await import('prettier/plugins/postcss'))
    case 'html':
      return pluginFromModule(await import('prettier/plugins/html'))
    case 'markdown':
      return pluginFromModule(await import('prettier/plugins/markdown'))
    case 'yaml':
      return pluginFromModule(await import('prettier/plugins/yaml'))
    case 'typescript':
      return pluginFromModule(await import('prettier/plugins/typescript'))
    case 'php':
      return pluginFromModule(await import('@prettier/plugin-php/standalone'))
  }
}

function formatError(error: unknown): string {
  const candidate = error as {
    message?: string
    loc?: { start?: { line?: number; column?: number } }
  }
  const raw = candidate?.message ?? String(error)
  const firstLine = raw.split('\n')[0].trim()
  const line = candidate?.loc?.start?.line
  const column = candidate?.loc?.start?.column
  if (typeof line === 'number') {
    const base = firstLine.replace(/\s*\(\d+:\d+\)$/, '')
    return `Line ${line}, column ${(column ?? 0) + 1}: ${base}`
  }
  return firstLine || 'Format failed'
}

async function formatWithPrettier(
  content: string,
  languageId: EditorLanguageId,
  tabWidth: number,
  printWidth = 100
): Promise<string> {
  const plan = PRETTIER_PLANS[languageId]
  if (!plan) throw new Error('No formatter is available for this file type')

  const [prettier, plugins] = await Promise.all([
    import('prettier/standalone'),
    Promise.all(plan.plugins.map((id) => loadPlugin(id)))
  ])

  const options: Options & Record<string, unknown> = {
    parser: plan.parser,
    plugins,
    tabWidth,
    useTabs: false,
    printWidth,
    endOfLine: 'lf',
    singleQuote: plan.singleQuote,
    semi: true,
    trailingComma: 'all',
    bracketSpacing: true,
    arrowParens: 'always',
    proseWrap: 'preserve',
    htmlWhitespaceSensitivity: 'css',
    vueIndentScriptAndStyle: false,
    embeddedLanguageFormatting: 'auto',
    ...(languageId === 'php' ? { phpVersion: '8.4' } : {})
  }

  return prettier.format(content, options)
}

async function formatSql(content: string, tabWidth: number): Promise<string> {
  const { format } = await import('sql-formatter')
  const output = format(content, {
    language: 'sql',
    tabWidth,
    useTabs: false,
    keywordCase: 'upper',
    linesBetweenQueries: 1
  })
  const trimmed = output.replace(/\s+$/, '')
  return trimmed ? `${trimmed}\n` : ''
}

export async function formatContent(
  content: string,
  language: EditorLanguage,
  options: FormatOptions = {}
): Promise<FormatResult> {
  const tabWidth = options.tabWidth === 4 ? 4 : 2

  if (content.trim().length === 0) {
    return { ok: true, content }
  }

  if (language.formatter === 'none') {
    return {
      ok: false,
      content,
      error: `No formatter is available for ${language.name} files.`
    }
  }

  if (language.formatter === 'json') {
    const located = locateJsonError(content, false)
    if (located) {
      return {
        ok: false,
        content,
        error: `Line ${located.line}, column ${located.column}: ${located.message}`
      }
    }
    try {
      return {
        ok: true,
        content: await formatWithPrettier(content, 'json', tabWidth, 1)
      }
    } catch (error) {
      return { ok: false, content, error: formatError(error) }
    }
  }

  try {
    if (language.formatter === 'xml') {
      return { ok: true, content: formatXml(content, tabWidth) }
    }
    if (language.formatter === 'sql') {
      return { ok: true, content: await formatSql(content, tabWidth) }
    }
    return { ok: true, content: await formatWithPrettier(content, language.id, tabWidth) }
  } catch (error) {
    return { ok: false, content, error: formatError(error) }
  }
}
