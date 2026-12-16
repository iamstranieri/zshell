import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  Menu,
  powerMonitor,
  shell
} from 'electron'
import type { MenuItemConstructorOptions } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CH } from '../shared/channels'
import type {
  AppInfo,
  EditCommand,
  ExecRequest,
  FsWriteOptions,
  HttpGetRequest,
  MediaControl,
  PtyCreateOptions,
  SerialOpenInput,
  VaultHostInput,
  VaultHostOsInput,
  VaultKeyGenerateInput,
  VaultKeyTextInput,
  VaultPayload,
  VaultResult,
  VaultScanInput,
  VaultSnippetInput
} from '../shared/types'
import {
  getConfigPath,
  getConfigPayload,
  getHome,
  initConfig,
  openConfig,
  reloadConfig,
  saveConfig,
  activateWorkspace
} from './config'
import { listThemes } from './themes'
import { checkForUpdate } from './update'
import {
  removeWindow,
  setSuspended,
  setWindowVisible,
  subscribe as subscribeMetric,
  unsubscribe as unsubscribeMetric
} from './sampler'
import {
  armPtyPassword,
  createPty,
  disposeAll,
  disposeForWindow,
  disposePty,
  ptyIsRemote,
  ptyRemoteInfo,
  resizePty,
  writePty
} from './pty'
import {
  controlMedia,
  getMedia,
  httpGet,
  httpProbe,
  listDir,
  runExec,
  tailFile
} from './integrations'
import { runDoctor } from './doctor'
import { readTextFile, writeTextFile } from './files'
import {
  closeSerial,
  disposeSerialForWindow,
  listSerialPorts,
  openSerial,
  writeSerial
} from './serial'
import { completeOnboarding, getOnboardingStatus } from './onboarding'
import {
  deleteHost,
  deleteKey,
  deleteSnippet,
  generateKey,
  getHostPassword,
  getVaultPayload,
  importKey,
  importKeyText,
  importSshConfig,
  removeKnownHosts,
  saveHost,
  saveSnippet,
  scanKnownHost,
  setHostOs
} from './vault'

const startedAt = Date.now()
const doctorMode = process.argv.includes('--doctor')
const versionMode = process.argv.includes('--version')
const focusMode = process.argv.includes('--focus')

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag)
  if (index < 0) return undefined
  const value = process.argv[index + 1]
  if (!value || value.startsWith('--')) return undefined
  return value
}

app.setName('ZShell')
process.title = 'ZShell'

if (!app.isPackaged && process.env.ZSHELL_DEBUG_PORT) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env.ZSHELL_DEBUG_PORT)
}

if (versionMode) {
  console.log(`zshell ${app.getVersion()} (runtime ${process.versions.electron})`)
  process.exit(0)
}

if (!doctorMode && !app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}

let mainWindow: BrowserWindow | null = null

function focusMainWindow(): BrowserWindow | null {
  const windows = BrowserWindow.getAllWindows().filter((window) => !window.isDestroyed())
  const target =
    mainWindow && !mainWindow.isDestroyed() ? mainWindow : windows[0]
  if (!target) return null
  if (target.isMinimized()) target.restore()
  if (!target.isVisible()) target.show()
  target.focus()
  return target
}

app.on('second-instance', (_event, commandLine) => {
  const target = focusMainWindow()
  if (
    target &&
    !target.isDestroyed() &&
    Array.isArray(commandLine) &&
    commandLine.includes('--onboarding')
  ) {
    target.webContents.send(CH.uiOnboarding)
  }
})

function broadcastConfig(payload: ReturnType<typeof getConfigPayload>): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(CH.configChanged, payload)
  }
}

function broadcastVault(payload: VaultPayload): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(CH.vaultChanged, payload)
  }
}

function sendToFocused(channel: string): void {
  const window = BrowserWindow.getFocusedWindow()
  if (window && !window.isDestroyed()) window.webContents.send(channel)
}

function sendEditCommand(command: EditCommand): void {
  const window = BrowserWindow.getFocusedWindow()
  if (window && !window.isDestroyed()) window.webContents.send(CH.editCommand, command)
}

