// Plays the production build and saves the pictures shown in README.md.
// Run with: npm run redis && npx next build && node scripts/generate-screenshots.ts
// (needs Docker and Google Chrome installed; rerun after changing how the screens look)
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import {
  button,
  challenge,
  createRoom,
  endRound,
  heading,
  joinRoom,
  reveal,
  shake,
  startOnlineApp,
  writeBid,
} from "../e2e/helpers.ts";

const folder = fileURLToPath(new URL("../docs/screenshots/", import.meta.url));
mkdirSync(folder, { recursive: true });

const app = await startOnlineApp({ connectionMs: 270_000, awayMs: 60_000 });

async function newPhone() {
  const context = await app.browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  // The same dice every time, in the game on the device; online, the server rolls them.
  await context.addInitScript(() => {
    let seed = 7;
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  });
  return context.newPage();
}

async function savePicture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400); // the 3D table and the dice sliding to their places
  await page.screenshot({ path: `${folder}${name}.jpg`, type: "jpeg", quality: 85 });
  console.log("wrote", `docs/screenshots/${name}.jpg`);
}

try {
  const page = await newPhone();
  const save = (name: string) => savePicture(page, name);

  await page.goto(app.url);
  await button(page, "Jogar offline").waitFor();
  await save("home");
  await button(page, "Jogar offline").click();
  await button(page, /^Jogar com/).waitFor();
  await save("styles");
  await button(page, /^Jogar com Cassino/).click();
  await shake(page);
  await save("casino");
  await button(page, "Tampar").click();
  await save("covered");
  await button(page, "Ver meus dados").click();
  await endRound(page);
  await button(page, "Tirar um").click();
  await save("round-end");
  await button(page, "Voltar para os dados").click();

  for (const [name, style] of [["mono", "Mono redondo"], ["glass", "Vidro líquido"]]) {
    await button(page, "Ver regras").click();
    await button(page, "Trocar estilo").click();
    await button(page, new RegExp(`^${style}`)).click();
    await button(page, `Continuar com ${style}`).click();
    await save(name);
  }

  const [ana, bruno, carla] = [await newPhone(), await newPhone(), await newPhone()];
  const code = await createRoom(ana, app.url, "Ana", "Sexta do Perudo");
  await joinRoom(bruno, app.url, code, "Bruno");
  await joinRoom(carla, app.url, code, "Carla");
  await button(ana, "Começar com 3 jogadores").waitFor();
  await savePicture(ana, "room");
  await button(ana, "Começar com 3 jogadores").click();
  for (const phone of [ana, bruno, carla]) await shake(phone);
  await challenge(carla);
  await heading(ana, "Carla duvidou de Bruno");
  await savePicture(ana, "bid");
  await writeBid(ana, 5, 4);
  for (const phone of [carla, ana, bruno]) await reveal(phone);
  await button(ana, "Corrigir aposta").waitFor();
  await savePicture(ana, "result");
} finally {
  await app.close();
}
