import type { ComponentType } from 'react'
import type { WidgetProps } from './types'
import {
  ClockWidget,
  CpuWidget,
  DiskWidget,
  FilesystemWidget,
  HardwareWidget,
  MemoryWidget,
  NetworkWidget,
  ProcessesWidget,
  SysinfoWidget
} from './core'
import {
  AmbientWidget,
  BatteryWidget,
  GlobeWidget,
  GpuWidget,
  ThermalWidget,
  TimerWidget
} from './system'
import { ConnectionsWidget, WifiWidget } from './network'
import {
  DockerWidget,
  ExecWidget,
  GitWidget,
  KubernetesWidget,
  LauncherWidget,
  LogtailWidget,
  NotesWidget,
  ProbesWidget,
  TailscaleWidget
} from './ops'
import {
  CalendarWidget,
  CloudWidget,
  HomeAssistantWidget,
  MailWidget,
  MediaWidget,
  TickerWidget,
  WeatherWidget
} from './integrations'
import {
  KeyboardWidget,
  MultiwindowWidget,
  SoundfxWidget,
  ThemeEditorWidget
} from './special'
import { VaultWidget } from './vault'
import { SerialWidget } from './serial'
import { PortForwardWidget } from './portforward'

export const WIDGET_COMPONENTS: Record<string, ComponentType<WidgetProps>> = {
  clock: ClockWidget,
  sysinfo: SysinfoWidget,
  cpu: CpuWidget,
  memory: MemoryWidget,
  processes: ProcessesWidget,
  disk: DiskWidget,
  network: NetworkWidget,
  filesystem: FilesystemWidget,
  hardware: HardwareWidget,
  globe: GlobeWidget,
  battery: BatteryWidget,
  thermal: ThermalWidget,
  gpu: GpuWidget,
  ambient: AmbientWidget,
  timer: TimerWidget,
  connections: ConnectionsWidget,
  wifi: WifiWidget,
  git: GitWidget,
  probes: ProbesWidget,
  exec: ExecWidget,
  logtail: LogtailWidget,
  notes: NotesWidget,
  launcher: LauncherWidget,
  docker: DockerWidget,
  kubernetes: KubernetesWidget,
  tailscale: TailscaleWidget,
  weather: WeatherWidget,
  ticker: TickerWidget,
  media: MediaWidget,
  calendar: CalendarWidget,
  mail: MailWidget,
  cloud: CloudWidget,
  homeassistant: HomeAssistantWidget,
  keyboard: KeyboardWidget,
  themeeditor: ThemeEditorWidget,
  multiwindow: MultiwindowWidget,
  soundfx: SoundfxWidget,
  vault: VaultWidget,
  serial: SerialWidget,
  portforward: PortForwardWidget
}
