// Plays the production build and saves the pictures shown in README.md.
// Run with: npx next build && node scripts/generate-screenshots.ts  (needs Google
// Chrome installed; rerun after changing how the screens look)
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { button, hold, shake, startApp } from "../e2e/helpers.ts";

const folder = fileURLToPath(new URL("../docs/screenshots/", import.meta.url));
mkdirSync(folder, { recursive: true });

const app = await startApp();
try {
  const context = await app.browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  // The same dice every time.
  await context.addInitScript(() => {
    let seed = 7;
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  });
  const page = await context.newPage();
  const save = async (name: string) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400); // the 3D table and the dice sliding to their places
    await page.screenshot({ path: `${folder}${name}.jpg`, type: "jpeg", quality: 85 });
    console.log("wrote", `docs/screenshots/${name}.jpg`);
  };

  await page.goto(app.url);
  await save("styles");
  await button(page, /^Jogar com Cassino/).click();
  await shake(page);
  await save("casino");
  await button(page, "Tampar").click();
  await save("covered");
  await button(page, "Ver meus dados").click();
  await hold(page, /^Terminar rodada/);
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
} finally {
  await app.close();
}
