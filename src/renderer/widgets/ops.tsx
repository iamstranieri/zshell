import { useEffect, useState } from 'react'
import { usePolling, Chip, Empty, Loading, NotConfigured, cx } from '../components/ui'
import { runInTerminal, useTerminalCwd, useTerminalKnown } from '../terminal'
import { baseName, jsonPath, quotePath, shortPath } from '../format'
import { buildGitTree, flattenGitTree, parseGitStatus, statusMark, statusTone } from '../git-tree'
import { useInfo } from '../app-context'
import type { WidgetProps } from './types'

function asLines(value: string | undefined): string[] {
  return String(value ?? '')
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
}

export function GitWidget({ options }: WidgetProps) {
  const { cwd } = useTerminalCwd()
  const info = useInfo()
  const repoPath = options.repoPath || cwd
  const [feedback, setFeedback] = useState('')
  const [commitOpen, setCommitOpen] = useState(false)
  const [message, setMessage] = useState('')

  const state = usePolling(
    async () => {
      if (!repoPath) throw new Error('WAITING FOR TERMINAL CWD')
      const status = await window.zshell.exec.run({
        command: 'git status --porcelain=v1 -b',
        cwd: repoPath,
        timeout: 6000
      })
      if (status.code !== 0) {
        const message = status.stderr || status.error || 'NOT A GIT REPOSITORY'
        if (/not a git repository/i.test(message)) {
          return { repo: false as const, status: null, log: '' }
        }
        throw new Error(message)
      }
      const parsed = parseGitStatus(status.stdout)
      let log = ''
      if (options.showLastCommit) {
        const result = await window.zshell.exec.run({
          command: 'git log -1 --pretty=%h%x09%s',
          cwd: repoPath,
          timeout: 6000
        })
        if (result.code === 0) log = result.stdout
      }
      return { repo: true as const, status: parsed, log }
    },
    5000,
    !!repoPath
  )

  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => setFeedback(''), 1800)
    return () => clearTimeout(timer)
  }, [feedback])

  if (!repoPath) return <Empty>WAITING FOR TERMINAL CWD</Empty>
  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>
  if (!state.data) return <Loading />

  const repoAbs =
    repoPath === '~'
      ? info.home
      : repoPath.startsWith('~/')
        ? `${info.home}${repoPath.slice(1)}`
        : repoPath
  const git = (args: string): string => `git -C ${quotePath(repoAbs)} ${args}`
  const send = (command: string, label: string): void => {
    const sent = runInTerminal(command)
    setFeedback(sent ? `SENT ${label}` : 'NO ACTIVE TERMINAL')
  }
  const commit = (): void => {
    const text = message.trim()
    if (!text) return
    send(`${git('add -A')} && ${git(`commit -m ${quotePath(text)}`)}`, 'COMMIT')
    setCommitOpen(false)
    setMessage('')
  }

  const commitForm = commitOpen ? (
    <form
      className="git-commit-form"
      onSubmit={(event) => {
        event.preventDefault()
        commit()
      }}
    >
      <input
        className="git-commit-input"
        value={message}
        autoFocus
        spellCheck={false}
        placeholder="COMMIT MESSAGE"
        aria-label="Commit message"
        onChange={(event) => setMessage(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setCommitOpen(false)
            setMessage('')
          }
        }}
      />
      <button type="submit" className="mini-button" disabled={!message.trim()}>
        OK
      </button>
    </form>
  ) : null

  const actions = options.showActions ? (
    <div className="git-actions">
      {state.data.repo ? (
        <>
          <button
            type="button"
            className="mini-button"
            title={git('status')}
            onClick={() => send(git('status'), 'STATUS')}
          >
            STATUS
          </button>
          <button
            type="button"
            className="mini-button"
            title={git('pull --ff-only')}
            onClick={() => send(git('pull --ff-only'), 'PULL')}
          >
            PULL
          </button>
          <button
            type="button"
            className="mini-button"
            title={git('push')}
            onClick={() => send(git('push'), 'PUSH')}
          >
            PUSH
          </button>
          <button
            type="button"
            className="mini-button"
            title="Stage all and commit"
            onClick={() => setCommitOpen((value) => !value)}
          >
            COMMIT
          </button>
          <button
            type="button"
            className="mini-button"
            title={git('log --graph --oneline --decorate -20')}
            onClick={() => send(git('log --graph --oneline --decorate -20'), 'GRAPH')}
          >
            GRAPH
          </button>
        </>
      ) : (
        <button
          type="button"
          className="mini-button"
          title={git('init')}
          onClick={() => send(git('init'), 'INIT')}
        >
          INIT
        </button>
      )}
    </div>
  ) : null

  if (!state.data.repo) {
    return (
      <div className="git">
        <div className="stat-line">
          <span className="hw-value">NO REPO</span>
          <Chip tone="dim">INIT READY</Chip>
        </div>
        <div className="micro-row">
          <span>PATH</span>
          <span className="mono ellipsis" title={repoPath}>
            {shortPath(repoPath, info.home)}
          </span>
        </div>
        {actions}
        {feedback ? <div className="git-feedback">{feedback}</div> : null}
      </div>
    )
  }

  const status = state.data.status
  const dirty = status.files.length
  const [hash, subject] = state.data.log.split('\t')
  const tree = buildGitTree(status.files)
  const { rows, hidden } = flattenGitTree(tree, Number(options.treeLimit) || 40)

  return (
    <div className="git">
      <div className="stat-line">
        <span className="hw-value ellipsis" title={status.upstream ? `${status.branch} -> ${status.upstream}` : status.branch}>
          {status.branch}
        </span>
        <Chip tone={dirty > 0 ? 'warn' : 'ok'}>{dirty} DIRTY</Chip>
      </div>
      <div className="micro-row">
        <span>SYNC</span>
        <span className="mono">
          {status.ahead ? `AHEAD ${status.ahead}` : ''}
          {status.ahead && status.behind ? ' ' : ''}
          {status.behind ? `BEHIND ${status.behind}` : ''}
          {!status.ahead && !status.behind ? 'CLEAN' : ''}
        </span>
      </div>
      {actions}
      {commitForm}
      {options.showLastCommit && hash ? (
        <div className="git-commit">
          <span className="mono tone-dim">{hash}</span>
          <span className="git-subject" title={subject}>
            {subject}
          </span>
        </div>
      ) : null}
      {options.showTree ? (
        dirty > 0 ? (
          <div className="git-tree">
            <div className="git-tree-root">
              <span className="git-tree-glyph" aria-hidden="true" />
              <span className="git-tree-name is-dir">{baseName(repoAbs)}</span>
              <span className="git-tree-count">{dirty}</span>
            </div>
            {rows.map(({ node, depth }) => (
              <div className="git-tree-row" key={node.path || node.name}>
                <span className="git-tree-rails" aria-hidden="true">
                  {Array.from({ length: depth }, (_, index) => (
                    <span className="git-tree-rail" key={index} />
                  ))}
                </span>
                <span className={cx('git-tree-mark', `tone-${statusTone(node.status)}`)}>
                  {node.dir ? '' : statusMark(node.status)}
                </span>
                <span
                  className={cx('git-tree-name', node.dir && 'is-dir')}
                  title={
                    node.status?.original
                      ? `${node.status.original} -> ${node.path}`
                      : node.path
                  }
                >
                  {node.name}
                  {node.dir ? '/' : ''}
                </span>
              </div>
            ))}
            {hidden > 0 ? <div className="git-tree-more">+{hidden} MORE</div> : null}
          </div>
        ) : (
          <div className="git-tree-clean">WORKING TREE CLEAN</div>
        )
      ) : null}
      {feedback ? <div className="git-feedback">{feedback}</div> : null}
      <div className="micro-row">
        <span>REPO</span>
        <span className="mono ellipsis" title={repoPath}>
          {shortPath(repoPath, info.home)}
        </span>
      </div>
    </div>
  )
}

