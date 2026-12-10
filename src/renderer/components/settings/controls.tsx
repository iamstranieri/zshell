import { useState, type ReactElement, type ReactNode } from 'react'

export function SettingsField({
  label,
  hint,
  children,
  wide
}: {
  label: string
  hint?: string
  children: ReactNode
  wide?: boolean
}): ReactElement {
  return (
    <label className={wide ? 'settings-field is-wide' : 'settings-field'}>
      <span className="settings-label">{label}</span>
      {children}
      {hint ? <span className="settings-hint">{hint}</span> : null}
    </label>
  )
}

export function TextInput({
  value,
  onChange,
  placeholder,
  mono,
  maxLength
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  mono?: boolean
  maxLength?: number
}): ReactElement {
  return (
    <input
      className={mono ? 'settings-input mono' : 'settings-input'}
      value={value}
      placeholder={placeholder}
      maxLength={maxLength}
      spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1
}: {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
}): ReactElement {
  return (
    <input
      className="settings-input mono"
      type="number"
      value={Number.isFinite(value) ? value : 0}
      min={min}
      max={max}
      step={step}
      onChange={(event) => {
        const next = Number(event.target.value)
        onChange(Number.isFinite(next) ? next : 0)
      }}
    />
  )
}

export function Toggle({
  checked,
  onChange,
  label
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
}): ReactElement {
  return (
    <label className="settings-check">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  )
}

export function Select({
  value,
  onChange,
  children
}: {
  value: string
  onChange: (value: string) => void
  children: ReactNode
}): ReactElement {
  return (
    <select
      className="settings-input"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {children}
    </select>
  )
}

export function CsvField({
  value,
  onChange,
  placeholder
}: {
  value: string[]
  onChange: (value: string[]) => void
  placeholder?: string
}): ReactElement {
  const [text, setText] = useState(() => value.join(', '))

  return (
    <input
      className="settings-input mono"
      value={text}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(event) => {
        setText(event.target.value)
        onChange(
          event.target.value
            .split(',')
            .map((entry) => entry.trim())
            .filter(Boolean)
        )
      }}
    />
  )
}

export function LinesArea({
  value,
  onChange,
  rows = 3,
  placeholder
}: {
  value: string[]
  onChange: (value: string[]) => void
  rows?: number
  placeholder?: string
}): ReactElement {
  const [text, setText] = useState(() => value.join('\n'))

  return (
    <textarea
      className="settings-input settings-textarea mono"
      value={text}
      rows={rows}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(event) => {
        setText(event.target.value)
        onChange(
          event.target.value
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
        )
      }}
    />
  )
}

export function JsonArea({
  value,
  onChange,
  validate,
  onError,
  rows = 8,
  hint
}: {
  value: unknown
  onChange: (value: unknown) => void
  validate: (value: unknown) => string | null
  onError: (message: string | null) => void
  rows?: number
  hint?: string
}): ReactElement {
  const [text, setText] = useState(() => JSON.stringify(value ?? null, null, 2))
  const [error, setError] = useState('')

  const handleChange = (next: string): void => {
    setText(next)
    try {
      const parsed = JSON.parse(next)
      const issue = validate(parsed)
      if (issue) {
        setError(issue)
        onError(issue)
        return
      }
      setError('')
      onError(null)
      onChange(parsed)
    } catch {
      setError('INVALID JSON')
      onError('INVALID JSON')
    }
  }

  return (
    <>
      <textarea
        className={error ? 'settings-input settings-textarea mono is-error' : 'settings-input settings-textarea mono'}
        value={text}
        rows={rows}
        spellCheck={false}
        onChange={(event) => handleChange(event.target.value)}
      />
      <span className={error ? 'settings-error' : 'settings-hint'}>{error || hint || ''}</span>
    </>
  )
}
