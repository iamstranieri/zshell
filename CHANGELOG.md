# Changelog

All notable changes to ZShell are documented here. The format is based on Keep a Changelog, and this project uses Semantic Versioning.

## [0.9.0] - 2026-12-16

### Added

- `portforward` widget: a Termius-style SSH port forwarding manager with local, remote and dynamic tunnel rules stored in `widget.options.rules`. The split `+ NEW FORWARDING` button and Local, Remote, Dynamic menu open an in-widget form with a type segmented switch, live route diagram, inline validation, optional SSH Vault host picker, custom host entry, START in a new terminal tab, copy SSH command, edit and delete. Commands use `ssh -N -o ExitOnForwardFailure=yes` with `-L`, `-R` or `-D`, vault port and key options, and armed vault passwords for new tabs.
- In-widget configuration forms for every widget that uses options: a sliders icon in each configurable card header opens a `WIDGET CONFIG` panel generated from the widget option schema. Supports toggles, numbers, selects, text fields, tag lists, checkbox groups and editable item lists with add and remove controls for probe targets, launcher buttons, globe markers, clock zones, Home Assistant entities, serial defaults and all other widget options. The panel validates with the widget schema, remembers the field labels and hints, resets to defaults, closes with Escape and reports errors inline.
- In-widget config saves through the existing config file: `SAVE` writes the options to the active workspace's widgets when the workspace owns its widget list, or to the base config otherwise, then updates the dashboard immediately. Scope and config path are shown in the panel footer. JSON config file and Settings Widgets `OPTIONS` editor continue to work and stay authoritative.
- New shared widget config specs (`src/shared/widget-config.ts`) with sanitization tests and `src/shared/forward.ts` with rule schema, draft validation, summaries and command builders plus tests. `portforward` is registered in the widget library, fixed grid sizes, size presets and component registry.
- Filesystem widget: the pencil icon on a file row opens a file editor popover backed by CodeMirror 6. It recognizes PHP, Blade, JS, JSX, TS, TSX, JSON, JSONC, CSS, SCSS, Sass, Less, HTML, Vue, Markdown, XML and SVG, YAML, SQL, Python, shell, Dockerfile, TOML, INI and env, Nginx, HTTP and plain text, and shows the detected language and formatter availability.
- Editor syntax highlighting adapts to every theme through the terminal palette, with line numbers, active line, bracket matching, auto-closing brackets, folding gutter, autocomplete, multiple selections, undo and redo history, search and replace (`Cmd+F`), selection match highlighting, two-space or four-space indentation and a remembered line wrap toggle.
- Live diagnostics with gutter markers, wavy underlines, hover tooltips and a clickable issues panel: parser syntax errors for JavaScript, TypeScript, JSX, TSX, PHP, Blade, HTML, Vue, CSS, SCSS, Sass, Less, YAML, SQL, Python and Markdown; empty CSS declaration values and unterminated comments; Markdown unclosed code fences, heading spacing, empty links and undefined reference links; strict XML mismatched and unclosed tags; and a strict JSON and JSONC parser covering trailing commas, single quotes, bad escapes, invalid numbers, unterminated strings and duplicate keys. JSON and JSONC files show a live valid or invalid badge.
- `FORMAT` (`Shift+Alt+F`) uses Prettier for PHP, JavaScript, JSX, TypeScript, TSX, JSON, JSONC, CSS, SCSS, Less, HTML, Vue, Markdown and YAML, sql-formatter for SQL and a built-in pretty printer for XML. JSON formatting preserves large integer literals and numeric spelling. Languages without a formatter report it in the toolbar.
- Editor toolbar and status bar: save (`Cmd+S`), reload from disk, copy full path, format, indent selector, wrap toggle, issues toggle, line and column, selection count, line count, language, line endings, UTF-8 and file size. Unsaved edits prompt before close, reload or backdrop dismissal, and saving a file that changed on disk opens an overwrite, reload or cancel prompt.
- Main process file API for the editor (`fs:read`, `fs:write`) with 2 MB read and 4 MB write limits, binary file detection, CRLF normalization on read and preservation on save, atomic writes in the target directory that keep permissions and symlinks, and mtime based conflict detection.
- Editor focus registers with the shared Edit menu routing so copy, cut, paste, select all, undo, redo and delete work from the native menu and keyboard shortcuts. Registered edit targets can now optionally provide cut, undo, redo and delete handlers.