export function ProbesWidget({ options }: WidgetProps) {
  const targets: Array<{ name: string; url: string; expect?: number }> = Array.isArray(
    options.targets
  )
    ? options.targets
    : []

  const state = usePolling(
    async () => {
      return Promise.all(
        targets.map(async (target) => {
          const result = await window.zshell.http.probe(target.url, options.timeout)
          return { ...target, ...result }
        })
      )
    },
    15000,
    targets.length > 0
  )

  if (targets.length === 0) {
    return (
      <NotConfigured
        title="NO PROBE TARGETS"
        hint="Add endpoints to the probes options:"
        snippet={`"targets": [
  { "name": "API", "url": "https://example.com/health", "expect": 200 }
]`}
      />
    )
  }

  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>
  if (!state.data) return <Loading />

  return (
    <div className="probes">
      {state.data.map((target) => {
        const expected = target.expect ? target.status === target.expect : target.ok
        const tone = expected ? 'ok' : 'danger'
        return (
          <div className="probe-row" key={`${target.name}-${target.url}`}>
            <span className={cx('dot', `dot-${tone}`)} />
            <span className="probe-name" title={target.url}>
              {target.name}
            </span>
            <span className="mono muted">{target.status || 'ERR'}</span>
            <span className={cx('mono', expected ? 'tone-ok' : 'tone-danger')}>
              {target.latency}ms
            </span>
          </div>
        )
      })}
    </div>
  )
}

