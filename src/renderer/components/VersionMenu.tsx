import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import type { UpdateInfo } from '../../shared/types'
import { useInfo } from '../app-context'
import { runInTerminal, useTerminalKnown } from '../terminal'
import { formatClock } from '../format'
import { cx } from './ui'

const RELEASES_URL = 'https://github.com/iamstranieri/zshell/releases/latest'

export function VersionMenu(): ReactElement {
  const info = useInfo()
  const known = useTerminalKnown()
  const [open, setOpen] = useState(false)
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [checking, setChecking] = useState(false)
  const [feedback, setFeedback] = useState('')
  const requested = useRef(false)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => setFeedback(''), 2400)
    return () => clearTimeout(timer)
  }, [feedback])

  const check = useCallback(async (force: boolean): Promise<void> => {
    setChecking(true)
    setFeedback('')
    try {
      const result = await window.zshell.update.check(force)
      setUpdate(result)
      if (result.error) setFeedback(result.error.toUpperCase())
    } catch (error) {
      setFeedback(error instanceof Error ? error.message.toUpperCase() : 'UPDATE CHECK FAILED')
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    if (!open || requested.current) return
    requested.current = true
    void check(false)
  }, [open, check])

  const apply = (): void => {
    if (!update) return
    if (!update.command) {
      void window.zshell.app.openExternal(update.releasesUrl || RELEASES_URL)
      setFeedback('OPENED RELEASES PAGE')
      return
    }
    if (!window.confirm(`Send to the active terminal?\n\n${update.command}`)) return
    setFeedback(runInTerminal(update.command) ? 'SENT TO TERMINAL' : 'NO ACTIVE TERMINAL')
  }

  const status = checking
    ? 'CHECKING NPM REGISTRY'
    : update?.error
      ? 'CHECK FAILED'
      : update?.available
        ? `UPDATE ${update.latest} AVAILABLE`
        : update
          ? 'UP TO DATE'
          : 'NOT CHECKED YET'
  const tone = checking
    ? 'dim'
    : update?.error
      ? 'danger'
      : update?.available
        ? 'warn'
        : update
          ? 'ok'
          : 'dim'

  return (
    <>
      <button
        type="button"
        className={cx('top-button', 'version-button')}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`ZShell ${info.version} - version and updates`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={cx('version-glyph', update?.available && 'is-update')} aria-hidden="true" />
        <span>V{info.version}</span>
      </button>

      {open ? (
        <>
          <div className="version-backdrop" onClick={() => setOpen(false)} />
          <div className="version-panel" role="dialog" aria-label="Version and updates">
            <div className="version-head">
              <div>
                <div className="version-kicker">ZSHELL</div>
                <div className="version-sub">Version and update channel</div>
              </div>
              <button type="button" className="mini-button" onClick={() => setOpen(false)}>
                CLOSE
              </button>
            </div>

            <div className="version-grid">
              <span className="version-label">VERSION</span>
              <span className="version-value">{info.version}</span>
              <span className="version-label">RUNTIME</span>
              <span className="version-value">ELECTRON {info.electron}</span>
              <span className="version-label">PACKAGE</span>
              <span className="version-value">@11metrics/zshell</span>
              <span className="version-label">CHANNEL</span>
              <span className="version-value">
                {(update?.channel ?? 'detecting').toUpperCase()}
              </span>
            </div>

            <div className={cx('version-status', `is-${tone}`)}>
              <span className="version-status-dot" aria-hidden="true" />
              <span>{status}</span>
            </div>
            {update?.available && update.latest ? (
              <div className="version-latest">
                INSTALLED {update.current} / AVAILABLE {update.latest}
              </div>
            ) : null}
            {update?.command ? (
              <pre className="version-command">{update.command}</pre>
            ) : update ? (
              <div className="version-hint">
                {update.channel === 'dev'
                  ? 'Development build. Update from the repository.'
                  : 'This install updates from the release DMG.'}
              </div>
            ) : null}

            <div className="version-actions">
              <button
                type="button"
                className="mini-button"
                disabled={checking}
                onClick={() => void check(true)}
              >
                {checking ? 'CHECKING' : 'CHECK UPDATES'}
              </button>
              {update?.available ? (
                <button type="button" className="mini-button" onClick={apply}>
                  {update.command ? 'APPLY UPDATE' : 'VIEW RELEASE'}
                </button>
              ) : null}
              <button
                type="button"
                className="mini-button"
                onClick={() =>
                  void window.zshell.app.openExternal(update?.releasesUrl || RELEASES_URL)
                }
              >
                RELEASES
              </button>
            </div>

            {feedback ? <div className="version-feedback">{feedback}</div> : null}

            <div className="version-foot">
              <span>
                {update ? `CHECKED ${formatClock(new Date(update.checkedAt), true, false)}` : 'NO CHECK YET'}
              </span>
              <span className={known ? 'tone-ok' : 'tone-warn'}>
                {known ? 'TERMINAL READY' : 'NO TERMINAL'}
              </span>
            </div>
          </div>
        </>
      ) : null}
    </>
  )
}
