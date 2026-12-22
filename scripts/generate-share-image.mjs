// Renders the picture shown when the link is shared (WhatsApp and others),
// from the Casino picture of the style screen.
// Run with: node scripts/generate-share-image.mjs  (needs Google Chrome installed;
// rerun after generate-thumbnails.mjs changes the Casino style)
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const picture = readdirSync(`${root}public/styles`).find((file) => file.startsWith("casino-"));
const table = `data:image/webp;base64,${readFileSync(`${root}public/styles/${picture}`).toString("base64")}`;

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Inter:wght@500&display=block">
<style>
  body { margin: 0; height: 630px; display: flex; align-items: center; gap: 72px; padding: 0 84px; box-sizing: border-box;
    background: radial-gradient(90% 120% at 30% 40%, #18271F, #0F1714); color: #F3EEE3; }
  img { width: 462px; height: 462px; border-radius: 48px; box-shadow: 0 0 0 6px #5A3A22; }
  h1 { margin: 0; font: 400 132px/1 "DM Serif Display", serif; }
  p { margin: 24px 0 0; font: 500 40px/1.35 Inter, sans-serif; color: #A9B3AC; }
</style>
<img src="${table}"><div><h1>Perudo</h1><p>Seu copo de dados<br>no celular</p></div>`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: `${root}app/opengraph-image.jpg`, type: "jpeg", quality: 88 });
await browser.close();
console.log("wrote app/opengraph-image.jpg");