function createWindow(detached?: string): BrowserWindow {
  const config = getConfigPayload().config
  const width = detached ? 760 : config.app.window.width
  const height = detached ? 600 : config.app.window.height

  const window = new BrowserWindow({
    width,
    height,
    minWidth: detached ? 360 : 1100,
    minHeight: detached ? 240 : 700,
    show: false,
    backgroundColor: '#05080d',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 16 },
    fullscreenable: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  })

  if (!detached) mainWindow = window

  const wcId = window.webContents.id
  const devUrl = process.env.ELECTRON_RENDERER_URL
  const query = new URLSearchParams()
  if (detached) query.set('detached', detached)
  else if (focusMode) query.set('focus', '1')
  const suffix = query.toString()

  if (devUrl) {
    window.loadURL(suffix ? `${devUrl}?${suffix}` : devUrl)
  } else {
    const indexFile = path.join(__dirname, '../renderer/index.html')
    window.loadFile(indexFile, suffix ? { query: Object.fromEntries(query) } : undefined)
  }

  window.once('ready-to-show', () => {
    if (!detached && config.app.window.fullscreen) window.setFullScreen(true)
    window.show()
  })

  window.on('show', () => setWindowVisible(wcId, true))
  window.on('restore', () => setWindowVisible(wcId, true))
  window.on('focus', () => setWindowVisible(wcId, true))
  window.on('hide', () => setWindowVisible(wcId, false))
  window.on('minimize', () => setWindowVisible(wcId, false))

  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
    removeWindow(wcId)
    disposeForWindow(wcId)
    disposeSerialForWindow(wcId)
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  window.webContents.on('context-menu', (_event, params) => {
    const flags = params.editFlags
    const template: MenuItemConstructorOptions[] = []
    if (params.isEditable) {
      template.push(
        { label: 'Cut', role: 'cut', enabled: flags.canCut },
        { label: 'Copy', role: 'copy', enabled: flags.canCopy },
        { label: 'Paste', role: 'paste', enabled: flags.canPaste },
        { type: 'separator' },
        { label: 'Select All', role: 'selectAll', enabled: flags.canSelectAll }
      )
    } else if (params.selectionText && params.selectionText.trim().length > 0) {
      template.push(
        { label: 'Copy', role: 'copy', enabled: flags.canCopy },
        { type: 'separator' },
        { label: 'Select All', role: 'selectAll', enabled: flags.canSelectAll }
      )
    }
    if (template.length > 0) {
      Menu.buildFromTemplate(template).popup({ window })
    }
  })

  window.webContents.on('will-navigate', (event) => {
    event.preventDefault()
  })

  window.webContents.on('render-process-gone', (_event, details) => {
    console.error('[zshell] renderer gone:', details.reason)
  })

  return window
}

let ipcRegistered = false

