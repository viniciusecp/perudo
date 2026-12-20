// Renders the PWA icons (PNG) from the same artwork as app/icon.svg.
// Run with: node scripts/generate-icons.mjs  (needs Google Chrome installed)
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

/** Die face with five pips; `padding` shrinks it into the maskable safe zone. */
function artwork(size, { rounded, padding }) {
  const face = size * (1 - 2 * padding) * 0.625;
  const start = (size - face) / 2;
  const pip = face * 0.094;
  const near = start + face * 0.244;
  const far = start + face * 0.756;
  const mid = size / 2;
  const pips = [
    [near, near], [far, near], [near, far], [far, far],
  ].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${pip}" fill="#0A0A0A"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <rect width="${size}" height="${size}" rx="${rounded ? size * 0.22 : 0}" fill="#0A0A0A"/>
    <rect x="${start}" y="${start}" width="${face}" height="${face}" rx="${face * 0.2}" fill="#FFFFFF"/>
    ${pips}<circle cx="${mid}" cy="${mid}" r="${pip}" fill="#D7192B"/></svg>`;
}

const icons = [
  { file: "public/icons/icon-192.png", size: 192, rounded: false, padding: 0 },
  { file: "public/icons/icon-512.png", size: 512, rounded: false, padding: 0 },
  { file: "public/icons/icon-maskable-512.png", size: 512, rounded: false, padding: 0.1 },
  { file: "app/apple-icon.png", size: 180, rounded: false, padding: 0 },
];

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true });
const page = await browser.newPage();
for (const icon of icons) {
  await page.setViewportSize({ width: icon.size, height: icon.size });
  await page.setContent(`<style>body{margin:0}</style>${artwork(icon.size, icon)}`);
  await page.locator("svg").screenshot({ path: root + icon.file, omitBackground: true });
  console.log("wrote", icon.file);
}
await browser.close();