export function ExecWidget({ options }: WidgetProps) {
  const { cwd } = useTerminalCwd()
  const command = String(options.command ?? '')
  const workdir = options.cwd || cwd

  const state = usePolling(
    async () => {
      return window.zshell.exec.run({
        command,
        cwd: workdir,
        timeout: 8000
      })
    },
    options.interval,
    !!command
  )

  if (!command) {
    return (
      <NotConfigured
        title="NO COMMAND"
        hint="Set one command in the exec options:"
        snippet={`"command": "git -C ~/Sites/app status --short",\n"interval": 5000`}
      />
    )
  }

  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>
  if (!state.data) return <Loading />

  const result = state.data
  let output = result.stdout || result.stderr || result.error || '(no output)'

  if (options.format === 'json') {
    try {
      const parsed = JSON.parse(result.stdout)
      output = JSON.stringify(jsonPath(parsed, options.jsonPath) ?? parsed, null, 2)
    } catch {
      output = result.stdout || result.stderr
    }
  }

  const lines = asLines(output).slice(0, options.maxLines)

  return (
    <div className="exec">
      <pre className={cx('exec-output', result.code !== 0 && 'is-error')}>
        {lines.join('\n')}
      </pre>
      <div className="micro-row">
        <span>EXIT {result.code}</span>
        <span className="mono">{result.duration}ms</span>
      </div>
    </div>
  )
}

export function LogtailWidget({ options }: WidgetProps) {
  const path = String(options.path ?? '')

  const state = usePolling(
    () => window.zshell.fs.tail(path, Math.max(40, Number(options.maxLines) * 4)),
    1500,
    !!path
  )

  if (!path) {
    return (
      <NotConfigured
        title="NO LOG FILE"
        hint="Point the widget at a file:"
        snippet={`"path": "/var/log/system.log",\n"maxLines": 12`}
      />
    )
  }

  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>
  if (!state.data) return <Loading />

  const filter = String(options.filter ?? '').toLowerCase()
  const lines = (filter
    ? state.data.filter((line) => line.toLowerCase().includes(filter))
    : state.data
  ).slice(-Number(options.maxLines))

  return (
    <pre className="log-output">
      {lines.map((line, index) => (
        <div
          key={`${index}-${line.slice(0, 12)}`}
          className={cx(
            'log-line',
            /error|fatal|fail/i.test(line) && 'is-error',
            /warn/i.test(line) && 'is-warn'
          )}
        >
          {line}
        </div>
      ))}
      {lines.length === 0 ? <div className="muted">NO MATCHING LINES</div> : null}
    </pre>
  )
}