function registerIpc(): void {
  if (ipcRegistered) return
  ipcRegistered = true

  ipcMain.handle(CH.configGet, () => getConfigPayload())
  ipcMain.handle(CH.configReload, () => reloadConfig())
  ipcMain.handle(CH.configSave, (_event, config: unknown) => saveConfig(config))
  ipcMain.handle(CH.configOpen, () => openConfig())
  ipcMain.handle(CH.workspaceActivate, (_event, manual: string | null) =>
    activateWorkspace(typeof manual === 'string' ? manual : null)
  )
  ipcMain.handle(CH.themesList, () => listThemes())

  ipcMain.handle(CH.appInfo, (): AppInfo => ({
    home: getHome(),
    hostname: os.hostname(),
    platform: process.platform,
    arch: process.arch,
    version: app.getVersion(),
    electron: process.versions.electron,
    node: process.versions.node,
    configPath: getConfigPath(),
    userData: app.getPath('userData'),
    startedAt
  }))

  ipcMain.handle(CH.appOnboarding, () =>
    getOnboardingStatus(getConfigPath(), process.argv.includes('--onboarding'))
  )
  ipcMain.handle(CH.appOnboardingComplete, () => completeOnboarding(getConfigPath()))

  ipcMain.handle(CH.appUpdateCheck, (_event, force: boolean) => checkForUpdate(!!force))

  ipcMain.handle(CH.appOpenExternal, async (_event, url: string) => {
    if (typeof url !== 'string') return
    if (!url.startsWith('http://') && !url.startsWith('https://')) return
    await shell.openExternal(url)
  })

  ipcMain.handle(CH.clipboardRead, () => clipboard.readText())
  ipcMain.handle(CH.clipboardWrite, (_event, text: string) => {
    clipboard.writeText(String(text ?? ''))
  })

  ipcMain.handle(CH.ptyCreate, (event, options: PtyCreateOptions) => {
    return createPty(event.sender.id, options)
  })
  ipcMain.on(CH.ptyInput, (_event, id: string, data: string) => writePty(id, data))
  ipcMain.on(CH.ptyResize, (_event, id: string, cols: number, rows: number) =>
    resizePty(id, cols, rows)
  )
  ipcMain.on(CH.ptyDispose, (_event, id: string) => disposePty(id))
  ipcMain.handle(CH.ptyRemote, (_event, id: string) => ptyIsRemote(String(id ?? '')))
  ipcMain.handle(CH.ptyRemoteInfo, (_event, id: string) =>
    ptyRemoteInfo(String(id ?? ''))
  )

  ipcMain.on(
    CH.metricsSubscribe,
    (event, id: string, domain: string, interval: number) => {
      if (typeof id !== 'string' || typeof domain !== 'string') return
      const valid = [
        'load',
        'cpuSpeed',
        'mem',
        'fs',
        'net',
        'procs',
        'battery',
        'temp',
        'connections',
        'wifi',
        'static'
      ]
      if (!valid.includes(domain)) return
      subscribeMetric(
        id,
        domain as Parameters<typeof subscribeMetric>[1],
        Math.max(250, Math.min(3600000, Number(interval) || 1000)),
        event.sender.id
      )
    }
  )
  ipcMain.on(CH.metricsUnsubscribe, (_event, id: string) => unsubscribeMetric(id))

  ipcMain.handle(CH.execRun, (_event, request: ExecRequest) => runExec(request))
  ipcMain.handle(CH.httpGet, (_event, request: HttpGetRequest) => httpGet(request))
  ipcMain.handle(CH.httpProbe, (_event, url: string, timeout?: number) =>
    httpProbe(url, timeout)
  )
  ipcMain.handle(CH.fsList, (_event, target: string, showHidden: boolean) =>
    listDir(target, showHidden)
  )
  ipcMain.handle(CH.fsTail, (_event, target: string, maxLines: number) =>
    tailFile(target, maxLines)
  )
  ipcMain.handle(CH.fsRead, (_event, target: string) => readTextFile(target))
  ipcMain.handle(
    CH.fsWrite,
    (_event, target: string, content: string, options?: FsWriteOptions) =>
      writeTextFile(target, content, options)
  )

  ipcMain.handle(CH.mediaGet, (_event, player: string) => getMedia(player))
  ipcMain.handle(CH.mediaControl, (_event, player: string, action: MediaControl) =>
    controlMedia(player, action)
  )

  ipcMain.handle(CH.windowDetach, (_event, id: string) => {
    if (typeof id !== 'string' || !id) return
    createWindow(id)
  })

  ipcMain.on(CH.windowClose, (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })
  ipcMain.on(CH.windowMinimize, (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })
  ipcMain.on(CH.windowFullscreen, (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return
    window.setFullScreen(!window.isFullScreen())
  })

  ipcMain.handle(CH.serialList, () => listSerialPorts())
  ipcMain.handle(CH.serialOpen, (event, input: SerialOpenInput) =>
    openSerial(event.sender.id, input)
  )
  ipcMain.handle(CH.serialWrite, (_event, id: string, data: string) =>
    writeSerial(String(id ?? ''), data)
  )
  ipcMain.handle(CH.serialClose, (_event, id: string) => closeSerial(String(id ?? '')))

  const vaultCall = async (
    operation: () => Promise<VaultResult>
  ): Promise<VaultResult> => {
    try {
      const result = await operation()
      if (result.payload) broadcastVault(result.payload)
      return result
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Vault operation failed',
        payload: await getVaultPayload()
      }
    }
  }

  ipcMain.handle(CH.vaultGet, () => getVaultPayload())
  ipcMain.handle(CH.vaultSaveHost, (_event, input: VaultHostInput) =>
    vaultCall(() => saveHost(input))
  )
  ipcMain.handle(CH.vaultSetHostOs, (_event, input: VaultHostOsInput) =>
    vaultCall(() => setHostOs(input))
  )
  ipcMain.handle(
    CH.vaultArmPassword,
    (_event, hostId: string, sessionId: string) => {
      const password = getHostPassword(String(hostId ?? ''))
      if (!password) return false
      return armPtyPassword(String(sessionId ?? ''), password)
    }
  )
  ipcMain.handle(CH.vaultDeleteHost, (_event, id: string) =>
    vaultCall(() => deleteHost(String(id ?? '')))
  )
  ipcMain.handle(CH.vaultSaveSnippet, (_event, input: VaultSnippetInput) =>
    vaultCall(() => saveSnippet(input))
  )
  ipcMain.handle(CH.vaultDeleteSnippet, (_event, id: string) =>
    vaultCall(() => deleteSnippet(String(id ?? '')))
  )
  ipcMain.handle(CH.vaultImportSshConfig, () => vaultCall(() => importSshConfig()))
  ipcMain.handle(CH.vaultImportKey, (event) =>
    vaultCall(() => importKey(BrowserWindow.fromWebContents(event.sender)))
  )
  ipcMain.handle(CH.vaultImportKeyText, (_event, input: VaultKeyTextInput) =>
    vaultCall(() => importKeyText(input))
  )
  ipcMain.handle(CH.vaultGenerateKey, (_event, input: VaultKeyGenerateInput) =>
    vaultCall(() => generateKey(input))
  )
  ipcMain.handle(CH.vaultDeleteKey, (_event, id: string) =>
    vaultCall(() => deleteKey(String(id ?? '')))
  )
  ipcMain.handle(CH.vaultRemoveKnownHosts, (_event, lines: string[]) =>
    vaultCall(() => removeKnownHosts(Array.isArray(lines) ? lines : []))
  )
  ipcMain.handle(CH.vaultScanKnownHost, (_event, input: VaultScanInput) =>
    vaultCall(() => scanKnownHost(input))
  )
}