### Changed

- Clicking a file name in the Filesystem widget no longer types its path into the active terminal. Folder browsing, folder `cd` arrows and SSH-safe new-tab behavior are unchanged; files open through the pencil edit icon, and the directory listing refreshes when the editor closes.
- The file editor loads on demand the first time a file is opened, so the CodeMirror bundle and formatter chunks do not affect startup time.

## [0.8.4] - 2026-12-16

### Fixed

- macOS hosts now detect and show the Apple icon after the first login. macOS SSH sessions usually show only `Last login` without a distro banner, so when no OS banner is recognized ZShell waits for the first shell prompt and runs a one-shot probe using `sw_vers`, `/etc/os-release` or `uname -s`. The probe output is wrapped in an invisible OSC 777 marker and parsed before rendering, so the terminal stays clean. It only runs after confirming the foreground process is a remote client, and password, passphrase and host-key prompts are never mistaken for a shell prompt.
- Shell prompt detection also handles compact zsh prompts such as `MacBookAir%` as well as `user@host ~ %` and `user@host:~$`.

### Added

- Connecting a vault host while the active terminal tab is already in a remote session (ssh, autossh, mosh-client, sftp, ftp or telnet) now opens a new local terminal tab for the new SSH connection instead of typing `ssh` into the remote shell. The new tab gets the vault host label as soon as it opens, the saved password is armed for the new session, and the existing SSH tab keeps running untouched.
- Terminal tabs refresh their remote state when output goes idle, so SSH labels appear for direct vault launches and clear back to the local folder title when the remote client exits, even without pressing another key.

## [0.8.3] - 2026-12-16

### Added

- SSH Vault hosts now support an optional password field in the New Host and Edit Host forms. Saved passwords are stored in `~/Library/Application Support/ZShell/vault/secrets.json` with `0600` permissions, never returned in vault payloads (only a `hasPassword` flag is exposed), and shown as `[password]` in the host meta line.
- Connecting to a host with a saved password arms a one-shot password responder in the main process for the active terminal session. When the foreground SSH client prints a password prompt, ZShell writes the saved password into the PTY once, with terminal echo already disabled by SSH. The password never appears on the command line, in scrollback, or in logs. If the saved password is rejected, ZShell leaves further prompts to the user rather than retrying.
- Editing a host with a saved password shows a masked Password field with a `Saved password (leave blank to keep)` placeholder and a `Remove saved password` checkbox. Entering a new password replaces the saved one; deleting a host removes its stored password.
- Terminal tabs now show an SSH label while a remote client is active. Vault connections use the host label; manual `ssh`, `mosh-client`, `sftp`, `ftp` and `telnet` sessions use the target (`user@host`) parsed from the foreground remote process. The label reverts to the local folder when the remote client exits.

## [0.8.2] - 2026-12-15

### Added

- SSH Vault hosts now detect the remote operating system after the first login and show a system-specific icon on the host tile instead of the generic server icon. Supported icons: Debian, Ubuntu, Alpine Linux, Arch Linux, Fedora, Red Hat family (RHEL, CentOS, Rocky, AlmaLinux), SUSE, generic Linux, macOS, FreeBSD, OpenBSD, NetBSD and Windows.
- Detection reads the login banner and remote shell output passively without running extra commands in the SSH session. The echoed local `ssh` command is skipped and shell prompts are ignored, so usernames or hostnames like `ubuntu@host` do not trigger a false match.
- The detected OS and label persist with the host in `vault.json`. Editing only the label, group, key or notes keeps the icon; changing the address, user or port clears it so the next login re-detects.

### Fixed

- Filesystem folder jump arrows now detect when the active terminal tab is running a remote session (ssh, autossh, mosh-client, sftp, ftp or telnet). Instead of sending a local macOS `cd` path to the remote shell, ZShell opens a new local terminal tab already started in the selected folder and keeps the SSH tab untouched. Local tabs keep the existing `cd` behavior.
- Terminal tabs report their active PTY session and support opening a new local tab with a starting directory. The main process checks the foreground process group under the tab PTY to distinguish an active remote client from a local shell.

## [0.8.1] - 2026-12-15

### Fixed

