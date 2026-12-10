import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const version = pkg.version;
const requested = process.argv.includes("--arch")
  ? process.argv[process.argv.indexOf("--arch") + 1]
  : "both";
const arches = requested === "both" ? ["arm64", "x64"] : [requested];

if (!["arm64", "x64", "both"].includes(requested)) {
  console.error("Use --arch arm64, --arch x64, or omit it for both.");
  process.exit(1);
}

const ignoreDirs = [
  "src",
  "scripts",
  "dist",
  "bin",
  ".git",
  "node_modules/electron",
  "node_modules/@electron",
  "node_modules/@electron-internal",
  "node_modules/sharp",
  "node_modules/typescript",
  "node_modules/vite",
  "node_modules/electron-vite",
  "node_modules/@vitejs",
  "node_modules/@xterm",
  "node_modules/@fontsource",
  "node_modules/react",
  "node_modules/react-dom",
  "node_modules/@types",
  "node_modules/playwright-core",
  "node_modules/wrangler",
];

function run(command, args, options = {}) {
  execFileSync(command, args, { stdio: "inherit", cwd: root, ...options });
}

function rebuildPty(arch) {
  run("npx", ["electron-rebuild", "-f", "-w", "node-pty", "--arch", arch]);
}

function packageApp(arch) {
  const outDir = join(root, "dist", `ZShell-darwin-${arch}`);
  rmSync(outDir, { recursive: true, force: true });

  const ignore = [
    "^/(config\\.json|PROPOSAL\\.md|electron\\.vite\\.config\\.ts|\\.zshell-abi)$",
    ...ignoreDirs.map((dir) => `^/${dir.replaceAll(".", "\\.")}(/|$)`),
  ];

  run("npx", [
    "electron-packager",
    ".",
    "ZShell",
    "--platform=darwin",
    `--arch=${arch}`,
    "--no-asar",
    "--app-bundle-id=dev.zshell.app",
    `--app-version=${version}`,
    `--build-version=${version}`,
    "--overwrite",
    "--out=dist",
    "--prune=true",
    ...ignore.flatMap((pattern) => [`--ignore=${pattern}`]),
  ]);

  const app = join(outDir, "ZShell.app");
  const plist = join(app, "Contents", "Info.plist");
  copyFileSync(
    join(root, "assets", "icon.icns"),
    join(app, "Contents", "Resources", "ZShell.icns")
  );
  run("/usr/libexec/PlistBuddy", ["-c", "Set :CFBundleIconFile ZShell", plist]);
  try {
    run("/usr/libexec/PlistBuddy", [
      "-c",
      "Set :LSApplicationCategoryType public.app-category.developer-tools",
      plist,
    ]);
  } catch {
    run("/usr/libexec/PlistBuddy", [
      "-c",
      "Add :LSApplicationCategoryType string public.app-category.developer-tools",
      plist,
    ]);
  }
  run("codesign", ["--force", "--deep", "--sign", "-", app]);

  const pty = join(
    app,
    "Contents",
    "Resources",
    "app",
    "node_modules",
    "node-pty",
    "build",
    "Release",
    "pty.node"
  );
  const fileOutput = execFileSync("file", [pty], { encoding: "utf8" });
  const expected = arch === "arm64" ? "arm64" : "x86_64";
  if (!fileOutput.includes(expected)) {
    throw new Error(`node-pty architecture mismatch for ${arch}: ${fileOutput.trim()}`);
  }

  return app;
}

function makeDmg(arch, app) {
  const stage = join(root, "dist", `dmg-${arch}`);
  const label = arch === "x64" ? "intel" : "arm64";
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });

  try {
    run("cp", ["-cR", app, join(stage, "ZShell.app")]);
  } catch {
    run("cp", ["-R", app, join(stage, "ZShell.app")]);
  }
  symlinkSync("/Applications", join(stage, "Applications"));

  const buildNote =
    arch === "arm64"
      ? "Apple Silicon build. Use this on M1, M2, M3 or M4 Macs."
      : "Intel build for Intel Macs. On Apple Silicon this runs under Rosetta and macOS may show a support-ending notice. Use the arm64 DMG instead.";
  const readme = `ZShell ${version}

${buildNote}

1. Drag ZShell.app into the Applications folder.
2. On first launch, right-click ZShell.app and choose Open.
3. If macOS still blocks the app, run:

   xattr -dr com.apple.quarantine /Applications/ZShell.app

The app is ad-hoc signed, not notarized. It needs macOS 13 or newer and Zsh at /bin/zsh.
The DMG build does not need Node.js or Xcode Command Line Tools.

Source and release notes:
https://github.com/iamstranieri/zshell

Other install paths:
npm install -g @11metrics/zshell
brew tap iamstranieri/zshell && brew install --cask iamstranieri/zshell/zshell
`;
  writeFileSync(join(stage, "Read Me.txt"), readme);

  const dmg = join(root, "dist", `ZShell-${version}-${label}.dmg`);
  run("hdiutil", [
    "create",
    "-volname",
    "ZShell",
    "-srcfolder",
    stage,
    "-ov",
    "-format",
    "UDZO",
    "-imagekey",
    "zlib-level=9",
    dmg,
  ]);

  console.log(`dmg: ${dmg} (${(readFileSync(dmg).length / 1024 / 1024).toFixed(0)} MB)`);
}

if (!existsSync(join(root, "out", "main", "index.js"))) {
  console.error("Build output is missing. Run: npm run build");
  process.exit(1);
}

for (const arch of arches) {
  console.log(`\n==> ${arch}`);
  rebuildPty(arch);
  const app = packageApp(arch);
  makeDmg(arch, app);
}

console.log("\nrestoring arm64 node-pty");
rebuildPty("arm64");
console.log("done");
