# ZShell

A sci-fi Zsh terminal and configurable system monitor for macOS. The interface is a dark TRON-inspired console: thin luminous lines, dense telemetry, scanlines, and a real login shell in the center. It uses xterm.js, node-pty, and systeminformation.

Everything visible is driven by JSON: theme, top bar, grid layout, widget list, and per-widget options. No rebuild to rearrange the console.

## Requirements

- macOS 13 or newer
- Node.js 22.12 or newer for the npm CLI; the DMG does not need Node
- Xcode Command Line Tools for the npm native rebuild: `xcode-select --install`
- Zsh at `/bin/zsh` (the macOS default)

## Install

The npm package, Homebrew tap and DMG are the distribution channels.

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
npm install -g ./11metrics-zshell-0.9.0.tgz
zshell
```

The first launch copies `config.example.json` to:

```
~/Library/Application Support/ZShell/config.json
```

On first launch, after the boot screen, a two-step setup wizard asks for your interface (Sci-fi or Classic) and a starting layout (Programming focus, Networking focus, System monitor, or Minimal terminal). The result becomes your default workspace config. Re-run the wizard from `SETTINGS > APP > SETUP WIZARD` or `zshell --onboarding`.

The first launch also shows a short config hint in the app. `Cmd+,` opens the file, `Cmd+Shift+,` opens the settings panel, `Cmd+Shift+F` toggles focus mode, `Cmd+Shift+P` opens the workspace switcher.

`zshell` launches in the background and returns your prompt immediately. On npm installs, it builds a self-contained app at `~/Applications/ZShell.app`, so ZShell shows up in Spotlight, Launchpad and the Dock like a normal Mac app. The launcher writes app output to `~/Library/Application Support/ZShell/logs/main.log`.

The version chip in the topbar opens the update panel. It shows the app version, runtime and install channel, and checks the npm registry only when you open it or press CHECK UPDATES. On npm and Homebrew installs, APPLY UPDATE writes the upgrade command into the active terminal. DMG installs open the release page.

### Direct download

DMG builds are attached to the [v0.9.0 release](https://github.com/iamstranieri/zshell/releases/tag/v0.9.0):

- [Apple Silicon](https://github.com/iamstranieri/zshell/releases/download/v0.9.0/ZShell-0.9.0-arm64.dmg)
- [Intel](https://github.com/iamstranieri/zshell/releases/download/v0.9.0/ZShell-0.9.0-intel.dmg)

Apple Silicon Macs should use the arm64 DMG. The Intel DMG is for Intel Macs; on Apple Silicon it runs under Rosetta and macOS may show a support-ending notice for Intel apps.

The DMG is self-contained and does not need Node.js or Xcode Command Line Tools. It is ad-hoc signed, not notarized. On first launch, right-click ZShell.app and choose Open. If macOS still blocks it:

```bash
xattr -dr com.apple.quarantine /Applications/ZShell.app
```

### Homebrew

```bash
brew tap iamstranieri/zshell
brew trust iamstranieri/zshell
brew install --cask iamstranieri/zshell/zshell
```

Requires macOS 13 or newer on Apple Silicon. The cask installs `ZShell.app` into `/Applications` and links the `zshell` CLI, so it does not need Node.js or Xcode Command Line Tools. The app is ad-hoc signed, so the cask clears the quarantine attribute during install.

The npm package and the Homebrew cask install the same `zshell` command. Use one or the other; both share `~/Library/Application Support/ZShell`. The cask is arm64 only; the DMG covers both architectures and does not need Node.js. The app is ad-hoc signed, so expect a Gatekeeper prompt on first launch.

If npm 11 asks you to approve install scripts, allow `@11metrics/zshell` and `node-pty` once:

```bash
npm install -g --allow-scripts=@11metrics/zshell,node-pty @11metrics/zshell
```

ZShell also checks the node-pty ABI on first launch and rebuilds it if needed, so a blocked install script is not fatal.

If npm reports `EEXIST` for `/opt/homebrew/bin/zshell`, the Homebrew cask still owns the command. Remove it with `brew uninstall --cask zshell`, then reinstall the npm package.

The first launch can take 10 to 30 seconds while node-pty is checked against the runtime. Later launches are instant.

## CLI

```bash
zshell                          # launch in the background with the user config
zshell --config ./zshell.json   # explicit config file
zshell --preset blade           # override the preset
zshell --focus                  # terminal only, no widget grid
zshell --foreground             # stay attached to this terminal for debugging
zshell --status                 # show the app bundle, runtime and log paths
zshell --onboarding             # open the first-run setup wizard
zshell --doctor                 # check ZShell runtime, config, shell, node-pty, metrics
zshell --version
zshell --help
```

By default ZShell launches detached and the prompt returns immediately. App output goes to `~/Library/Application Support/ZShell/logs/main.log`. `--foreground` keeps the launcher attached and streams output to the terminal. `--doctor` always runs in the foreground and prints a one-line fix for each failed check.

While ZShell is running, the config stays live. These commands update it without restarting the app:

```bash
zshell theme matrix              # switch theme
zshell theme                     # current and available themes
zshell workspace ops             # pin a workspace
zshell workspace auto            # follow the terminal cwd again
zshell workspace                 # list workspaces
zshell widget list
zshell widget add timer --w 3 --h 2
zshell widget remove timer
```

`zshell widget add` places the widget in the first free grid cell. The app watches the config and reloads in place.

## Workspaces

A workspace is a dashboard layout that can follow the terminal working directory. It carries its own theme, effects, widgets and per-widget options on the standard 4-column grid. Switching applies all of it and keeps the terminal session, tabs and scrollback intact.

```json
"workspaces": [
  {
    "name": "ops",
    "label": "Ops",
    "match": { "cwd": ["~/Sites/infra", "~/Sites/ops"] },
    "theme": "blade",
    "effects": { "glow": 0.6, "scanlines": true, "boot": true },
    "widgets": [
      { "id": "term", "type": "terminal", "grid": { "col": 4, "row": 1, "w": 6, "h": 6 } },
      {
        "id": "probes",
        "type": "probes",
        "grid": { "col": 10, "row": 1, "w": 3, "h": 2 },
        "options": { "targets": [], "timeout": 3000 }
      }
    ]
  }
]
```

- `match.cwd` is a list of path prefixes. `~` expands to your home directory. The longest match wins.
- A workspace without its own `widgets`, `theme` or `effects` is materialized as a full copy of the base config on load, so a workspace never renders as a colors-only overlay. Saving from the settings panel writes the explicit values. The grid layout stays standard across workspaces.
- A workspace with `widgets` must include a terminal. Use the same terminal `id` as the base config (`term`) to preserve the live session. Non-terminal widgets remount with the workspace so their options apply cleanly.
- `terminal` settings stay global across workspaces.
- With no manual choice, the workspace follows the cwd. `Cmd+Shift+P` or `zshell workspace <name>` pins one; `zshell workspace auto` returns to the cwd match.
- The manual choice is stored in `~/Library/Application Support/ZShell/workspace.json`.
- `MANAGE` in the workspace switcher opens the settings panel on the Workspaces tab. `ADD WORKSPACE` copies the full base config (theme, effects, widgets and options); `DUPLICATE` clones an existing workspace; `EDIT WIDGETS` opens the widget builder targeted at that workspace; `COPY BASE WIDGETS` resets its widgets from the base config. Workspace layout values are fixed to the standard grid.

## Incidents

Incidents are local alert rules. They evaluate metrics already sampled by the app, HTTP probes and the process list. Active rules raise an alert bar and open a control panel; actions run in the active terminal.

```json
"incidents": [
  {
    "id": "cpu-hot",
    "label": "CPU load high",
    "severity": "warn",
    "metric": "cpu",
    "above": 98,
    "for": 60,
    "message": "CPU has been above 98% for 60 seconds.",
    "actions": [{ "label": "TOP", "command": "top -o cpu" }]
  },
  {
    "id": "api-down",
    "label": "API unreachable",
    "severity": "danger",
    "probe": { "name": "API", "url": "https://example.com", "expect": 200 },
    "for": 10,
    "actions": [{ "label": "CURL", "command": "curl -I https://example.com" }]
  },
  {
    "id": "nginx",
    "label": "nginx stopped",
    "process": "nginx",
    "running": true,
    "actions": [{ "label": "START", "command": "brew services start nginx", "confirm": true }]
  }
]
```

- Metric rules use `cpu`, `mem`, `disk` or `battery` with `above` or `below`.
- Probe rules poll every 15 seconds. `expect` defaults to 200.
- Process rules trigger when a process is missing (`running: true`, default) or present (`running: false`).
- `for` is a debounce in seconds. `severity` is `warn` or `danger`.
- `actions[].confirm` asks before writing the command into the terminal.
- No telemetry is involved. Everything runs locally.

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

- Grid coordinates are 1-based. The settings builder treats the screen as 4 fixed columns by 8 rows: width presets span 1 to 4 quarters and heights span 1 to 8 rows. Config `grid` values are stored in 12 base column units so existing dashboards stay valid.
- The terminal is a widget. Place it anywhere.
- Every widget has documented defaults, so `options` can be omitted.
- Options are validated per widget. A typo shows a warning bar and an error card for that widget, and the rest keeps running.
- A broken JSON file or an overlap keeps the last valid config active and shows a fault overlay with the exact path.
- The file is watched. Save and the UI updates without restarting the terminal.

The settings panel (topbar `SETTINGS` or `Cmd+Shift+,`) edits the same file through the schema. Tabs cover app, topbar, layout, terminal, base widgets, per-workspace widgets, workspaces and incidents. SAVE validates the whole config and rewrites the active file atomically. Saving writes the effective values, so anything inherited from a preset becomes explicit. In the Widgets tab, a fixed left palette lists every widget with its title and description and a filter box. Click a widget to add it at the first free standard position. Each widget has a standard SIZE preset for its type (for example Small, Medium, Large, plus Medium, Large, Wide and Full for the terminal), a COLUMN choice (Left, Center, Right) and a ROW choice (Top, Middle, Bottom). Choices that overlap another widget or do not fit the size are disabled, and the palette disables types with no free standard position. `AUTOPLACE` moves a widget to the first free standard spot. Layout columns and rows are fixed at 4 by 8, and workspaces use the same standard layout; only gap and padding remain editable in the Layout tab.

The full example is `config.example.json`. Widget contracts and defaults live in `src/shared/widget-defs.ts`.

Copy and paste work across the app: `Cmd+C`, `Cmd+V`, `Cmd+X`, `Cmd+A`, `Cmd+Z` and `Shift+Cmd+Z` work in widget inputs, Notes, SSH Vault, Serial forms, Settings fields, the options JSON editor and selected widget text. Right-click opens a native Cut/Copy/Paste/Select All menu on editable fields and selected text. Terminal panes and the Serial console register with the same command routing and keep their own Copy/Paste/Select all context menu.

### Presets and themes

Presets: `tron` (default), `blade`, `minimal`, `ops`.

Themes: `tron`, `classic`, `blade`, `matrix`, `nord`, `ghost`. A theme is a JSON file with UI colors, the 16-color terminal palette, and effect values. The `classic` theme sets `"variant": "classic"`, which switches the chrome to the clean interface: system typography, rounded panels and no scanlines or glow. Add your own to `~/Library/Application Support/ZShell/themes/`.

UI labels use a 12px minimum at `fontScale: 1`, body text is 13px to 15px, and Settings inputs are 14px. `app.fontScale` scales all text from 0.75 to 1.5. Faint label colors are tuned per theme for at least 4.5:1 contrast. Windows shorter than 850px use a compact vertical layout so single-row widgets such as the clock stay readable. The widget builder snaps to a fixed 4-column by 8-row grid; the terminal has Medium (half width, mid height), Large (half width, full height), Wide (three quarters, full height) and Full (full screen) presets.

## Widgets

Batch 1, core:

`terminal`, `clock`, `sysinfo`, `cpu`, `memory`, `processes`, `disk`, `network`, `filesystem`, `hardware`

Batch 2, system and ops:

`globe`, `connections`, `wifi`, `battery`, `thermal`, `gpu`, `git`, `probes`, `exec`, `logtail`, `notes`, `launcher`, `timer`, `ambient`

Batch 3, integrations:

`docker`, `weather`, `ticker`, `media`, `calendar`, `mail`, `kubernetes`, `cloud`, `tailscale`, `homeassistant`, `keyboard`, `themeeditor`, `multiwindow`, `soundfx`

Batch 4, SSH vault, serial and port forwarding:

`vault`, `serial`, `portforward`

Integrations that need a service or credentials render a `NOT CONFIGURED` state with a copyable snippet. Nothing calls out until you configure it.

Every configurable widget has a sliders icon in its card header. It opens an in-widget `WIDGET CONFIG` form generated from the same option schema as the JSON file, so you can configure a widget where you use it instead of editing raw JSON in Settings. Widgets that show a `NOT CONFIGURED` state also include a `CONFIGURE` button that opens the same form. The form covers toggles, numbers, selects, text fields, tag lists, checkbox groups and editable item lists such as probe targets, launcher buttons, globe markers, clock time zones, Home Assistant entities and serial defaults. Adding, editing and removing list entries works inline. `SAVE` validates against the widget schema and writes the options into the JSON config file, targeting the active workspace's widgets when the workspace owns its widget list and the base config otherwise. The dashboard updates immediately, `RESET DEFAULTS` restores the schema defaults, `CANCEL` and Escape close without writing, and validation errors are shown in the panel. The JSON config file and the Settings Widgets `OPTIONS` editor keep working and stay in sync with the in-widget form.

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

`filesystem` and `git` also write into the active terminal. The filesystem card follows the shell working directory. Click a folder name to browse it inside the card, or the arrow at the right edge to send `cd` to the active terminal. If the active terminal tab is connected over SSH, mosh, sftp or telnet, the arrow opens a new local terminal tab already started in that folder instead of sending a local macOS path to the remote shell. Clicking a file name does not write to the terminal. The pencil icon at the right edge of a file row opens the file editor. `+N MORE` loads all remaining entries and the list scrolls inside the card. The git card follows the terminal directory, shows inline actions, and draws the working tree of changed files:

```json
"options": {
  "followTerminal": true,
  "showActions": true,
  "showTree": true,
  "treeLimit": 40
}
```

`STATUS`, `PULL`, `PUSH`, `COMMIT` and `GRAPH` run against the card repository through `git -C`. `INIT` appears when the directory is not a repository. The commit form stages all changes before it writes the commit command into the terminal.

The file editor popover reads and writes files directly on disk. It recognizes common extensions (PHP, Blade, JS, JSX, TS, TSX, JSON, JSONC, CSS, SCSS, Sass, Less, HTML, Vue, Markdown, XML and SVG, YAML, SQL, Python, shell, Dockerfile, TOML, INI and env, Nginx and HTTP) and provides syntax highlighting, bracket matching, folding, autocomplete, undo and redo, search and replace (`Cmd+F`), two-space or four-space indentation and a line wrap toggle. Diagnostics show as gutter markers, wavy underlines and an issues panel with clickable line and column locations: parser errors for scripts, styles, markup and config languages, empty CSS values, Markdown fence, heading and link checks, strict XML tag matching, and a JSON and JSONC parser that pinpoints trailing commas, invalid numbers and escapes, and flags duplicate keys. JSON and JSONC files also show a valid or invalid badge. `FORMAT` (`Shift+Alt+F`) formats PHP, JS and TS, JSON and JSONC, CSS, SCSS and Less, HTML, Vue, Markdown and YAML through Prettier, SQL through sql-formatter and XML through the built-in formatter, and reports when a language has no formatter. `SAVE` (`Cmd+S`) writes atomically, keeps permissions and original line endings, and stops with an overwrite or reload prompt when the file changed on disk. Closing, reloading or leaving with unsaved edits asks first. Files above 2 MB, binary files and writes above 4 MB are rejected. Copy, cut, paste, select all, undo, redo and delete from the Edit menu work in the editor when it has focus. Indent and wrap choices are remembered.

`vault` is a Termius-style SSH workspace inside the grid: saved hosts, keychain, snippets and known hosts. After the first login from the vault, ZShell reads the remote login banner and replaces the host's generic server icon with an icon for the detected system (Debian, Ubuntu, Alpine, Arch, Fedora, Red Hat family, SUSE, macOS, BSD or Windows). When the login output has no recognizable system banner, such as macOS showing only `Last login`, ZShell waits for the first shell prompt and runs one compact probe (`sw_vers`, `/etc/os-release`, `uname -s`). The probe output is wrapped in an invisible OSC marker and parsed before rendering, and the probe only runs when the terminal confirms a foreground remote client is active. Editing the host address, user or port clears the stored system so the next login detects it again.

```json
"options": {
  "tab": "hosts",
  "showSidebar": true
}
```

- **Hosts** store a label, hostname, user, port, optional key, optional password and notes. Double-click a host (or press `CONNECT`) to write `ssh [-p port] [-i key] [-o IdentitiesOnly=yes] user@host` into the active terminal tab. If the active terminal tab is already in an SSH, mosh, sftp or telnet session, ZShell opens a new local terminal tab for the new connection instead, leaving the existing session untouched. When a saved password exists, ZShell supplies it once when the foreground SSH client reaches its password prompt; the password is never echoed or passed on the command line. The form shows a masked Password field when editing, and `Remove saved password` clears it. `IMPORT CONFIG` adds the concrete `Host` blocks from `~/.ssh/config`; aliases stay as the destination so `ProxyCommand`, `ProxyJump` and other config rules still apply.
- **Keys** lists private keys found in `~/.ssh` (referenced in place, read-only) plus keys added or generated in the vault. Stored keys live in `~/Library/Application Support/ZShell/vault/keys/` with `0600` permissions. `+ ADD KEY` opens a form to paste an existing private key (and optional public key) or choose a key file from disk. `+ NEW KEY` creates ED25519 or RSA pairs, optionally with a passphrase; passphrases are passed to `ssh-keygen` and never stored. `COPY PUB` copies the public key line.
- **Snippets** save commands. Double-click (or press `RUN`) sends the command to the active terminal; `COPY` puts it on the clipboard.
- **Known Hosts** groups `~/.ssh/known_hosts` by host with SHA256 fingerprints. `SCAN` runs `ssh-keyscan` for a host or `host:port` and appends the keys. `REMOVE` deletes every key line for that host and keeps a `known_hosts.old` backup.
- Vault data is stored in `~/Library/Application Support/ZShell/vault/vault.json` with `0600` permissions, separate from `config.json`. Host passwords live in `~/Library/Application Support/ZShell/vault/secrets.json` with `0600` permissions and stay in the main process; vault payloads expose only a `hasPassword` flag. Private key contents are never stored in the config or returned in vault payloads; a pasted key travels once from the form to the main process and is written with `0600` permissions.

`serial` is a local serial console widget with Termius-style connection settings.

```json
"options": {
  "port": "/dev/cu.usbserial-1420",
  "baudRate": 9600,
  "charset": "utf-8",
  "dataBits": 8,
  "stopBits": 1,
  "flowControl": "none",
  "parity": "none"
}
```

- **Serial Port** lists detected `/dev/cu.*` devices with a refresh button. A configured `port` that is not currently attached stays selectable so you can reconnect after replugging the adapter. **Baud rate** covers 300 through 921600.
- **Advanced** sets the charset (UTF-8, ASCII, Latin-1, UTF-16 LE, UTF-16 BE), data bits (8, 7, 6, 5), stop bits (1, 2), flow control (None, RTS/CTS, DSR/DTR, XON/XOFF) and parity (No, Odd, Even).
- **CONNECT** configures the device with `/bin/stty` and opens a live xterm serial console. Keystrokes are sent to the device and incoming bytes are decoded with the chosen charset. **DISCONNECT** closes the port, **RECONNECT** reopens it with the same settings, and **CONFIGURE** returns to the setup form. **CLOSE** collapses the setup form to a summary card. If the device is unplugged, the console shows the disconnect reason.
- Connection settings are remembered per widget id in the renderer profile (`zshell.serial.<id>`). Config `options` set initial defaults and update the form when saved. Serial traffic stays on the machine and goes only to the selected device node.

`portforward` is a Termius-style SSH port forwarding widget for local, remote and dynamic tunnels. Rules live in `widget.options.rules` in the JSON config file:

```json
"options": {
  "rules": [
    {
      "id": "fwd-db",
      "kind": "local",
      "label": "Postgres DB",
      "hostId": "host-prod",
      "host": "Prod jump",
      "localPort": 15432,
      "bindAddress": "127.0.0.1",
      "destAddress": "db.internal",
      "destPort": 5432
    }
  ]
}
```

- `+ NEW FORWARDING` opens the local forwarding form. The split button caret opens the Local, Remote and Dynamic menu, and the form has the same three-way segmented switch plus a small route diagram that updates with the fields.
- Local forwarding takes a local port, optional bind address, an SSH host, a destination address and destination port. Remote forwarding takes the remote SSH host, remote port, bind address, destination address and destination port. Dynamic forwarding takes the local port, bind address and SSH host for a SOCKS proxy.
- The `Hosts` button lists saved SSH Vault hosts and fills the host field with the vault label, storing `hostId` so the tunnel uses the vault host address, user, port and key. Typing a host instead clears `hostId` and accepts any SSH alias, hostname or `user@host` without spaces. `Bind address` accepts an IP, hostname, `localhost` or `*`.
- Required fields and port ranges are validated inline before saving. `SAVE` writes the rule to the config JSON through the same config save path, `START` opens a new terminal tab with the rule label and runs `ssh -N -o ExitOnForwardFailure=yes` with `-L`, `-R` or `-D` and the quoted forward specification. Vault port, key path and `IdentitiesOnly=yes` are added for vault hosts, and a saved vault password is armed once for the new session. If no terminal can open, the command is sent to the active terminal.
- Each rule row can copy its full SSH command, open the edit form or delete it. A rule that references a deleted vault host shows `VAULT HOST NOT FOUND` and disables `START` until it is edited. Forwarding rules contain no passwords or keys; secrets stay in the vault.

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
- Tabs with `Cmd+T` and `Cmd+W`. The last tab stays open. SSH tabs are labelled with the vault host label when connected from the vault, or with the target (`user@host`) for manual `ssh`, `mosh`, `sftp` or `telnet` sessions; the label returns to the local folder when the remote client exits.
- `Cmd+K` clears the scrollback. `Cmd+C` copies a selection. `Cmd+V` pastes with bracketed paste.
- `Cmd+Plus` and `Cmd+Minus` change the terminal font size. `Cmd+0` resets it.
- Drag a file onto the terminal to paste its quoted path.
- Right-click for copy, paste, select all, and clear.
- Links open in the default browser.
- The shell starts through an isolated `ZDOTDIR` shim: `compinit` runs before your `.zshrc`, your normal startup files load, and OSC 7 reports the working directory after each prompt. Your dotfiles are not modified. Set `terminal.shellIntegration` to `false` to disable it.

Window shortcuts: `Cmd+,` opens the config, `Cmd+Shift+,` opens settings, `Cmd+Shift+R` reloads it, `Cmd+Shift+F` toggles focus mode, `Cmd+Shift+W` closes the window. `zshell --focus` starts directly in that mode.

## Privacy and security

- No telemetry.
- Renderer runs with `contextIsolation`, sandboxing, and no Node integration. Strict CSP, no remote content.
- Outbound HTTP only happens for widgets you configure (weather, probes, calendar, ticker, cloud, Home Assistant) and for the version panel when you open it or press CHECK UPDATES. The check reads the npm registry for `@11metrics/zshell` and sends nothing else.
- Update commands are written into the active terminal only after you press APPLY UPDATE and confirm. ZShell does not install anything by itself.
- API tokens are read from environment variables named by `tokenRef`. They are never stored in the config.
- `vault` stores host, snippet and key metadata in `~/Library/Application Support/ZShell/vault/vault.json` with `0600` permissions, host passwords in `vault/secrets.json` with `0600`, and copies imported or generated keys into `vault/keys/` with `0600`. Keys in `~/.ssh` are referenced in place. Removals and scans update `~/.ssh/known_hosts` and keep a `known_hosts.old` backup. Private key material and passwords are never sent to the renderer; passwords are written only to a foreground SSH client when its password prompt appears.
- `serial` opens only `/dev/cu.*`, `/dev/tty.*` or `/dev/ttys*` character devices selected in the widget, configures them locally with `/bin/stty`, and exchanges data directly with that device. No serial data is sent over the network or written to the config.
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

ZShell runs on a Chromium-based desktop runtime. On npm installs, the CLI builds a self-contained `~/Applications/ZShell.app` from the installed runtime on first launch and refreshes its resources on version changes. Helper processes may still use the runtime's default name. The npm bundle is ad-hoc signed; DMG and Homebrew builds ship their own `ZShell.app` bundle.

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

The Homebrew cask downloads the self-contained arm64 tarball from the GitHub release, installs `ZShell.app` into `/Applications` and links the `zshell` launcher. It does not use npm at install time. The cask lives in `iamstranieri/homebrew-zshell`. Build the release tarball after packaging the arm64 app:

```bash
npm run package:brew
```

The DMGs are built with `@electron/packager` and `hdiutil`:

```bash
npm run package:dmg
```

The script rebuilds node-pty for each architecture, packages `ZShell.app`, fixes the bundle icon, signs ad hoc, and writes `ZShell-<version>-arm64.dmg` and `ZShell-<version>-intel.dmg` into `dist/`. The app bundles are not notarized; first launch needs right-click Open. The Intel build is for Intel Macs; on Apple Silicon it runs under Rosetta and macOS may show a support-ending notice.

## License

MIT. See `LICENSE`.

Third-party assets and licenses are listed in `NOTICE`. The Natural Earth land data is public domain. Chakra Petch and Fira Mono are SIL Open Font License.

## Project

- [CHANGELOG.md](CHANGELOG.md)
- [CONTRIBUTING.md](CONTRIBUTING.md)
- [SECURITY.md](SECURITY.md)
- [NOTICE](NOTICE)
- [LICENSE](LICENSE)