- Copy and paste now work outside the terminal. Added a standard Edit menu (Undo, Redo, Cut, Copy, Paste, Paste and Match Style, Delete, Select All) that routes commands through the focused window, so widget inputs, Notes, SSH Vault forms, Serial forms, Settings fields, the options JSON editor and selected widget text all use the system clipboard.
- Right-click opens a native Cut/Copy/Paste/Select All menu on editable fields and selected widget text. The terminal keeps its own context menu.
- Widget body text and card metadata are selectable. Buttons and segmented controls stay non-selectable, and text inputs, textareas and selection ranges use text selection.
- Terminal panes and the Serial xterm console register with the shared edit command handler, so their copy and paste continue to work through the same menu shortcuts.

## [0.8.0] - 2026-12-15

### Changed

- Redesigned the Widgets settings tab into a visual dashboard builder. The widget dropdown is replaced by a fixed left library showing every widget with its title and description, plus a filter box. Clicking a widget adds it at the first free standard position on the grid.
- Replaced COL, ROW, W and H number inputs with standard SIZE, COLUMN and ROW dropdowns. Sizes are fixed per widget type (Small/Medium/Large presets, plus Medium/Large/Wide/Full for the terminal, which stays at half screen width or wider and mid or full height).
- Widget placement now snaps to a fixed 4-column by 8-row screen grid. Column choices are Left, Center and Right; row choices are Top, Middle and Bottom. Choices that overlap another widget or cannot fit the selected size are disabled, and widgets with no free standard position are disabled in the library.
- AUTOPLACE now moves a widget to the first free standard anchor position. Existing custom grid coordinates from older configs stay valid and can be snapped to the standard grid by picking a size or placement.
- Layout columns and rows are fixed at 4 by 8 in the Layout tab; gap and padding stay editable. Workspace cards no longer expose layout columns, rows, gap or padding and keep the standard grid.
- The Start grid line now reports the standard 4 by 8 layout.

## [0.7.0] - 2026-12-15

### Added

- `serial` widget: a Termius-style local serial console. It lists `/dev/cu.*` ports with refresh, selects baud rates from 300 to 921600, and has an Advanced section for charset (UTF-8, ASCII, Latin-1, UTF-16 LE/BE), data bits (8/7/6/5), stop bits (1/2), flow control (None, RTS/CTS, DSR/DTR, XON/XOFF) and parity (No, Odd, Even).
- CONNECT configures the port through `/bin/stty` and opens a live xterm console with bidirectional I/O and charset-aware encoding/decoding. DISCONNECT, RECONNECT and CONFIGURE manage the session; CLOSE collapses the setup form. Unexpected device removal shows the reason and offers reconnect.
- Connection settings persist per widget id in the renderer profile; config `options` set defaults and update the form. The widget opens at 4x5 cells and is available in `ADD WIDGET`, Settings widget options, and `zshell widget add serial`.
- Serial access runs entirely in the main process over existing Node APIs. No new native dependency, no network access, and only character device nodes under `/dev` are accepted. Sessions close when their window closes.

## [0.6.3] - 2026-12-15

### Changed

- Full UI readability and sizing pass across widgets, Settings, onboarding, SSH Vault and the terminal chrome. Minimum label size is now 12px at scale 1 (was 7px to 9px), body text is 13px to 15px, widget and Settings inputs are 36px to 40px tall with 13px to 14px text, and topbar and action buttons are 28px to 34px tall.
- Settings inputs are 40px tall with 14px text; Settings buttons and tabs are at least 28px tall. Vault inputs and search fields are 36px to 38px tall with 13px text.
- Added a compact vertical layout for windows shorter than 850px so the clock, CPU, memory and system widgets still fit on a 1280x800 or 1440x800 canvas without clipping.
- Widget sizing defaults: Timer, Sound and Keyboard widgets open with taller default cells; Notes defaults to 13px text.

### Fixed

- Processes widget now renders a proper process/CPU/memory grid instead of run-together columns, and Timer has its own styling.
- Clock widget uses a compact side-by-side time, date and day layout that fits one-row cards; System widget wraps key-values into up to two columns on short cards.
- Raised faint text colors in Blade, Ghost, Matrix, Nord and Tron themes, and lightened the Classic accent, so muted labels and accent text meet 4.5:1 contrast. Raised the loading pulse opacity floor.

## [0.6.2] - 2026-12-15

### Added