function buildMenu(): void {
  const template: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { label: 'Open Config', accelerator: 'CmdOrCtrl+,', click: () => openConfig() },
        {
          label: 'Settings',
          accelerator: 'CmdOrCtrl+Shift+,',
          click: () => sendToFocused(CH.uiSettings)
        },
        {
          label: 'Reload Config',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => reloadConfig()
        },
        {
          label: 'Focus Mode',
          accelerator: 'CmdOrCtrl+Shift+F',
          click: () => sendToFocused(CH.uiFocusToggle)
        },
        {
          label: 'Workspaces',
          accelerator: 'CmdOrCtrl+Shift+P',
          click: () => sendToFocused(CH.uiWorkspacePicker)
        },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'CommandOrControl+Z', click: () => sendEditCommand('undo') },
        { label: 'Redo', accelerator: 'Shift+CommandOrControl+Z', click: () => sendEditCommand('redo') },
        { type: 'separator' },
        { label: 'Cut', accelerator: 'CommandOrControl+X', click: () => sendEditCommand('cut') },
        { label: 'Copy', accelerator: 'CommandOrControl+C', click: () => sendEditCommand('copy') },
        { label: 'Paste', accelerator: 'CommandOrControl+V', click: () => sendEditCommand('paste') },
        { label: 'Paste and Match Style', accelerator: 'Shift+CommandOrControl+V', click: () => sendEditCommand('pasteAndMatchStyle') },
        { label: 'Delete', click: () => sendEditCommand('delete') },
        { label: 'Select All', accelerator: 'CommandOrControl+A', click: () => sendEditCommand('selectAll') }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'togglefullscreen' },
        {
          label: 'Close Window',
          accelerator: 'CmdOrCtrl+Shift+W',
          click: () => BrowserWindow.getFocusedWindow()?.close()
        },
        ...(app.isPackaged
          ? []
          : ([{ role: 'toggleDevTools' }] as MenuItemConstructorOptions[]))
      ]
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

void app.whenReady().then(async () => {
  app.setAboutPanelOptions({
    applicationName: 'ZShell',
    applicationVersion: app.getVersion(),
    version: process.versions.electron,
    credits: 'Sci-fi Zsh terminal and system monitor.'
  })

  if (process.platform === 'darwin' && app.dock) {
    const iconPath = path.join(app.getAppPath(), 'assets', 'icon.png')
    if (fs.existsSync(iconPath)) app.dock.setIcon(iconPath)
  }

  if (doctorMode) {
    const code = await runDoctor()
    setTimeout(() => app.exit(code), 100)
    return
  }

  registerIpc()

  initConfig(
    { configPath: argValue('--config'), preset: argValue('--preset') },
    broadcastConfig
  )

  buildMenu()
  createWindow()

  powerMonitor.on('suspend', () => setSuspended(true))
  powerMonitor.on('resume', () => setSuspended(false))
  powerMonitor.on('lock-screen', () => setSuspended(true))
  powerMonitor.on('unlock-screen', () => setSuspended(false))

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
      return
    }
    focusMainWindow()
  })

  app.on('before-quit', () => {
    disposeAll()
  })

  app.on('window-all-closed', () => {
    app.quit()
  })

  if (fs.existsSync(getConfigPath())) {
    console.log(`[zshell] config: ${getConfigPath()}`)
  }
})

process.on('uncaughtException', (error) => {
  console.error('[zshell] uncaught exception:', error)
})

process.on('unhandledRejection', (reason) => {
  console.error('[zshell] unhandled rejection:', reason)
})
