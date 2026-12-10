# Contributing to ZShell

ZShell is macOS only. Keep changes small and verifiable.

## Setup

```bash
npm install
npm run dev
```

If the native terminal module fails:

```bash
npm run rebuild
zshell --doctor
```

## Before you open a pull request

Run all of these:

```bash
npm run typecheck
npm test
npm run build
node bin/zshell.cjs --doctor
```

If the change touches terminal behavior, also open a real Zsh tab and check `ls`, `vim`, tab creation, copy and paste, and resize.

## Code layout

- `src/main`: ZShell main process, config loader, PTY manager, sampler, integrations.
- `src/preload`: the context bridge API.
- `src/shared`: config schema, types, widget metadata and option schemas.
- `src/renderer`: React UI, widgets, themes, terminal.
- `presets`: full config layouts.
- `themes`: theme token files.
- `scripts`: first-run ABI guard and postinstall.

Widget options belong in `src/shared/widget-defs.ts`. The renderer component goes in `src/renderer/widgets/` and the registry in `src/renderer/widgets/registry.ts`.

## Style

- TypeScript strict, no `any` unless the data is genuinely external.
- Match the existing CSS variable names and card structure.
- No new dependencies without a reason.
- No em dashes in code, comments, docs, or UI copy.
- No secrets, customer data, internal URLs, or tokens in commits, screenshots, or docs.
- Treat `config.json` as code. It can run local commands.

## Commits

Use conventional, scoped, imperative messages, for example:

```text
feat(terminal): add tab restore
fix(config): keep last known good on parse errors
docs(readme): document --focus
```

No pull request ceremony for this repository unless the change is large. Open an issue first for new widget types or changes to the config schema.

## License

By contributing, you agree that your contribution is licensed under the MIT License.
