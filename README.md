# ZShell

A sci-fi Zsh terminal and configurable system monitor for macOS. The interface is a dark TRON-inspired console: thin luminous lines, dense telemetry, scanlines, and a real login shell in the center. It uses xterm.js, node-pty, and systeminformation.

Everything visible is driven by JSON: theme, top bar, grid layout, widget list, and per-widget options. No rebuild to rearrange the console.

## Requirements

- macOS 13 or newer, arm64 or x64
- Node.js 22.12 or newer for the CLI
- Xcode Command Line Tools for the native node-pty rebuild: `xcode-select --install`
- Zsh at `/bin/zsh` (the macOS default)

## Install

The npm package is the distribution channel.

```bash
npm install -g @11metrics/zshell
zshell
```

Published on npm as [`@11metrics/zshell`](https://www.npmjs.com/package/@11metrics/zshell).

From a local tarball:

```bash
npm install
npm run build
npm pack
npm install -g ./11metrics-zshell-0.2.1.tgz
zshell
```

The first launch copies `config.example.json` to:

```
~/Library/Application Support/ZShell/config.json
```

The first launch also shows a short config hint in the app. `Cmd+,` opens the file, `Cmd+Shift+F` toggles focus mode.

A Homebrew formula is planned. There is no distributed DMG or signed .app. The CLI creates a local ZShell.app wrapper for the macOS Dock name and icon; it is not a release artifact. ZShell launches from the terminal, so it does not go through Gatekeeper.

If npm asks you to approve install scripts, approve the runtime package (`electron`) and `node-pty`. Both need their postinstall steps to run.

npm 11 can block package install scripts. ZShell does not depend on that approval: the CLI checks the node-pty ABI on first launch and rebuilds it if needed. The first launch also creates a local ZShell.app wrapper for the macOS name and icon, and can take 10 to 30 seconds. Later launches are instant.

## CLI

```bash
zshell                          # launch with the user config
zshell --config ./zshell.json   # explicit config file
zshell --preset blade           # override the preset
zshell --focus                  # terminal only, no widget grid
zshell --doctor                 # check ZShell runtime, config, shell, node-pty, metrics
zshell --version
zshell --help
```

`--doctor` prints a one-line fix for each failed check.

## Configuration

The config is JSON. `preset` supplies a base, and any section you include overrides it.

```json
{
  "preset": "tron",
  "app": {
    "theme": "tron",
    "effects": { "glow": 0.55, "scanlines": true, "boot": true }
  },
  "terminal": {
    "shell": "/bin/zsh",
    "args": ["-l"],
    "cwd": "~",
    "fontSize": 14
  },
  "layout": { "columns": 12, "rows": 8, "gap": 10, "padding": 14 },
  "widgets": [
    {
      "id": "clock",
      "type": "clock",
      "grid": { "col": 1, "row": 1, "w": 3, "h": 1 },
      "options": { "seconds": true }
    },
    {
      "id": "term",
      "type": "terminal",
      "grid": { "col": 4, "row": 1, "w": 6, "h": 8 }
    }
  ]
}
```

- Grid coordinates are 1-based. `w` and `h` are grid units.
- The terminal is a widget. Place it anywhere.
- Every widget has documented defaults, so `options` can be omitted.
- Options are validated per widget. A typo shows a warning bar and an error card for that widget, and the rest keeps running.
- A broken JSON file or an overlap keeps the last valid config active and shows a fault overlay with the exact path.
- The file is watched. Save and the UI updates without restarting the terminal.

The full example is `config.example.json`. Widget contracts and defaults live in `src/shared/widget-defs.ts`.

### Presets and themes

Presets: `tron` (default), `blade`, `minimal`, `ops`.

Themes: `tron`, `blade`, `matrix`, `nord`, `ghost`. A theme is a JSON file with UI colors, the 16-color terminal palette, and effect values. Add your own to `~/Library/Application Support/ZShell/themes/`.

## Widgets

Batch 1, core:

`terminal`, `clock`, `sysinfo`, `cpu`, `memory`, `processes`, `disk`, `network`, `filesystem`, `hardware`

Batch 2, system and ops:

`globe`, `connections`, `wifi`, `battery`, `thermal`, `gpu`, `git`, `probes`, `exec`, `logtail`, `notes`, `launcher`, `timer`, `ambient`

Batch 3, integrations:

`docker`, `weather`, `ticker`, `media`, `calendar`, `mail`, `kubernetes`, `cloud`, `tailscale`, `homeassistant`, `keyboard`, `themeeditor`, `multiwindow`, `soundfx`

Integrations that need a service or credentials render a `NOT CONFIGURED` state with a copyable snippet. Nothing calls out until you configure it.

### Useful widget options

`exec` is the escape hatch. It runs one command on an interval and renders stdout:

```json
{
  "type": "exec",
  "grid": { "col": 1, "row": 1, "w": 4, "h": 2 },
  "options": {
    "command": "git -C ~/Sites/zshell status --short --branch",
    "interval": 5000,
    "maxLines": 12
  }
}
```

`probes` checks HTTP endpoints:

```json
"options": {
  "targets": [
    { "name": "API", "url": "https://example.com/health", "expect": 200 }
  ],
  "timeout": 3000
}
```

`launcher` writes a command into the active terminal:

```json
"options": {
  "buttons": [
    { "label": "GIT STATUS", "command": "git status", "confirm": false }
  ]
}
```

`globe` takes coordinates:

```json
"options": {
  "markers": [
    { "label": "DUBAI", "lat": 25.2048, "lon": 55.2708 },
    { "label": "MILAN", "lat": 45.4642, "lon": 9.19 }
  ]
}
```

## Terminal

- Real `/bin/zsh -l` through node-pty, rendered by xterm.js with WebGL and a canvas fallback.
- Tabs with `Cmd+T` and `Cmd+W`. The last tab stays open.
- `Cmd+K` clears the scrollback. `Cmd+C` copies a selection. `Cmd+V` pastes with bracketed paste.
- `Cmd+Plus` and `Cmd+Minus` change the terminal font size. `Cmd+0` resets it.
- Drag a file onto the terminal to paste its quoted path.
- Right-click for copy, paste, select all, and clear.
- Links open in the default browser.
- The shell starts through an isolated `ZDOTDIR` shim: `compinit` runs before your `.zshrc`, your normal startup files load, and OSC 7 reports the working directory after each prompt. Your dotfiles are not modified. Set `terminal.shellIntegration` to `false` to disable it.

Window shortcuts: `Cmd+,` opens the config, `Cmd+Shift+R` reloads it, `Cmd+Shift+F` toggles focus mode, `Cmd+Shift+W` closes the window. `zshell --focus` starts directly in that mode.

## Privacy and security

- No telemetry.
- Renderer runs with `contextIsolation`, sandboxing, and no Node integration. Strict CSP, no remote content.
- Outbound HTTP only happens for widgets you configure: weather, probes, calendar, ticker, cloud, Home Assistant.
- API tokens are read from environment variables named by `tokenRef`. They are never stored in the config.
- `exec`, `launcher`, `git`, `docker`, `kubernetes`, and `tailscale` run local CLI commands from your config. Treat the config file as code.
- The app spawns your login shell. Do not install it into an environment where that is not intended.

## macOS limits

- Apple Silicon exposes little thermal data. `thermal` usually shows `UNAVAILABLE` without `powermetrics` and sudo. ZShell never asks for sudo.
- Fan speeds are generally not exposed on Apple Silicon.
- macOS 14 and newer restrict WiFi SSID access. The `wifi` widget may show `UNAVAILABLE` until Location permission is granted.
- Apple Mail and media controls use AppleScript and may trigger an Automation permission prompt.
- The process list is the most expensive sampler. It is floored at 5 seconds by default and pauses when the window is hidden.
- The interface is GPU-composited. Expect roughly 5 to 12 percent of one core while visible on an M1 Air, depending on window size and enabled widgets. Sampling pauses when the window is hidden.
- macOS only. No Windows or Linux build in v1.

### Runtime identity

ZShell runs on a Chromium-based desktop runtime. On first launch the CLI creates a local ZShell.app wrapper from the installed runtime, so macOS shows ZShell in the Dock and menu bar. Helper processes may still use the runtime's default name. This is a local wrapper, not a distributed or signed .app; a signed Mac release is a separate decision.

## Development

```bash
npm install          # runs the node-pty runtime rebuild
npm run dev
npm run typecheck
npm test
npm run build
npm run pack:check
```

`npm run dev` starts electron-vite and the app. Set `ZSHELL_DEBUG_PORT=9222` if you need the Chrome DevTools Protocol for inspection.

If the native module fails:

```bash
npm run rebuild
zshell --doctor
```

## Packaging

`npm pack` includes the built `out/` tree, the CLI launcher, presets, themes, and `config.example.json`. `@electron/rebuild` is a runtime dependency because global installs must rebuild node-pty against the ZShell runtime ABI.

The Homebrew formula will wrap the npm tarball, depend on node, and symlink the `zshell` bin. No cask, no .app.

## License

MIT. See `LICENSE`.

Third-party assets and licenses are listed in `NOTICE`. The Natural Earth land data is public domain. Chakra Petch and Fira Mono are SIL Open Font License.

## Project

- [CHANGELOG.md](CHANGELOG.md)
- [CONTRIBUTING.md](CONTRIBUTING.md)
- [SECURITY.md](SECURITY.md)
- [NOTICE](NOTICE)
- [LICENSE](LICENSE)