export function NotesWidget({ options }: WidgetProps) {
  const key = `zshell.notes.${options.file || 'notes.md'}`
  const [text, setText] = useState(() => localStorage.getItem(key) ?? '')
  const [saved, setSaved] = useState(true)

  useEffect(() => {
    setSaved(false)
    const timer = setTimeout(() => {
      localStorage.setItem(key, text)
      setSaved(true)
    }, 450)
    return () => clearTimeout(timer)
  }, [text, key])

  return (
    <div className="notes">
      <textarea
        className="notes-input"
        value={text}
        spellCheck={false}
        placeholder="// scratchpad"
        style={{
          fontSize: options.fontSize,
          whiteSpace: options.wrap ? 'pre-wrap' : 'pre'
        }}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="micro-row">
        <span>{text.length} CHARS</span>
        <span className={saved ? 'mono tone-ok' : 'mono tone-warn'}>
          {saved ? 'SAVED' : 'EDITING'}
        </span>
      </div>
    </div>
  )
}

export function LauncherWidget({ options }: WidgetProps) {
  const known = useTerminalKnown()
  const buttons: Array<{ label: string; command: string; confirm?: boolean }> = Array.isArray(
    options.buttons
  )
    ? options.buttons
    : []
  const [feedback, setFeedback] = useState('')

  if (buttons.length === 0) {
    return (
      <NotConfigured
        title="NO COMMANDS"
        hint="Add launcher buttons:"
        snippet={`"buttons": [
  { "label": "GIT STATUS", "command": "git status" }
]`}
      />
    )
  }

  const run = (button: { label: string; command: string; confirm?: boolean }): void => {
    if (!known) {
      setFeedback('NO ACTIVE TERMINAL')
      return
    }
    if (button.confirm || options.confirm) {
      if (!window.confirm(`Run in terminal?\n\n${button.command}`)) return
    }
    const ok = runInTerminal(button.command)
    setFeedback(ok ? `SENT ${button.label}` : 'NO ACTIVE TERMINAL')
    setTimeout(() => setFeedback(''), 1800)
  }

  return (
    <div className="launcher">
      <div className="launcher-grid">
        {buttons.map((button) => (
          <button
            type="button"
            className="launch-button"
            key={`${button.label}-${button.command}`}
            title={button.command}
            onClick={() => run(button)}
          >
            <span>{button.label}</span>
            <span className="launch-command">{button.command}</span>
          </button>
        ))}
      </div>
      <div className="micro-row">
        <span>{feedback || `${buttons.length} ACTIONS`}</span>
        <span className={known ? 'mono tone-ok' : 'mono tone-warn'}>
          {known ? 'TERMINAL READY' : 'NO TERMINAL'}
        </span>
      </div>
    </div>
  )
}

export function DockerWidget({ options }: WidgetProps) {
  const state = usePolling(
    async () => {
      const command = options.all
        ? `docker ps -a --format '{{json .}}'`
        : `docker ps --format '{{json .}}'`
      const result = await window.zshell.exec.run({ command, timeout: 8000 })
      if (result.code !== 0) {
        throw new Error(result.stderr || result.error || 'DOCKER UNAVAILABLE')
      }
      return asLines(result.stdout)
        .map((line) => {
          try {
            return JSON.parse(line)
          } catch {
            return null
          }
        })
        .filter(Boolean)
        .slice(0, options.limit)
    },
    5000,
    true
  )

  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>
  if (!state.data) return <Loading />
  if (state.data.length === 0) return <Empty>NO CONTAINERS</Empty>

  return (
    <div className="docker">
      {state.data.map((container: any) => (
        <div className="docker-row" key={container.ID ?? container.Names}>
          <span
            className={cx(
              'dot',
              container.State === 'running' ? 'dot-ok' : 'dot-warn'
            )}
          />
          <span className="proc-name" title={container.Image}>
            {container.Names}
          </span>
          <span className="mono muted">{container.State}</span>
        </div>
      ))}
    </div>
  )
}

function validKubeToken(value: string): boolean {
  return /^[A-Za-z0-9._:@/-]*$/.test(value)
}