- `+ ADD KEY` in the SSH Vault Keys tab opens a form to paste an existing private key with an optional public key, or choose a key file from disk. Keys are stored in the vault keys folder with `0600` permissions, fingerprinted with `ssh-keygen`, and the public key is derived when possible. `+ NEW KEY` remains the generator form.

## [0.6.1] - 2026-12-15

### Fixed

- `zshell --onboarding` now opens the setup wizard in the already running window instead of only focusing it.
- The setup wizard can be closed with Close or Escape without saving, and the preview theme restores the active config when it closes.
- Rerunning the wizard keeps a manually pinned workspace, and pending onboarding state is scoped to the config file that created it.
- Choosing Classic keeps existing sci-fi glow and scanline values for when you switch back; classic styling disables them at render time.
- Onboarding accessibility: focus moves into the dialog, Escape closes it, steps expose `aria-current`, and errors and saving status are announced.
- Classic theme faint text contrast raised for small labels.
- AUTOPLACE errors clear when widgets change and are announced with `aria-live`.

## [0.6.0] - 2026-12-15

### Added

- First-run setup wizard after the boot screen: pick a Sci-fi or Classic interface, then a starting layout (Programming focus, Networking focus, System monitor, or Minimal terminal). The choice builds the default workspace config. Re-open it from `SETTINGS > APP > SETUP WIZARD` or `zshell --onboarding`.
- Classic interface theme (`classic`) with rounded cards, system typography, and no scanlines or glow. It is listed in the theme picker and selected by the Classic wizard option.
- `AUTOPLACE` in the widget editor finds the first free grid area and a fitting size for a widget. `ADD WIDGET` now uses per-widget preferred sizes.

### Changed

- `zshell` now launches in the background and returns the terminal prompt immediately. Logs go to `~/Library/Application Support/ZShell/logs/main.log`, `zshell --foreground` keeps the launcher attached for debugging, and `zshell --status` reports the app bundle, runtime and log paths.
- npm installs now build a self-contained `~/Applications/ZShell.app` with app resources and runtime dependencies instead of a wrapper under Application Support. The old wrapper is removed on the next launch.
- Version updates refresh only the app resources, Info.plist version and bundle signature when the Electron runtime is unchanged.
- The update panel detects npm installs from `~/Applications/ZShell.app`.
- Homebrew packaging (`npm run package:brew`) builds the arm64 tarball with the installed app and a detached CLI launcher.

### Fixed

- A second `zshell` launch focuses the existing main window and exits without keeping a terminal attached.
- Clicking the Dock icon or reactivating ZShell restores and focuses the existing main window.

## [0.5.0] - 2026-12-15

### Added

- `vault` widget (SSH Vault): sidebar with Hosts, Keys, Snippets and Known Hosts. Double-click a host to send `ssh` to the active terminal, or a snippet to run it.
- Host editor with label, host, user, port, key, group and notes. `IMPORT CONFIG` imports concrete `Host` blocks from `~/.ssh/config` while keeping aliases as the destination so ProxyCommand and ProxyJump still apply.
- Keychain that lists private keys from `~/.ssh`, imports a private key from disk, generates ED25519 or RSA key pairs into the vault with `0600` permissions, copies public keys and deletes stored keys. Passphrases are never stored.
- Known Hosts tab that groups `~/.ssh/known_hosts` by host with SHA256 fingerprints, scans new hosts with `ssh-keyscan`, and removes entries with a `known_hosts.old` backup.
- Vault data is stored separately in `~/Library/Application Support/ZShell/vault/vault.json` with `0600` permissions, and synced across open windows.

### Changed

- Workspaces now carry a full config: theme, effects, layout, widget set and per-widget options. New workspaces snapshot the base config, `DUPLICATE` clones an existing workspace, and the workspace card edits widgets and layout directly.

### Fixed

- Workspaces missing widgets, layout, theme or effects are materialized from the base config on load instead of applying only colors.
- Switching workspaces remounts non-terminal widgets so per-workspace options apply cleanly while the terminal session stays alive.

## [0.4.0] - 2026-12-10

### Added

