const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const WIDGET_TYPES = [
  'terminal',
  'clock',
  'sysinfo',
  'cpu',
  'memory',
  'processes',
  'disk',
  'network',
  'filesystem',
  'hardware',
  'globe',
  'connections',
  'wifi',
  'battery',
  'thermal',
  'gpu',
  'git',
  'probes',
  'exec',
  'logtail',
  'notes',
  'launcher',
  'timer',
  'ambient',
  'docker',
  'weather',
  'ticker',
  'media',
  'calendar',
  'mail',
  'kubernetes',
  'cloud',
  'tailscale',
  'homeassistant',
  'keyboard',
  'themeeditor',
  'multiwindow',
  'soundfx',
  'vault',
  'serial'
]

function expandHome(value) {
  if (!value) return value
  if (value === '~') return os.homedir()
  if (value.startsWith('~/')) return path.join(os.homedir(), value.slice(2))
  return value
}

function argValue(argv, flag) {
  const index = argv.indexOf(flag)
  if (index < 0) return undefined
  const value = argv[index + 1]
  if (!value || value.startsWith('--')) return undefined
  return value
}

function positional(args) {
  const out = []
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg.startsWith('--')) {
      if (['--config', '--w', '--h', '--options'].includes(arg)) index += 1
      continue
    }
    out.push(arg)
  }
  return out
}

function stateDir() {
  return (
    process.env.ZSHELL_STATE_DIR ||
    path.join(os.homedir(), 'Library', 'Application Support', 'ZShell')
  )
}

function statePath() {
  return path.join(stateDir(), 'workspace.json')
}

function configPath(argv) {
  const explicit = argValue(argv, '--config')
  if (explicit) return path.resolve(process.cwd(), expandHome(explicit))
  if (process.env.ZSHELL_CONFIG) {
    return path.resolve(process.cwd(), expandHome(process.env.ZSHELL_CONFIG))
  }
  return path.join(stateDir(), 'config.json')
}

function readJson(file, label) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      throw new Error(`${label} not found at ${file}`)
    }
    throw new Error(`Cannot read ${label} at ${file}: ${error.message}`)
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const next = `${file}.tmp`
  fs.writeFileSync(next, `${JSON.stringify(value, null, 2)}\n`)
  fs.renameSync(next, file)
}

function readConfig(argv) {
  const file = configPath(argv)
  return { file, config: readJson(file, 'ZShell config') }
}

function readState() {
  try {
    const value = JSON.parse(fs.readFileSync(statePath(), 'utf8'))
    return typeof value.workspace === 'string' && value.workspace.trim()
      ? value.workspace.trim()
      : null
  } catch {
    return null
  }
}

function writeState(workspace) {
  writeJson(statePath(), { workspace: workspace || null })
}

function themeNames(appDir) {
  const names = new Set()
  const dirs = [
    path.join(appDir, 'themes'),
    path.join(stateDir(), 'themes')
  ]
  for (const dir of dirs) {
    try {
      for (const entry of fs.readdirSync(dir)) {
        if (entry.endsWith('.json')) names.add(entry.slice(0, -5))
      }
    } catch {
      // A missing theme directory is fine.
    }
  }
  return [...names].sort()
}

function listWidgets(config) {
  const widgets = Array.isArray(config.widgets) ? config.widgets : []
  if (widgets.length === 0) {
    console.log('No widgets in the base config.')
    return
  }
  for (const widget of widgets) {
    const grid = widget.grid || {}
    console.log(
      `${String(widget.id || widget.type).padEnd(16)} ${String(widget.type).padEnd(14)} ${grid.col || '?'},${grid.row || '?'} ${grid.w || '?'}x${grid.h || '?'}`
    )
  }
}

function findFreeCell(widgets, columns, rows, w, h) {
  const used = new Set()
  for (const widget of widgets) {
    const grid = widget.grid
    if (!grid) continue
    for (let c = grid.col; c < grid.col + grid.w; c += 1) {
      for (let r = grid.row; r < grid.row + grid.h; r += 1) {
        used.add(`${c},${r}`)
      }
    }
  }

  for (let row = 1; row <= rows - h + 1; row += 1) {
    for (let col = 1; col <= columns - w + 1; col += 1) {
      let free = true
      for (let c = col; c < col + w && free; c += 1) {
        for (let r = row; r < row + h; r += 1) {
          if (used.has(`${c},${r}`)) {
            free = false
            break
          }
        }
      }
      if (free) return { col, row, w, h }
    }
  }
  return null
}

function printWorkspaceHelp() {
  console.log(`Usage: zshell workspace [name|auto|list]

  zshell workspace            list workspaces and the current manual choice
  zshell workspace <name>     pin a workspace until you switch back to auto
  zshell workspace auto       follow the terminal working directory again
  zshell workspace list       list workspaces

The choice is stored in ${statePath()} and applies to a running ZShell immediately.`)
}

