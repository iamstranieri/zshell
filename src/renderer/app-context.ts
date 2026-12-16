import { createContext, useContext } from 'react'
import type { AppConfig, AppInfo } from '../shared/types'

const InfoContext = createContext<AppInfo | null>(null)
const ConfigContext = createContext<AppConfig | null>(null)
const WidgetConfigContext = createContext<(() => void) | null>(null)

export const InfoProvider = InfoContext.Provider
export const ConfigProvider = ConfigContext.Provider
export const WidgetConfigProvider = WidgetConfigContext.Provider

export function useInfo(): AppInfo {
  const info = useContext(InfoContext)
  if (!info) throw new Error('InfoProvider is missing')
  return info
}

export function useConfig(): AppConfig {
  const config = useContext(ConfigContext)
  if (!config) throw new Error('ConfigProvider is missing')
  return config
}

export function useWidgetConfig(): (() => void) | null {
  return useContext(WidgetConfigContext)
}