- Shared shell bridge for widgets: commands run in the active terminal tab, and panels report when no terminal is ready.
- Filesystem jump arrows send `cd` to the active terminal while the card keeps its own browsing and follow-terminal behavior.
- Git actions for `STATUS`, `PULL`, `PUSH`, `COMMIT`, `GRAPH` and `INIT`, with an inline commit message form.
- Git working tree drawn in the card with directory rails, status marks and color by change type.
- Version chip in the topbar with an update panel: installed version, runtime, install channel, manual update check against the npm registry, and one-click update commands for npm and Homebrew installs.
- Settings panel for the active config: app and theme, topbar, layout, terminal, base widgets, per-workspace widgets, workspaces and incidents. SAVE validates with the shared schema and rewrites the JSON atomically.
- Workspace management from the panel: create, delete, rename, theme, cwd matches, layout and effect overrides, and a MANAGE action in the workspace switcher.

### Changed

- Launcher and incident actions use the same shell bridge as the filesystem and git cards.
- The filesystem `+N MORE` control loads all remaining entries, and the entry list scrolls inside the card.

### Fixed

- The filesystem list no longer hides entries behind a dead `+N MORE` label.
- Symlinked directories are listed as directories, so they get the cd arrow.

## [0.3.0] - 2026-12-10

### Added

- Workspaces: JSON-defined layouts that follow the terminal working directory. Switch manually with `Cmd+Shift+P` or `zshell workspace <name>`; select AUTO to follow the shell again.
- Incident mode: local rules for CPU, memory, disk, battery, HTTP probes and processes. Active incidents show an alert bar, a control panel, and runbook actions that write into the active terminal.
- CLI controls that apply to a running ZShell: `zshell theme`, `zshell workspace`, and `zshell widget add|remove|list`.
- Direct-download DMG builds for Apple Silicon and Intel, attached to the GitHub release.
- Example workspaces and incidents in `config.example.json`.

### Changed

- The app icon is fully transparent with macOS icon padding and a complete 16px to 1024px ICNS set.
- The configuration schema now includes `workspaces` and `incidents`. Broken workspace or incident entries degrade to config warnings instead of stopping the app.

## [0.2.1] - 2026-12-10

### Distribution

- Homebrew tap `iamstranieri/zshell` with a self-contained arm64 cask.
- Self-contained CLI tarball attached to the v0.2.1 GitHub release.

### Fixed

- Normalized the npm `bin` path to `bin/zshell.cjs`. npm 11 auto-corrected the leading `./` during the first publish; 0.2.1 ships the normalized form.
- Package metadata normalized with `npm pkg fix`.

## [0.2.0] - 2026-12-10

### Added

- `zshell --focus` starts with the terminal only. No widget grid, no boot animation, no first-run hint.
- First-run config hint with the resolved config path, the open-config shortcut, and the focus shortcut.
- Local ZShell.app wrapper so the macOS Dock and menu bar show ZShell, not the runtime's default name.
- Custom ZShell dock icon.
- Denser default layout: the system card is one row, the CPU card moves up, and the filesystem card gets a fourth row with 12 visible entries.
- Open-source project files: CHANGELOG, NOTICE, CONTRIBUTING, and SECURITY.
- Font license texts under `licenses/`.
- First public npm release as `@11metrics/zshell`.

### Changed

- Default sampling intervals are gentler: 1.5s for CPU and network, 2s for memory, 3s for disk, 5s for processes, 15s for battery and WiFi.
- The battery card now shows health and cycles on one line, which fixes the one-row Blade preset.
- Doctor output and CLI messages use "ZShell runtime" instead of the underlying runtime name.
- The app sets its process title to ZShell and keeps the ZShell name in the menu, About panel, window title, and dock icon.

### Fixed

- Clock card scrollbar caused by the day-progress bar.
- Battery card overflow in short layouts.
- Media widget reports a missing player cleanly instead of showing an AppleScript syntax error.
- `zsh` startup errors from completion scripts that run before `compinit`, through the isolated `ZDOTDIR` shim.
- Sampler intervals no longer over-poll when the window is hidden.

## [0.1.0] - 2026-12-10

### Added

- Initial ZShell build.
- Real Zsh terminal through node-pty and xterm.js, with tabs.
- Config-driven widget grid, presets, themes, and hot reload.
- 38 widget types across core, system, ops, and integrations.
- Tron, Blade, Matrix, Nord, and Ghost themes.
- Tron, Blade, Minimal, and Ops presets.
- CLI launcher, `--config`, `--preset`, `--doctor`, and `--version`.
- npm packaging with a first-run native module rebuild guard.
- JSON config validation, last-known-good fallback, and a fault overlay.
- Detached widget windows, focus mode, on-screen keyboard, theme editor, and sound effects.
