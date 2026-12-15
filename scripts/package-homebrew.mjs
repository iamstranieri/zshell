import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const version = pkg.version;
const appSource = join(root, "dist", "ZShell-darwin-arm64", "ZShell.app");

if (!existsSync(appSource)) {
  console.error(
    "Missing dist/ZShell-darwin-arm64/ZShell.app. Run: node scripts/package-dmg.mjs --arch arm64"
  );
  process.exit(1);
}

const stage = join(root, "dist", "homebrew-arm64");
rmSync(stage, { recursive: true, force: true });
mkdirSync(join(stage, "bin"), { recursive: true });

try {
  execFileSync("cp", ["-cR", appSource, join(stage, "ZShell.app")], {
    stdio: "inherit",
    cwd: root,
  });
} catch {
  execFileSync("cp", ["-R", appSource, join(stage, "ZShell.app")], {
    stdio: "inherit",
    cwd: root,
  });
}

for (const file of ["README.md", "CHANGELOG.md", "LICENSE", "NOTICE"]) {
  copyFileSync(join(root, file), join(stage, file));
}

const cli = `const fs = require('node:fs')
const path = require('node:path')
const { runCli } = require('./cli-config.cjs')
const root = path.resolve(__dirname, '..')
const candidates = [
  path.join(root, 'ZShell.app'),
  '/Applications/ZShell.app',
  path.join(process.env.HOME || '', 'Applications', 'ZShell.app')
]
const app = candidates.find((entry) =>
  fs.existsSync(path.join(entry, 'Contents', 'Resources', 'app', 'package.json'))
)
if (!app) {
  console.error('[zshell] ZShell.app was not found. Reinstall the cask.')
  process.exit(1)
}
const appDir = path.join(app, 'Contents', 'Resources', 'app')
if (!runCli(process.argv, appDir)) {
  console.error('[zshell] unknown command')
  process.exit(1)
}
process.exit(process.exitCode ?? 0)
`;
writeFileSync(join(stage, "bin", "cli.cjs"), cli);
copyFileSync(join(root, "bin", "cli-config.cjs"), join(stage, "bin", "cli-config.cjs"));

const wrapper = `#!/bin/sh
set -e
target="$0"
while [ -L "$target" ]; do
  dir="$(CDPATH= cd -- "$(dirname -- "$target")" && pwd)"
  link="$(readlink "$target")"
  case "$link" in
    /*) target="$link" ;;
    *) target="$dir/$link" ;;
  esac
done
root="$(CDPATH= cd -- "$(dirname -- "$target")/.." && pwd)"
app=""
for candidate in "/Applications/ZShell.app" "$HOME/Applications/ZShell.app" "$root/ZShell.app"; do
  if [ -x "$candidate/Contents/MacOS/ZShell" ]; then
    app="$candidate"
    break
  fi
done
if [ -z "$app" ]; then
  echo "[zshell] ZShell.app was not found. Reinstall the cask." >&2
  exit 1
fi
binary="$app/Contents/MacOS/ZShell"
case "\${1:-}" in
  --help|-h)
    cat <<'HELP'
zshell ${version}

Usage: zshell [options]
       zshell <command>

Launch:
  --config <path>   use a specific config file
  --preset <name>   override the preset (tron, blade, minimal, ops)
  --focus           start with the terminal only
  --foreground      keep the launcher attached to this terminal for debugging
  --status          show the app, runtime and log locations
  --onboarding      open the first-run setup wizard
  --doctor          check ZShell runtime, config, shell, node-pty and metrics
  --version         print the version
  --help            print this help

Commands (work while ZShell is running):
  workspace [name]  list workspaces, pin one, or use auto
  theme [name]      list or switch the theme
  widget list       list base widgets
  widget add <type> add a widget to the first free grid cell
  widget remove <id>
                    remove a widget

ZShell launches in the background and returns the prompt immediately.
Logs: ~/Library/Application Support/ZShell/logs/main.log
Config defaults to ~/Library/Application Support/ZShell/config.json.
HELP
    exit 0
    ;;
  --version)
    echo "zshell ${version}"
    exit 0
    ;;
  --status)
    echo "zshell ${version}"
    echo "app: $app"
    if [ -f "$app/Contents/Resources/app/package.json" ]; then
      installed="$(sed -n 's/.*"version": "\\([^"]*\\)".*/\\1/p' "$app/Contents/Resources/app/package.json" | head -n 1)"
      [ -n "$installed" ] && echo "bundle: $installed"
    fi
    echo "log: $HOME/Library/Application Support/ZShell/logs/main.log"
    exit 0
    ;;
  workspace|theme|widget)
    exec env ELECTRON_RUN_AS_NODE=1 "$binary" "$root/bin/cli.cjs" "$@"
    ;;
esac
foreground="\${ZSHELL_FOREGROUND:-0}"
for arg in "$@"; do
  if [ "$arg" = "--foreground" ] || [ "$arg" = "--doctor" ]; then
    foreground=1
  fi
done
if [ "$foreground" = "1" ]; then
  exec "$binary" "$@"
fi
log="$HOME/Library/Application Support/ZShell/logs/main.log"
mkdir -p "$(dirname "$log")"
if [ -f "$log" ]; then
  size="$(stat -f%z "$log" 2>/dev/null || echo 0)"
  if [ "$size" -gt 1048576 ]; then
    mv -f "$log" "$log.1"
  fi
fi
/usr/bin/nohup "$binary" "$@" >> "$log" 2>&1 < /dev/null &
exit 0
`;
writeFileSync(join(stage, "bin", "zshell"), wrapper);
chmodSync(join(stage, "bin", "zshell"), 0o755);

const tarball = join(root, "dist", `zshell-${version}-macos-arm64.tar.gz`);
execFileSync("tar", ["-czf", tarball, "-C", stage, "."], { stdio: "inherit" });
const sha256 = execFileSync("shasum", ["-a", "256", tarball], { encoding: "utf8" })
  .trim()
  .split(/\s+/)[0];
console.log(`tarball: ${tarball}`);
console.log(`sha256: ${sha256}`);
