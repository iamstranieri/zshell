import type { ReactElement } from 'react'
import type { VaultOs } from '../../shared/types'

const SVG_PROPS = {
  width: 15,
  height: 15,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.25,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true
}

export function VaultOsIcon({ os }: { os: VaultOs }): ReactElement {
  if (os === 'debian') {
    return (
      <svg {...SVG_PROPS}>
        <path d="M9.7 13.2c-2.9.7-5.8-.8-6.7-3.5C2.1 7.2 3.8 4.4 6.8 3.3c2.7-.9 5.6.1 6.9 2.3 1.2 2 .6 4.7-1.3 6.1-1.7 1.3-4.2 1.2-5.7-.1-1.3-1.2-1.4-3.1-.3-4.3 1-1.1 2.7-1 3.8-.1.9.8.9 2.1.1 2.8-.7.7-1.8.6-2.4 0-.5-.5-.5-1.3.1-1.8" />
      </svg>
    )
  }
  if (os === 'ubuntu') {
    return (
      <svg {...SVG_PROPS}>
        <path d="M8 2.8a5.2 5.2 0 1 1-4.6 2.7" />
        <circle cx="8" cy="8" r="1.6" />
        <circle cx="8" cy="2.8" r="1.05" fill="currentColor" stroke="none" />
        <circle cx="12.5" cy="10.6" r="1.05" fill="currentColor" stroke="none" />
        <circle cx="3.5" cy="10.6" r="1.05" fill="currentColor" stroke="none" />
      </svg>
    )
  }
  if (os === 'alpine') {
    return (
      <svg {...SVG_PROPS}>
        <path d="M1.3 12.9 5.4 4.2l2.2 4.3L9.8 3l4.9 9.9Z" />
        <path d="M4.2 7.3 5.4 8.4l1.1-1.2M8.4 6.2l1.4 1.3 1.3-1.2" />
      </svg>
    )
  }
  if (os === 'arch') {
    return (
      <svg {...SVG_PROPS}>
        <path d="M8 2.1 12.9 13.4h-2.5L8 7.5l-2.4 5.9H3.1Z" />
        <path d="M6.1 11.1h3.8" />
      </svg>
    )
  }
  if (os === 'fedora') {
    return (
      <svg {...SVG_PROPS}>
        <circle cx="8" cy="8" r="5.3" />
        <path d="M6.7 11.1V6.8c0-1 .6-1.8 1.8-1.8h.9M5.4 7.8h4.4" />
      </svg>
    )
  }
  if (os === 'redhat') {
    return (
      <svg {...SVG_PROPS}>
        <path d="M4.9 6.3c.4-1.3 1.5-2 3.1-2s2.7.7 3.1 2v3H4.9Z" />
        <path d="M2.5 9.4c1.4 1 3.3 1.5 5.5 1.5s4.1-.5 5.5-1.5c-.4 1.9-2.5 3.1-5.5 3.1s-5.1-1.2-5.5-3.1Z" />
        <path d="M4.9 9.3h6.2" />
      </svg>
    )
  }
  if (os === 'suse') {
    return (
      <svg {...SVG_PROPS}>
        <circle cx="8" cy="8" r="5.3" />
        <path d="M10.2 5.8c-.6-.7-1.3-1-2.1-1-1.5 0-2.5.9-2.5 2 0 1 .8 1.5 2.4 1.9 1.6.4 2.4.9 2.4 2 0 1.1-1 1.9-2.5 1.9-.9 0-1.7-.3-2.3-.9" />
      </svg>
    )
  }
  if (os === 'linux') {
    return (
      <svg {...SVG_PROPS}>
        <path d="M8 2.2c-1.7 0-2.9 1.4-2.9 3.2 0 1 .3 1.9.8 2.5-.8.8-1.6 1.9-1.6 3.1 0 1.6 1.5 2.7 3.7 2.7s3.7-1.1 3.7-2.7c0-1.2-.8-2.3-1.6-3.1.5-.6.8-1.5.8-2.5 0-1.8-1.2-3.2-2.9-3.2Z" />
        <path d="M7.2 6.5 8 7.2l.8-.7-.8-.4Z" />
        <circle cx="6.8" cy="5.3" r=".45" fill="currentColor" stroke="none" />
        <circle cx="9.2" cy="5.3" r=".45" fill="currentColor" stroke="none" />
        <path d="M6.3 12.4c-.3.7-.9 1-1.6 1M9.7 12.4c.3.7.9 1 1.6 1" />
      </svg>
    )
  }
  if (os === 'macos') {
    return (
      <svg {...SVG_PROPS}>
        <path d="M10.9 8.5c0-1.4 1.1-2.1 1.2-2.2-.7-1-1.7-1.1-2.1-1.2-1-.1-1.7.5-2.2.5-.5 0-1.2-.5-2-.5-1 0-2 .6-2.6 1.5-1.1 2-.3 4.8.8 6.3.5.8 1.1 1.6 2 1.6.8 0 1.1-.5 2.1-.5s1.2.5 2.1.5c.9 0 1.4-.8 1.9-1.5.6-.9.8-1.7.8-1.8-.1 0-2.1-.8-2.1-2.7Z" />
        <path d="M9.7 4.3c.4-.5.7-1.2.6-1.9-.6 0-1.4.4-1.9.9-.4.5-.7 1.2-.6 1.9.7.1 1.4-.3 1.9-.9Z" />
      </svg>
    )
  }
  if (os === 'freebsd') {
    return (
      <svg {...SVG_PROPS}>
        <path d="M4.1 7.2c-.2-.8-.8-1.5-1.6-1.9.4.9.4 1.8.2 2.6-.4.8-.6 1.5-.6 2.3 0 2.2 2.9 3.6 5.9 3.6s5.9-1.4 5.9-3.6c0-.8-.2-1.5-.6-2.3-.2-.8-.2-1.7.2-2.6-.8.4-1.4 1.1-1.6 1.9" />
        <circle cx="6.1" cy="8.5" r=".55" fill="currentColor" stroke="none" />
        <circle cx="9.9" cy="8.5" r=".55" fill="currentColor" stroke="none" />
        <path d="M6.5 10.9c1 .6 2 .6 3 0" />
      </svg>
    )
  }
  if (os === 'openbsd') {
    return (
      <svg {...SVG_PROPS}>
        <circle cx="7" cy="8.2" r="3.7" />
        <path d="M10.7 8.2 13.6 6v4.4Z" />
        <circle cx="5.8" cy="7.5" r=".5" fill="currentColor" stroke="none" />
        <path d="M7 4.5v-1M3.7 6.1l-.9-.5M3.3 9.8l-.9.3M4.3 11.1l-.5.8M9.6 11l.6.8" />
      </svg>
    )
  }
  if (os === 'netbsd') {
    return (
      <svg {...SVG_PROPS}>
        <path d="M4 2.4v11.2" />
        <path d="M4 3.6c2.4-1 4.5.8 7.7 0v4.8c-3.2.8-5.3-1-7.7 0Z" />
        <path d="M6.6 7.1V5l2 2.1V5" />
      </svg>
    )
  }
  if (os === 'windows') {
    return (
      <svg {...SVG_PROPS}>
        <path
          d="M2.5 3.6 7.4 2.9v4.9H2.5ZM8.6 2.8l4.9-.7v5.2H8.6ZM2.5 9h4.9v4.9l-4.9-.7ZM8.6 8.9h4.9v5.2l-4.9-.7Z"
          fill="currentColor"
          stroke="none"
        />
      </svg>
    )
  }
  return (
    <svg {...SVG_PROPS}>
      <rect x="2" y="2.5" width="12" height="4.2" />
      <rect x="2" y="9.3" width="12" height="4.2" />
      <circle cx="4.6" cy="4.6" r="0.6" fill="currentColor" />
      <circle cx="4.6" cy="11.4" r="0.6" fill="currentColor" />
    </svg>
  )
}
