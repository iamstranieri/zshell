import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

const root = process.cwd();
const svg = readFileSync(join(root, "assets", "icon.svg"));
const iconset = join(tmpdir(), "zshell.iconset");

const sizes = [
  ["icon_16x16.png", 16],
  ["icon_16x16@2x.png", 32],
  ["icon_32x32.png", 32],
  ["icon_32x32@2x.png", 64],
  ["icon_128x128.png", 128],
  ["icon_128x128@2x.png", 256],
  ["icon_256x256.png", 256],
  ["icon_256x256@2x.png", 512],
  ["icon_512x512.png", 512],
  ["icon_512x512@2x.png", 1024],
];

rmSync(iconset, { recursive: true, force: true });
mkdirSync(iconset, { recursive: true });

const png = await sharp(svg).resize(1024, 1024).png().toBuffer();
writeFileSync(join(root, "assets", "icon.png"), png);

for (const [name, size] of sizes) {
  await sharp(svg)
    .resize(size, size, { kernel: "lanczos3" })
    .png()
    .toFile(join(iconset, name));
}

const icns = join(root, "assets", "icon.icns");
execFileSync("iconutil", ["-c", "icns", iconset, "-o", icns], {
  stdio: "inherit",
});

const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({
  resolveWithObject: true,
});
const alphaAt = (x, y) => data[(y * info.width + x) * 4 + 3];
const corners = [
  alphaAt(0, 0),
  alphaAt(info.width - 1, 0),
  alphaAt(0, info.height - 1),
  alphaAt(info.width - 1, info.height - 1),
];

console.log(`icon.png  ${info.width}x${info.height}  ${(png.length / 1024).toFixed(0)} kB`);
console.log(`icon.icns ${(readFileSync(icns).length / 1024).toFixed(0)} kB`);
console.log(`corner alpha: ${corners.join(", ")}`);
if (!existsSync(icns) || corners.some((value) => value !== 0)) {
  process.exitCode = 1;
}
