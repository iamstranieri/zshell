import type { WidgetInstance } from '../../shared/types'

export type WidgetOptionsUpdateResult = {
  ok: boolean
  error?: string
}

export type WidgetProps = {
  instance: WidgetInstance
  options: any
  onUpdateOptions?: (
    options: Record<string, unknown>
  ) => Promise<WidgetOptionsUpdateResult>
}
