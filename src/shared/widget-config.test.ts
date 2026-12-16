import { describe, expect, it } from 'vitest'
import { WIDGETS } from './widget-defs'
import {
  WIDGET_CONFIG_SPECS,
  getWidgetConfigFields,
  sanitizeWidgetOptions
} from './widget-config'

describe('widget config specs', () => {
  it('targets known widget types and schema keys', () => {
    for (const [type, fields] of Object.entries(WIDGET_CONFIG_SPECS)) {
      const definition = WIDGETS[type]
      expect(definition, type).toBeTruthy()
      const shape = (definition.schema as unknown as { shape: Record<string, unknown> }).shape
      const seen = new Set<string>()
      for (const field of fields) {
        expect(seen.has(field.key), `${type}.${field.key} duplicate`).toBe(false)
        seen.add(field.key)
        expect(Object.prototype.hasOwnProperty.call(shape, field.key), `${type}.${field.key}`).toBe(
          true
        )
        if (field.kind === 'select' || field.kind === 'checklist') {
          expect(field.options.length, `${type}.${field.key} options`).toBeGreaterThan(0)
        }
        if (field.kind === 'items') {
          const fieldKeys = new Set(field.fields.map((sub) => sub.key))
          for (const sub of field.fields) {
            expect(fieldKeys.has(sub.key)).toBe(true)
            if (sub.kind === 'select') expect(sub.options?.length ?? 0).toBeGreaterThan(0)
          }
          for (const key of Object.keys(field.newItem)) {
            expect(fieldKeys.has(key), `${type}.${field.key}.newItem.${key}`).toBe(true)
          }
        }
      }
    }
  })

  it('returns fields only for configurable widget types', () => {
    expect(getWidgetConfigFields('clock')?.length).toBeGreaterThan(0)
    expect(getWidgetConfigFields('portforward')).toBeNull()
    expect(getWidgetConfigFields('terminal')).toBeNull()
    expect(getWidgetConfigFields('missing')).toBeNull()
  })

  it('covers most non-terminal widget types', () => {
    const types = Object.keys(WIDGET_CONFIG_SPECS)
    expect(types.length).toBeGreaterThanOrEqual(35)
    expect(types).toContain('serial')
    expect(types).toContain('vault')
    expect(types).toContain('probes')
    expect(types).toContain('launcher')
    expect(types).toContain('git')
  })
})

describe('sanitizeWidgetOptions', () => {
  it('trims tag arrays and drops empty entries', () => {
    const fields = getWidgetConfigFields('clock')!
    const result = sanitizeWidgetOptions(fields, {
      seconds: true,
      format24: true,
      showDate: true,
      zones: ['  Europe/Rome ', '', 'America/New_York  ', 42]
    })
    expect(result.zones).toEqual(['Europe/Rome', 'America/New_York', '42'])
    expect(result.seconds).toBe(true)
  })

  it('cleans list items and removes optional empty fields', () => {
    const fields = getWidgetConfigFields('probes')!
    const result = sanitizeWidgetOptions(fields, {
      targets: [
        { name: ' API ', url: ' https://example.com/health ', expect: '200' },
        { name: 'Site', url: 'https://example.com', expect: '' },
        { name: 'NoExpect', url: 'https://example.com', expect: undefined }
      ],
      timeout: '3000'
    })
    expect(result).toEqual({
      targets: [
        { name: 'API', url: 'https://example.com/health', expect: 200 },
        { name: 'Site', url: 'https://example.com' },
        { name: 'NoExpect', url: 'https://example.com' }
      ],
      timeout: 3000
    })
  })

  it('converts numeric select values to numbers', () => {
    const fields = getWidgetConfigFields('serial')!
    const result = sanitizeWidgetOptions(fields, {
      baudRate: '115200',
      dataBits: '8',
      stopBits: '1',
      charset: 'utf-8',
      flowControl: 'none',
      parity: 'none',
      port: '/dev/cu.usbserial-0001'
    })
    expect(result.baudRate).toBe(115200)
    expect(result.dataBits).toBe(8)
    expect(result.stopBits).toBe(1)
    expect(typeof result.baudRate).toBe('number')
  })

  it('drops cleared top-level numbers so defaults apply on reload', () => {
    const fields = getWidgetConfigFields('cpu')!
    const result = sanitizeWidgetOptions(fields, {
      perCore: true,
      warnAt: '',
      interval: '2500',
      history: undefined
    })
    expect('warnAt' in result).toBe(false)
    expect('history' in result).toBe(false)
    expect(result.interval).toBe(2500)
  })

  it('preserves keys that are not rendered by the config form', () => {
    const fields = getWidgetConfigFields('sysinfo')!
    const result = sanitizeWidgetOptions(fields, {
      sections: ['host'],
      showUser: true,
      extraUnrendered: 'keep'
    })
    expect(result.showUser).toBe(true)
    expect(result.extraUnrendered).toBe('keep')
  })
})
