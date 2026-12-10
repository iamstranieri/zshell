import { useEffect, useRef, type ReactElement } from 'react'
import { shortPath } from '../format'

export function FirstRunToast({
  configPath,
  home,
  onClose
}: {
  configPath: string
  home: string
  onClose: () => void
}): ReactElement {
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const timer = setTimeout(() => closeRef.current(), 9000)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="first-run" role="status">
      <div className="first-run-head">ZSHELL READY</div>
      <div className="first-run-row">
        <span>CONFIG</span>
        <span className="mono ellipsis" title={configPath}>
          {shortPath(configPath, home)}
        </span>
      </div>
      <div className="first-run-keys">
        <span>
          <kbd>CMD</kbd>
          <kbd>,</kbd> CONFIG
        </span>
        <span>
          <kbd>CMD</kbd>
          <kbd>SHIFT</kbd>
          <kbd>F</kbd> FOCUS
        </span>
      </div>
      <div className="first-run-actions">
        <button
          type="button"
          className="mini-button"
          onClick={() => void window.zshell.config.open()}
        >
          OPEN CONFIG
        </button>
        <button type="button" className="mini-button" onClick={onClose}>
          DISMISS
        </button>
      </div>
    </div>
  )
}