function workspaceCommand(argv, appDir) {
  const args = argv.slice(3)
  if (args.includes('--help') || args.includes('-h')) {
    printWorkspaceHelp()
    return
  }

  const { config } = readConfig(argv)
  const workspaces = Array.isArray(config.workspaces) ? config.workspaces : []
  const sub = positional(args)[0]

  if (!sub || sub === 'list') {
    const manual = readState()
    console.log(`Manual workspace: ${manual || 'auto'}`)
    if (workspaces.length === 0) {
      console.log('No workspaces configured. Add a "workspaces" array to config.json.')
      return
    }
    for (const workspace of workspaces) {
      const match = Array.isArray(workspace.match?.cwd)
        ? workspace.match.cwd.join(', ')
        : 'manual only'
      const count = Array.isArray(workspace.widgets) ? `${workspace.widgets.length} widgets` : 'base widgets'
      console.log(`  ${String(workspace.name).padEnd(16)} ${String(workspace.label || workspace.name).padEnd(18)} ${count}  ${match}`)
    }
    return
  }

  if (sub === 'auto') {
    writeState(null)
    console.log('Workspace set to auto. ZShell now follows the terminal cwd.')
    return
  }

  if (!workspaces.some((workspace) => workspace.name === sub)) {
    const names = workspaces.map((workspace) => workspace.name).join(', ') || '(none)'
    throw new Error(`Unknown workspace "${sub}". Available: ${names}`)
  }

  writeState(sub)
  console.log(`Workspace -> ${sub}. A running ZShell reloads it automatically.`)
}

function themeCommand(argv, appDir) {
  const args = argv.slice(3)
  if (args.includes('--help') || args.includes('-h')) {
    console.log(`Usage: zshell theme [name]

  zshell theme            print the current and available themes
  zshell theme <name>     switch the theme live in a running ZShell`)
    return
  }

  const { file, config } = readConfig(argv)
  const names = themeNames(appDir)
  const name = positional(args)[0]

  if (!name) {
    const current = config.app?.theme || 'tron'
    console.log(`Current theme: ${current}`)
    console.log(`Available: ${names.join(', ') || '(none found)'}`)
    return
  }

  if (names.length > 0 && !names.includes(name)) {
    throw new Error(`Unknown theme "${name}". Available: ${names.join(', ')}`)
  }

  config.app = { ...(config.app || {}), theme: name }
  writeJson(file, config)
  console.log(`Theme -> ${name}. A running ZShell reloads it automatically.`)
}

function widgetCommand(argv, appDir) {
  const args = argv.slice(3)
  if (args.includes('--help') || args.includes('-h')) {
    console.log(`Usage: zshell widget <list|add|remove>

  zshell widget list
  zshell widget add <type> [--w 3] [--h 2] [--options '{"seconds":true}']
  zshell widget remove <id>

Types: ${WIDGET_TYPES.join(', ')}`)
    return
  }

  const { file, config } = readConfig(argv)
  const argsPositional = positional(args)
  const sub = argsPositional[0] || 'list'
  const widgets = Array.isArray(config.widgets) ? config.widgets : []
  const columns = Number(config.layout?.columns) || 12
  const rows = Number(config.layout?.rows) || 8

  if (sub === 'list') {
    listWidgets(config)
    return
  }

  if (sub === 'add') {
    const type = argsPositional[1]
    if (!type || type.startsWith('--')) {
      throw new Error(`Usage: zshell widget add <type>. Types: ${WIDGET_TYPES.join(', ')}`)
    }
    if (!WIDGET_TYPES.includes(type)) {
      throw new Error(`Unknown widget type "${type}". Types: ${WIDGET_TYPES.join(', ')}`)
    }
    const w = Number(argValue(args, '--w') || 3)
    const h = Number(argValue(args, '--h') || 2)
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > columns || h > rows) {
      throw new Error(`Invalid size ${w}x${h} for a ${columns}x${rows} grid`)
    }
    const cell = findFreeCell(widgets, columns, rows, w, h)
    if (!cell) {
      throw new Error(`No free ${w}x${h} cell in the ${columns}x${rows} grid`)
    }
    const used = new Set(widgets.map((widget) => widget.id).filter(Boolean))
    let id = type
    let suffix = 2
    while (used.has(id)) {
      id = `${type}-${suffix}`
      suffix += 1
    }
    const rawOptions = argValue(args, '--options')
    let options
    if (rawOptions) {
      try {
        options = JSON.parse(rawOptions)
      } catch (error) {
        throw new Error(`Invalid --options JSON: ${error.message}`)
      }
    }
    const widget = { id, type, grid: cell }
    if (options) widget.options = options
    widgets.push(widget)
    config.widgets = widgets
    writeJson(file, config)
    console.log(`Added ${id} (${type}) at ${cell.col},${cell.row} ${cell.w}x${cell.h}.`)
    console.log('A running ZShell reloads the config automatically.')
    return
  }

  if (sub === 'remove') {
    const id = argsPositional[1]
    if (!id || id.startsWith('--')) throw new Error('Usage: zshell widget remove <id>')
    const next = widgets.filter((widget) => (widget.id || widget.type) !== id)
    if (next.length === widgets.length) throw new Error(`No widget with id "${id}"`)
    config.widgets = next
    writeJson(file, config)
    console.log(`Removed ${id}. A running ZShell reloads the config automatically.`)
    return
  }

  throw new Error(`Unknown widget command "${sub}". Use list, add or remove.`)
}

function runCli(argv, appDir) {
  const command = argv[2]
  if (!['workspace', 'theme', 'widget'].includes(command)) return false

  try {
    if (command === 'workspace') workspaceCommand(argv, appDir)
    else if (command === 'theme') themeCommand(argv, appDir)
    else widgetCommand(argv, appDir)
  } catch (error) {
    console.error(`[zshell] ${error.message}`)
    process.exitCode = 1
  }
  return true
}

module.exports = { runCli, WIDGET_TYPES }
