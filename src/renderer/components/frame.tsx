import { Component, type ErrorInfo, type ReactElement, type ReactNode } from 'react'
import { cx } from './ui'

export function CornerTicks(): ReactElement {
  return (
    <>
      <span className="tick tick-tl" aria-hidden="true" />
      <span className="tick tick-tr" aria-hidden="true" />
      <span className="tick tick-bl" aria-hidden="true" />
      <span className="tick tick-br" aria-hidden="true" />
    </>
  )
}

export function WidgetFrame({
  title,
  meta,
  right,
  children,
  className,
  bodyClassName
}: {
  title: string
  meta?: ReactNode
  right?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}): ReactElement {
  return (
    <section className={cx('card', className)} aria-label={title}>
      <CornerTicks />
      <header className="card-head">
        <span className="card-title">{title}</span>
        <span className="card-head-right">
          {meta ? <span className="card-meta">{meta}</span> : null}
          {right}
        </span>
      </header>
      <div className={cx('card-body', bodyClassName)}>{children}</div>
    </section>
  )
}

export function ErrorState({ message }: { message: string }): ReactElement {
  return (
    <div className="error-state">
      <div className="error-label">FAULT</div>
      <p>{message}</p>
    </div>
  )
}

type BoundaryProps = {
  title: string
  children: ReactNode
}

type BoundaryState = {
  error?: Error
}

export class WidgetErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = {}

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[zshell] widget "${this.props.title}" crashed`, error, info)
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <WidgetFrame title={this.props.title}>
          <ErrorState message={this.state.error.message} />
        </WidgetFrame>
      )
    }
    return this.props.children
  }
}
