import {
  contextBridge,
  ipcRenderer,
  webUtils,
  type IpcRendererEvent
} from 'electron'
import { CH } from '../shared/channels'
import type {
  ConfigPayload,
  EditCommand,
  Domain,
  ExecRequest,
  FsWriteOptions,
  HttpGetRequest,
  MediaControl,
  MetricSample,
  PtyCreateOptions,
  PtyCwdEvent,
  PtyDataEvent,
  PtyExitEvent,
  SerialDataEvent,
  SerialClosedEvent,
  SerialOpenInput,
  VaultHostInput,
  VaultHostOsInput,
  VaultKeyGenerateInput,
  VaultKeyTextInput,
  VaultPayload,
  VaultScanInput,
  VaultSnippetInput,
  ZShellApi
} from '../shared/types'

function on<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: ZShellApi = {
  config: {
    get: () => ipcRenderer.invoke(CH.configGet),
    reload: () => ipcRenderer.invoke(CH.configReload),
    save: (config) => ipcRenderer.invoke(CH.configSave, config),
    open: () => ipcRenderer.invoke(CH.configOpen),
    onChanged: (callback: (payload: ConfigPayload) => void) =>
      on<ConfigPayload>(CH.configChanged, callback)
  },
  workspace: {
    activate: (manual: string | null) =>
      ipcRenderer.invoke(CH.workspaceActivate, manual)
  },
  themes: {
    list: () => ipcRenderer.invoke(CH.themesList)
  },
  update: {
    check: (force = false) => ipcRenderer.invoke(CH.appUpdateCheck, force)
  },
  app: {
    info: () => ipcRenderer.invoke(CH.appInfo),
    openExternal: (url: string) => ipcRenderer.invoke(CH.appOpenExternal, url),
    clipboardRead: () => ipcRenderer.invoke(CH.clipboardRead),
    clipboardWrite: (text: string) => ipcRenderer.invoke(CH.clipboardWrite, text),
    getPathForFile: (file: File) => {
      try {
        return webUtils.getPathForFile(file)
      } catch {
        return ''
      }
    },
    detachWidget: (id: string) => ipcRenderer.invoke(CH.windowDetach, id),
    onboarding: () => ipcRenderer.invoke(CH.appOnboarding),
    completeOnboarding: () => ipcRenderer.invoke(CH.appOnboardingComplete),
    onFocusToggle: (callback: () => void) => on<void>(CH.uiFocusToggle, callback),
    onWorkspacePicker: (callback: () => void) =>
      on<void>(CH.uiWorkspacePicker, callback),
    onSettings: (callback: () => void) => on<void>(CH.uiSettings, callback),
    onOpenOnboarding: (callback: () => void) => on<void>(CH.uiOnboarding, callback),
    onEditCommand: (callback: (command: EditCommand) => void) =>
      on<EditCommand>(CH.editCommand, callback)
  },
  pty: {
    create: (options: PtyCreateOptions) => ipcRenderer.invoke(CH.ptyCreate, options),
    input: (id: string, data: string) => ipcRenderer.send(CH.ptyInput, id, data),
    resize: (id: string, cols: number, rows: number) =>
      ipcRenderer.send(CH.ptyResize, id, cols, rows),
    dispose: (id: string) => ipcRenderer.send(CH.ptyDispose, id),
    onData: (callback: (event: PtyDataEvent) => void) => on<PtyDataEvent>(CH.ptyData, callback),
    onExit: (callback: (event: PtyExitEvent) => void) => on<PtyExitEvent>(CH.ptyExit, callback),
    onCwd: (callback: (event: PtyCwdEvent) => void) => on<PtyCwdEvent>(CH.ptyCwd, callback),
    isRemote: (id: string) => ipcRenderer.invoke(CH.ptyRemote, id),
    remoteInfo: (id: string) => ipcRenderer.invoke(CH.ptyRemoteInfo, id)
  },
  metrics: {
    subscribe: (id: string, domain: Domain, interval: number) =>
      ipcRenderer.send(CH.metricsSubscribe, id, domain, interval),
    unsubscribe: (id: string) => ipcRenderer.send(CH.metricsUnsubscribe, id),
    onData: (callback: (sample: MetricSample) => void) =>
      on<MetricSample>(CH.metricsData, callback)
  },
  exec: {
    run: (request: ExecRequest) => ipcRenderer.invoke(CH.execRun, request)
  },
  http: {
    get: (request: HttpGetRequest) => ipcRenderer.invoke(CH.httpGet, request),
    probe: (url: string, timeout?: number) =>
      ipcRenderer.invoke(CH.httpProbe, url, timeout)
  },
  fs: {
    list: (path: string, showHidden: boolean) =>
      ipcRenderer.invoke(CH.fsList, path, showHidden),
    tail: (path: string, maxLines: number) =>
      ipcRenderer.invoke(CH.fsTail, path, maxLines),
    read: (path: string) => ipcRenderer.invoke(CH.fsRead, path),
    write: (path: string, content: string, options?: FsWriteOptions) =>
      ipcRenderer.invoke(CH.fsWrite, path, content, options)
  },
  media: {
    get: (player: string) => ipcRenderer.invoke(CH.mediaGet, player),
    control: (player: string, action: MediaControl) =>
      ipcRenderer.invoke(CH.mediaControl, player, action)
  },
  window: {
    detach: (id: string) => ipcRenderer.invoke(CH.windowDetach, id),
    close: () => ipcRenderer.send(CH.windowClose),
    minimize: () => ipcRenderer.send(CH.windowMinimize),
    toggleFullscreen: () => ipcRenderer.send(CH.windowFullscreen)
  },
  serial: {
    list: () => ipcRenderer.invoke(CH.serialList),
    open: (input: SerialOpenInput) => ipcRenderer.invoke(CH.serialOpen, input),
    write: (id: string, data: string) => ipcRenderer.invoke(CH.serialWrite, id, data),
    close: (id: string) => ipcRenderer.invoke(CH.serialClose, id),
    onData: (callback: (event: SerialDataEvent) => void) =>
      on<SerialDataEvent>(CH.serialData, callback),
    onClosed: (callback: (event: SerialClosedEvent) => void) =>
      on<SerialClosedEvent>(CH.serialClosed, callback)
  },
  vault: {
    get: () => ipcRenderer.invoke(CH.vaultGet),
    saveHost: (input: VaultHostInput) => ipcRenderer.invoke(CH.vaultSaveHost, input),
    setHostOs: (input: VaultHostOsInput) =>
      ipcRenderer.invoke(CH.vaultSetHostOs, input),
    armPassword: (hostId: string, sessionId: string) =>
      ipcRenderer.invoke(CH.vaultArmPassword, hostId, sessionId),
    deleteHost: (id: string) => ipcRenderer.invoke(CH.vaultDeleteHost, id),
    saveSnippet: (input: VaultSnippetInput) =>
      ipcRenderer.invoke(CH.vaultSaveSnippet, input),
    deleteSnippet: (id: string) => ipcRenderer.invoke(CH.vaultDeleteSnippet, id),
    importSshConfig: () => ipcRenderer.invoke(CH.vaultImportSshConfig),
    importKey: () => ipcRenderer.invoke(CH.vaultImportKey),
    importKeyText: (input: VaultKeyTextInput) =>
      ipcRenderer.invoke(CH.vaultImportKeyText, input),
    generateKey: (input: VaultKeyGenerateInput) =>
      ipcRenderer.invoke(CH.vaultGenerateKey, input),
    deleteKey: (id: string) => ipcRenderer.invoke(CH.vaultDeleteKey, id),
    removeKnownHosts: (lines: string[]) =>
      ipcRenderer.invoke(CH.vaultRemoveKnownHosts, lines),
    scanKnownHost: (input: VaultScanInput) =>
      ipcRenderer.invoke(CH.vaultScanKnownHost, input),
    onChanged: (callback: (payload: VaultPayload) => void) =>
      on<VaultPayload>(CH.vaultChanged, callback)
  }
}

contextBridge.exposeInMainWorld('zshell', api)
