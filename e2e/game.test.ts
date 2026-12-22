import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { button, dice, hold, newPhone, nextRound, play, round, shake, startApp, title, type TestApp } from "./helpers.ts";

let app: TestApp;
before(async () => {
  app = await startApp();
});
after(() => app.close());

/** Runs a test on its own phone and fails on any error in the page. */
function phoneTest(name: string, options: Parameters<typeof newPhone>[1], run: (page: Page) => Promise<void>) {
  test(name, { timeout: 60_000 }, async () => {
    const context = await newPhone(app, options);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await run(page);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

describe("telas", { concurrency: 4 }, () => {
  phoneTest("closing the app in the middle of a game does not lose it", {}, async (page) => {
    await page.goto(app.url);
    await button(page, /Mono redondo/).click();
    await button(page, "Jogar com Mono redondo").click();
    await shake(page);
    await nextRound(page, "Tirar um");
    const hand = await dice(page);
    assert.equal(hand.length, 4);

    await page.reload();
    await button(page, "Ver meus dados").waitFor(); // covered, not in sight of the whole table
    assert.equal(await round(page), "Rodada 2");
    await button(page, "Ver meus dados").click();
    assert.deepEqual(await dice(page), hand);
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute("style") ?? ""), "");

    await hold(page, /^Terminar rodada/);
    await button(page, "Tirar um").click();
    await page.reload();
    await button(page, "Chacoalhar 3 dados").waitFor();
  });

  phoneTest("the style screen does not flash before a saved game opens", {}, async (page) => {
    await play(page, app);
    await page.route("**/*.js", (route) => route.abort()); // what is painted before the app itself runs
    await page.reload();
    assert.equal(await page.locator(".app").isVisible(), false);
  });

  phoneTest("closing during the animation does not roll again", { animated: true }, async (page) => {
    await play(page, app);
    await button(page, "Chacoalhar").click();
    await page.waitForTimeout(300);
    const rolled = await page.evaluate(() => JSON.parse(localStorage.getItem("perudo")!).game.roll.faces);
    await page.reload();
    await button(page, "Ver meus dados").click();
    assert.deepEqual(await dice(page), rolled.map((face: number) => `Dado ${face}`));
  });

  phoneTest("without a game, the chosen style is remembered", {}, async (page) => {
    await page.goto(app.url);
    await button(page, /Vidro líquido/).click();
    await page.reload();
    await button(page, "Jogar com Vidro líquido").waitFor();
  });

  phoneTest("a game that breaks the app can be left behind", {}, async (page) => {
    await play(page, app);
    await shake(page);
    // Only the game screen uses it, so this breaks the app each time the saved game opens.
    await page.addInitScript(() => {
      window.ResizeObserver = class {
        constructor() {
          throw new Error("broken");
        }
      } as unknown as typeof ResizeObserver;
    });
    await page.reload();
    assert.equal(await title(page), "Algo deu errado");
    await button(page, "Tentar de novo").click();
    await page.waitForLoadState();
    assert.equal(await title(page), "Algo deu errado");
    await hold(page, /^Nova partida/);
    await button(page, /^Jogar com/).waitFor();
  });

  phoneTest("a broken save does not stop the app", {}, async (page) => {
    await page.addInitScript(() => localStorage.setItem("perudo", '{"version":1,"themeId":"mono","game":{"phase":9}}'));
    await play(page, app);
    assert.equal(await title(page), "Cinco dados");
  });

  phoneTest("the game works with storage blocked", {}, async (page) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", { get: () => { throw new Error("blocked"); } });
    });
    await play(page, app);
    await shake(page);
    assert.equal((await dice(page)).length, 5);
  });

  phoneTest("starting over needs a long press", {}, async (page) => {
    await play(page, app);
    await shake(page);
    await nextRound(page, "Tirar um");
    await button(page, "Ver regras").click();
    await button(page, /^Recomeçar partida/).click();
    assert.equal(await round(page), "Rodada 2");
    await hold(page, /^(Recomeçar partida|Segure para recomeçar)/);
    assert.equal(await round(page), "Rodada 1");
    await button(page, "Chacoalhar").waitFor();
  });

  phoneTest("a wrong choice can be corrected without rolling again", {}, async (page) => {
    await play(page, app);
    await shake(page);
    assert.equal(await button(page, "Corrigir dados").count(), 0);
    await nextRound(page, "Tirar um");
    const hand = await dice(page);
    await button(page, "Corrigir dados").click();
    await button(page, "Manter").click();
    const corrected = await dice(page);
    assert.equal(corrected.length, 5);
    assert.deepEqual(corrected.slice(0, 4), hand);
  });

  phoneTest("leaving the game by mistake can be undone", {}, async (page) => {
    await play(page, app);
    await shake(page);
    for (let i = 0; i < 4; i += 1) await nextRound(page, "Tirar um");
    await page.getByText("Palifico! Avise a mesa").waitFor();
    await hold(page, /^Terminar rodada/);
    await button(page, "Tirar um").click();
    await button(page, "Sair da partida").click();
    assert.equal(await title(page), "Você saiu");
    await button(page, "Foi engano, voltar").click();
    await button(page, "Chacoalhar 1 dado").waitFor();
  });

  phoneTest("the style can change in the middle of a game", {}, async (page) => {
    await play(page, app);
    await shake(page);
    const hand = await dice(page);
    await button(page, "Ver regras").click();
    await button(page, "Trocar estilo").click();
    await button(page, /Vidro líquido/).click();
    await button(page, "Continuar com Vidro líquido").click();
    assert.deepEqual(await dice(page), hand);
  });

  phoneTest("the table comes back after the phone drops the 3D drawing", {}, async (page) => {
    await play(page, app);
    await shake(page);
    const picture = async () => (await page.screenshot({ clip: { x: 0, y: 190, width: 390, height: 400 } })).toString("base64");
    const original = await picture();
    await page.evaluate(() => {
      const gl = document.querySelector("canvas")!.getContext("webgl2")!;
      const extension = gl.getExtension("WEBGL_lose_context")!;
      Object.assign(window, { restore: () => extension.restoreContext() });
      extension.loseContext();
    });
    await page.locator(".flat-dice").waitFor(); // meanwhile, a flat table
    assert.equal(await page.locator(".flat-dice svg").count(), 5);
    await page.evaluate(() => (window as unknown as { restore: () => void }).restore());
    await page.locator(".flat-dice").waitFor({ state: "detached" });
    await page.waitForTimeout(300);
    assert.equal((await picture()) === original, true, "the table looks the same as before");
  });

  phoneTest("the screen stays on during the game, also after leaving the app and coming back", {}, async (page) => {
    // The browser's own locks, kept in a list to look at.
    await page.addInitScript(() => {
      const locks: WakeLockSentinel[] = [];
      const request = navigator.wakeLock.request.bind(navigator.wakeLock);
      navigator.wakeLock.request = async (type) => {
        const lock = await request(type);
        locks.push(lock);
        return lock;
      };
      Object.assign(window, { locks });
    });
    const held = () =>
      page.evaluate(() => (window as unknown as { locks: WakeLockSentinel[] }).locks.map((lock) => !lock.released));
    const waitForLocks = (count: number) =>
      page.waitForFunction((n) => (window as unknown as { locks: unknown[] }).locks.length === n, count);

    await page.goto(app.url);
    assert.deepEqual(await held(), []);
    await button(page, /^Jogar com/).click();
    await waitForLocks(1);
    await shake(page);
    await button(page, "Tampar").click();
    assert.deepEqual(await held(), [true]); // one lock is enough

    // What the browser does when the app leaves the screen and comes back.
    await page.evaluate(async () => {
      await (window as unknown as { locks: WakeLockSentinel[] }).locks[0].release();
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitForLocks(2);
    assert.deepEqual(await held(), [false, true]);

    await button(page, "Ver regras").click();
    await button(page, "Trocar estilo").click();
    await page.waitForFunction(() => (window as unknown as { locks: WakeLockSentinel[] }).locks.every((lock) => lock.released));
  });

  phoneTest("the game goes on when the phone refuses to keep the screen on, and asks again on a tap", {}, async (page) => {
    await page.addInitScript(() => {
      Object.assign(window, { refusals: 0 });
      navigator.wakeLock.request = async () => {
        (window as unknown as { refusals: number }).refusals += 1;
        throw new DOMException("refused", "NotAllowedError");
      };
    });
    await play(page, app);
    await shake(page);
    assert.equal((await dice(page)).length, 5);
    assert.ok((await page.evaluate(() => (window as unknown as { refusals: number }).refusals)) >= 2);
  });

  phoneTest("a phone without 3D plays on a flat table", { animated: true }, async (page) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return type.includes("webgl") ? null : Reflect.apply(original, this, [type, ...rest]);
      } as typeof original;
    });
    await play(page, app);
    await page.locator(".flat-cup").waitFor();
    await shake(page);
    assert.equal(await page.locator(".flat-dice svg").count(), 5);
    await button(page, "Tampar").click();
    await page.locator(".flat-cup").waitFor();
  });

  for (const [width, height] of [[320, 568], [375, 667], [390, 844], [568, 320], [844, 390]]) {
    phoneTest(`text, dice and buttons don't overlap at ${width} x ${height}`, { width, height }, async (page) => {
      await play(page, app);
      await shake(page);
      const table = await page.locator(".table-area").boundingBox();
      await hold(page, /^Terminar rodada/);
      await button(page, "Tirar um").waitFor();
      assert.deepEqual(await page.locator(".table-area").boundingBox(), table, "the table stays in place");
      const boxes = [];
      for (const part of [".status", ".table-area", ".actions"]) boxes.push((await page.locator(part).boundingBox())!);
      for (const box of boxes) {
        assert.ok(box.y >= 0 && box.y + box.height <= height && box.x >= 0 && box.x + box.width <= width, "on screen");
      }
      const [status, area, actions] = boxes;
      const apart = (a: typeof status, b: typeof status) =>
        a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
      assert.ok(apart(status, area) && apart(area, actions) && apart(status, actions));
      assert.ok(area.height >= 240, `room for the dice: ${area.height}`);
    });
  }
});
