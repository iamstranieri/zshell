# Security policy

## Supported versions

| Version | Supported |
|---|---|
| 0.2.x | yes |
| 0.1.x | no |

## Reporting a vulnerability

Do not open a public issue for a vulnerability. Use GitHub private vulnerability reporting if it is enabled for this repository, or contact the maintainer directly.

Do not include API tokens, customer data, private endpoints, or `.env` contents in a report. Redact logs and screenshots.

## Scope

ZShell is a local macOS desktop app. It spawns the user's login shell, reads local system metrics, and can run commands declared in the local JSON config. The config file is trusted code.

Relevant areas:

- PTY spawning and shell environment handling
- IPC between the renderer and the main process
- Config parsing and command execution
- HTTP integrations and token handling
- Renderer isolation, CSP, and navigation handlers

Out of scope:

- Attacks that require the attacker to already control the local user account
- Malicious commands that the user put in their own config
- Vulnerabilities in macOS or third-party CLIs that ZShell invokes
- Issues that only affect unsupported versions

## Design notes

- Renderer has `contextIsolation`, sandboxing, no Node integration, and a strict CSP.
- No telemetry.
- Outbound HTTP is limited to widgets the user configures.
- API tokens are read from environment variables named by `tokenRef`, not stored in config.
- SSH vault metadata lives in `vault/vault.json` (`0600`) under the app user data directory. Imported and generated private keys are copied to `vault/keys/` (`0600`); keys in `~/.ssh` are only referenced by path. Private key contents are never sent to the renderer.
- `exec`, `launcher`, `git`, `docker`, `kubernetes`, and `tailscale` run local CLI commands from config.
