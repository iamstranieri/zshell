import si from 'systeminformation'
import os from 'node:os'
import type { Domain } from '../shared/types'

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms)
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

let defaultIfaceCache: { ts: number; value: string } | null = null
let interfaceCache: { ts: number; value: Array<Record<string, unknown>> } | null = null
let staticCache: { ts: number; value: Record<string, unknown> } | null = null

async function defaultInterface(): Promise<string> {
  if (defaultIfaceCache && Date.now() - defaultIfaceCache.ts < 30000) {
    return defaultIfaceCache.value
  }
  const value = await withTimeout(si.networkInterfaceDefault(), 4000, 'networkInterfaceDefault')
  defaultIfaceCache = { ts: Date.now(), value }
  return value
}

async function interfaces(): Promise<Array<Record<string, unknown>>> {
  if (interfaceCache && Date.now() - interfaceCache.ts < 30000) {
    return interfaceCache.value
  }

  const raw = await withTimeout(si.networkInterfaces(), 5000, 'networkInterfaces')
  const list = Array.isArray(raw) ? raw : Object.values(raw)
  const value = list.map((entry) => {
    const iface = entry as Record<string, unknown>
    return {
      iface: iface.iface,
      ifaceName: iface.ifaceName,
      ip4: iface.ip4,
      ip6: iface.ip6,
      mac: iface.mac,
      internal: iface.internal,
      virtual: iface.virtual,
      operstate: iface.operstate,
      type: iface.type,
      speed: iface.speed
    }
  })
  interfaceCache = { ts: Date.now(), value }
  return value
}

async function staticData(): Promise<Record<string, unknown>> {
  if (staticCache && Date.now() - staticCache.ts < 60000) {
    return staticCache.value
  }

  const data = (await withTimeout(si.getStaticData(), 12000, 'getStaticData')) as unknown as Record<
    string,
    unknown
  >

  const value = {
    system: data.system,
    osInfo: data.os ?? data.osInfo,
    cpu: data.cpu,
    graphics: data.graphics,
    memLayout: data.memLayout,
    diskLayout: data.diskLayout,
    networkInterfaces: Array.isArray(data.net)
      ? data.net
      : Array.isArray(data.networkInterfaces)
        ? data.networkInterfaces
        : await interfaces(),
    users: await si.users().catch(() => []),
    user: process.env.USER ?? '',
    time: { uptime: os.uptime() },
    hostname: os.hostname()
  }

  staticCache = { ts: Date.now(), value }
  return value
}

