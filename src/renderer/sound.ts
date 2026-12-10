let audio: AudioContext | null = null

function context(): AudioContext | null {
  try {
    if (!audio) audio = new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    return audio
  } catch {
    return null
  }
}

function enabled(key: string): boolean {
  return localStorage.getItem(`zshell.sound.${key}`) === '1'
}

function volume(): number {
  const raw = Number(localStorage.getItem('zshell.sound.volume') ?? '0.3')
  return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0.3
}

function tone(frequency: number, duration: number, gainValue: number): void {
  const ctx = context()
  if (!ctx) return
  const oscillator = ctx.createOscillator()
  const gain = ctx.createGain()
  oscillator.type = 'square'
  oscillator.frequency.value = frequency
  gain.gain.value = 0
  oscillator.connect(gain)
  gain.connect(ctx.destination)
  const now = ctx.currentTime
  gain.gain.setValueAtTime(0, now)
  gain.gain.linearRampToValueAtTime(gainValue, now + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  oscillator.start(now)
  oscillator.stop(now + duration + 0.01)
}

export function playKey(): void {
  if (!enabled('keypress')) return
  tone(1500, 0.018, volume() * 0.12)
}

export function playAlert(force = false): void {
  if (!force && !enabled('alert')) return
  tone(660, 0.16, volume() * 0.4)
  setTimeout(() => tone(880, 0.2, volume() * 0.35), 180)
}

export function testSound(): void {
  tone(880, 0.08, volume() * 0.4)
}

export function setSound(key: 'keypress' | 'alert' | 'volume', value: string): void {
  localStorage.setItem(`zshell.sound.${key}`, value)
}