export function KubernetesWidget({ options }: WidgetProps) {
  const namespace = String(options.namespace || 'default')
  const context = String(options.context || '')

  const state = usePolling(
    async () => {
      if (!validKubeToken(namespace) || !validKubeToken(context)) {
        throw new Error('INVALID NAMESPACE OR CONTEXT')
      }
      const contextResult = await window.zshell.exec.run({
        command: 'kubectl config current-context',
        timeout: 6000
      })
      const contextName = context || contextResult.stdout.trim() || 'DEFAULT'
      const pods = await window.zshell.exec.run({
        command: `kubectl ${context ? `--context '${context}' ` : ''}get pods -n '${namespace}' --no-headers`,
        timeout: 10000
      })
      if (pods.code !== 0) {
        throw new Error(pods.stderr || pods.error || 'KUBERNETES UNAVAILABLE')
      }
      const list = asLines(pods.stdout)
        .map((line) => {
          const columns = line.trim().split(/\s+/)
          return {
            name: columns[0],
            ready: columns[1],
            status: columns[2],
            restarts: columns[3],
            age: columns[4]
          }
        })
        .slice(0, options.limit)
      return { contextName, list }
    },
    10000,
    true
  )

  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>
  if (!state.data) return <Loading />

  return (
    <div className="kube">
      <div className="micro-row">
        <span>CONTEXT</span>
        <span className="mono ellipsis">{state.data.contextName}</span>
      </div>
      <div className="micro-row">
        <span>NAMESPACE</span>
        <span className="mono">{namespace}</span>
      </div>
      <div className="table-body">
        {state.data.list.map((pod) => (
          <div className="kube-row" key={pod.name}>
            <span className="proc-name" title={pod.name}>
              {pod.name}
            </span>
            <span className="mono muted">{pod.ready}</span>
            <span
              className={cx(
                'mono',
                pod.status === 'Running' && 'tone-ok',
                pod.status !== 'Running' && 'tone-warn'
              )}
            >
              {pod.status}
            </span>
          </div>
        ))}
        {state.data.list.length === 0 ? <Empty>NO PODS</Empty> : null}
      </div>
    </div>
  )
}

export function TailscaleWidget({ options }: WidgetProps) {
  const state = usePolling(
    async () => {
      const result = await window.zshell.exec.run({
        command: 'tailscale status --json',
        timeout: 8000
      })
      if (result.code !== 0) {
        throw new Error(result.stderr || result.error || 'TAILSCALE UNAVAILABLE')
      }
      const parsed = JSON.parse(result.stdout)
      const peers = Object.values(parsed.Peer ?? {}) as any[]
      return {
        backend: parsed.BackendState ?? 'UNKNOWN',
        self: parsed.Self ?? {},
        peers: peers
          .map((peer) => ({
            name: peer.HostName ?? peer.DNSName ?? 'PEER',
            online: !!peer.Online,
            os: peer.OS ?? ''
          }))
          .sort((a, b) => Number(b.online) - Number(a.online))
          .slice(0, options.limit)
      }
    },
    15000,
    true
  )

  if (state.error) return <Empty>{state.error.toUpperCase()}</Empty>
  if (!state.data) return <Loading />

  const online = state.data.peers.filter((peer) => peer.online).length

  return (
    <div className="tailscale">
      <div className="stat-line">
        <span className="hw-value">{state.data.backend}</span>
        <Chip tone={state.data.backend === 'Running' ? 'ok' : 'warn'}>
          {online} ONLINE
        </Chip>
      </div>
      <div className="micro-row">
        <span>THIS DEVICE</span>
        <span className="mono">{state.data.self.HostName ?? '--'}</span>
      </div>
      {options.showPeers ? (
        <div className="table-body">
          {state.data.peers.map((peer) => (
            <div className="peer-row" key={peer.name}>
              <span className={cx('dot', peer.online ? 'dot-ok' : 'dot-dim')} />
              <span className="proc-name">{peer.name}</span>
              <span className="mono muted">{peer.os}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