export async function sampleDomain(domain: Domain): Promise<unknown> {
  switch (domain) {
    case 'load': {
      const load = await withTimeout(si.currentLoad(), 5000, 'currentLoad')
      return {
        currentLoad: load.currentLoad ?? 0,
        avgLoad: load.avgLoad ?? os.loadavg()[0] ?? 0,
        cpus: (load.cpus ?? []).map((core) => core.load ?? 0),
        loadavg: os.loadavg()
      }
    }

    case 'cpuSpeed': {
      const speed = await withTimeout(si.cpuCurrentSpeed(), 5000, 'cpuCurrentSpeed')
      return {
        min: speed.min ?? 0,
        max: speed.max ?? 0,
        avg: speed.avg ?? 0,
        cores: speed.cores ?? []
      }
    }

    case 'mem': {
      const mem = await withTimeout(si.mem(), 5000, 'mem')
      return {
        total: mem.total ?? 0,
        used: mem.used ?? 0,
        active: mem.active ?? 0,
        available: mem.available ?? 0,
        free: mem.free ?? 0,
        buffcache: mem.buffcache ?? 0,
        swaptotal: mem.swaptotal ?? 0,
        swapused: mem.swapused ?? 0,
        swapfree: mem.swapfree ?? 0
      }
    }

    case 'fs': {
      const [volumes, stats] = await Promise.all([
        withTimeout(si.fsSize(), 8000, 'fsSize'),
        withTimeout(si.fsStats(), 5000, 'fsStats').catch(() => null)
      ])

      return {
        volumes: (volumes ?? [])
          .filter((volume) => (volume.size ?? 0) > 0)
          .map((volume) => ({
            fs: volume.fs,
            mount: volume.mount,
            type: volume.type,
            size: volume.size,
            used: volume.used,
            available: volume.available,
            use: volume.use,
            rw: volume.rw
          })),
        io: stats
          ? {
              rx_sec: Math.max(0, stats.rx_sec ?? 0),
              wx_sec: Math.max(0, stats.wx_sec ?? 0),
              rx: stats.rx ?? 0,
              wx: stats.wx ?? 0
            }
          : { rx_sec: 0, wx_sec: 0, rx: 0, wx: 0 }
      }
    }

    case 'net': {
      const [stats, ifaceList, ifaceDefault] = await Promise.all([
        withTimeout(si.networkStats(), 6000, 'networkStats'),
        interfaces(),
        defaultInterface().catch(() => '')
      ])

      const list = Array.isArray(stats) ? stats : [stats]
      const ipByIface = new Map(ifaceList.map((entry) => [entry.iface, entry.ip4]))

      return {
        default: ifaceDefault,
        interfaces: list.map((entry) => ({
          iface: entry.iface,
          rx_sec: Math.max(0, entry.rx_sec ?? 0),
          tx_sec: Math.max(0, entry.tx_sec ?? 0),
          rx_bytes: entry.rx_bytes ?? 0,
          tx_bytes: entry.tx_bytes ?? 0,
          ip4: ipByIface.get(entry.iface) ?? ''
        }))
      }
    }

    case 'procs': {
      const data = await withTimeout(si.processes(), 12000, 'processes')
      const list = (data.list ?? [])
        .slice()
        .sort((a, b) => (b.cpu ?? 0) - (a.cpu ?? 0))
        .slice(0, 120)
        .map((process) => ({
          pid: process.pid,
          name: process.name,
          cpu: process.cpu ?? 0,
          mem: process.mem ?? 0,
          command: (process.command ?? '').slice(0, 140),
          user: process.user
        }))

      return { all: data.all ?? 0, running: data.running ?? 0, list }
    }

    case 'battery': {
      const battery = await withTimeout(si.battery(), 6000, 'battery')
      return {
        hasBattery: !!battery.hasBattery,
        percent: battery.percent ?? 0,
        isCharging: !!battery.isCharging,
        acConnected: !!battery.acConnected,
        timeRemaining: battery.timeRemaining ?? 0,
        cycleCount: battery.cycleCount ?? 0,
        designedCapacity: battery.designedCapacity ?? 0,
        maxCapacity: battery.maxCapacity ?? 0,
        currentCapacity: battery.currentCapacity ?? 0,
        voltage: battery.voltage ?? 0,
        manufacturer: battery.manufacturer,
        model: battery.model
      }
    }

    case 'temp': {
      try {
        const temperature = await withTimeout(si.cpuTemperature(), 5000, 'cpuTemperature')
        if (typeof temperature.main !== 'number' || temperature.main <= 0) {
          return { available: false, reason: 'No temperature sensor exposed' }
        }
        return {
          available: true,
          main: temperature.main,
          max: temperature.max ?? temperature.main,
          cores: temperature.cores ?? []
        }
      } catch (error) {
        return {
          available: false,
          reason: error instanceof Error ? error.message : 'Temperature unavailable'
        }
      }
    }

    case 'connections': {
      const connections = await withTimeout(
        si.networkConnections(),
        7000,
        'networkConnections'
      )
      return (connections ?? []).slice(0, 120).map((connection) => ({
        protocol: connection.protocol,
        localAddress: connection.localAddress,
        localPort: connection.localPort,
        peerAddress: connection.peerAddress,
        peerPort: connection.peerPort,
        state: connection.state,
        pid: connection.pid,
        process: connection.process
      }))
    }

    case 'wifi': {
      try {
        const wifi = await withTimeout(si.wifiConnections(), 6000, 'wifiConnections')
        if (!Array.isArray(wifi) || wifi.length === 0) {
          return { available: false, reason: 'macOS did not expose WiFi details' }
        }
        return {
          available: true,
          connections: wifi.map((connection) => ({
            iface: connection.iface,
            ssid: connection.ssid,
            bssid: connection.bssid,
            channel: connection.channel,
            frequency: connection.frequency,
            security: connection.security,
            signalLevel: connection.signalLevel,
            quality: connection.quality,
            txRate: connection.txRate
          }))
        }
      } catch (error) {
        return {
          available: false,
          reason: error instanceof Error ? error.message : 'WiFi unavailable'
        }
      }
    }

    case 'static': {
      return staticData()
    }

    default:
      throw new Error(`Unknown metric domain: ${domain}`)
  }
}
