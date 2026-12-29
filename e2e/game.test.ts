import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { button, dice, endRound, hold, holdAway, launchBrowser, newPhone, nextRound, play, round, shake, startApp, title, type TestApp } from "./helpers.ts";

let app: TestApp;
before(async () => {
  app = await startApp();
});
after(() => app.close());

const blockStorage = () => {
  Object.defineProperty(window, "localStorage", { get: () => { throw new Error("blocked"); } });
};

const path = (page: Page) => new URL(page.url()).pathname;

/** From opening the app to the style screen, with no game yet. */
async function chooseOffline(page: Page) {
  await page.goto(app.url);
  await button(page, "Jogar offline").click();
  await button(page, /^Jogar com/).waitFor();
}

async function openStyles(page: Page) {
  await button(page, "Ver regras").click();
  await button(page, "Trocar estilo").click();
  await page.waitForURL("**/estilo");
}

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
    await chooseOffline(page);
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

    await endRound(page);
    await button(page, "Tirar um").click();
    await page.reload();
    await button(page, "Chacoalhar 3 dados").waitFor();
  });

  for (const pointer of ["finger", "mouse"] as const) {
    phoneTest(`sliding off a hold button keeps the hold, and letting go early still cancels (${pointer})`, {}, async (page) => {
      await play(page, app);
      await shake(page);
      await holdAway(page, /^Terminar rodada/, pointer, 400);
      await button(page, /^Segure para terminar/).waitFor();
      await page.waitForTimeout(1300); // long enough for a hold that was not given up
      await button(page, "Tampar").waitFor();
      await holdAway(page, /^Terminar rodada/, pointer, 1400);
      await button(page, "Tirar um").waitFor();
    });
  }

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
    await chooseOffline(page);
    await button(page, /Vidro líquido/).click();
    await page.reload();
    await button(page, "Jogar com Vidro líquido").waitFor();
  });

  phoneTest("a game that breaks the app can be left behind", {}, async (page) => {
    await play(page, app);
    await shake(page);
    const room = JSON.stringify({ version: 1, name: "Ana", code: "ZZZZ" });
    await page.evaluate((saved) => localStorage.setItem("perudo-online", saved), room);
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
    assert.equal(await page.evaluate(() => localStorage.getItem("perudo-online")), room, "the room has nothing to do with it");
  });

  phoneTest("a broken save does not stop the app", {}, async (page) => {
    await page.addInitScript(() => localStorage.setItem("perudo", '{"version":1,"themeId":"mono","game":{"phase":9}}'));
    await play(page, app);
    assert.equal(await title(page), "Cinco dados");
  });

  phoneTest("the game works with storage blocked", {}, async (page) => {
    await page.addInitScript(blockStorage);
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
    await hold(page, /^(Recomeçar partida|Segure para recomeçar)/, 1400); // enough to end a round, not to start over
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
    assert.equal((await dice(page)).length, 1);
    assert.equal(await page.locator(".status").textContent(), "Sua mão"); // nothing about palifico
    await endRound(page);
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

  phoneTest("the style screen opens at its top, even after it was scrolled", { width: 320, height: 568 }, async (page) => {
    const scrolled = () => page.locator(".picker").evaluate((picker) => picker.scrollTop);
    await chooseOffline(page);
    await button(page, /^Jogar com/).scrollIntoViewIfNeeded();
    assert.ok((await scrolled()) > 0);
    await button(page, /^Jogar com/).click();
    await shake(page);
    await openStyles(page);
    await page.waitForTimeout(300);
    assert.equal(await scrolled(), 0);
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

    await chooseOffline(page);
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

    await button(page, /^Continuar com/).click();
    await waitForLocks(3);
    assert.deepEqual(await held(), [false, false, true]);
  });

  phoneTest("opening the app with a saved game goes straight to it", {}, async (first) => {
    // Another tab of the same phone, so that its history starts with this opening.
    const page = await first.context().newPage();
    // Notes whether the home screen was ever in sight at "/".
    await page.addInitScript(() => {
      const look = () => {
        const app = document.querySelector(".app");
        if (location.pathname === "/" && app?.checkVisibility({ visibilityProperty: true })) {
          sessionStorage.setItem("seen", "yes");
        }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    const seen = () => page.evaluate(() => sessionStorage.getItem("seen"));
    await page.goto(app.url);
    await page.waitForFunction(() => sessionStorage.getItem("seen") === "yes"); // with nothing saved, it is
    await button(page, "Jogar offline").click();
    await button(page, /^Jogar com/).click();
    await shake(page);
    await page.evaluate(() => sessionStorage.clear());

    // Slow, to give "/" all the time to show up while the game is on its way.
    await page.route("**/jogar", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await route.continue();
    });
    // Where the player was before opening the app.
    const before = `${app.url}manifest.webmanifest`;
    await page.goto(before);
    await page.goto(app.url);
    await page.waitForURL("**/jogar");
    await button(page, "Ver meus dados").waitFor();
    assert.equal(await seen(), null);
    await page.goBack(); // "/" is not left behind to come back to
    assert.equal(page.url(), before);
  });

  phoneTest("no page shows the wrong screen before the app runs", {}, async (page) => {
    await play(page, app);
    await page.route("**/*.js", (route) => route.abort());
    for (const address of ["", "jogar", "estilo", "online", "sala"]) {
      await page.goto(app.url + address);
      // "/" goes on to the game, and "/sala" without a room waits for the app to run.
      await page.waitForURL(app.url + (address || "jogar"));
      assert.equal(await page.locator(".app").isVisible(), false, `/${address}`);
    }
  });

  phoneTest("going back to the home screen gives the game up, but not the style", {}, async (page) => {
    await chooseOffline(page);
    await button(page, /Vidro líquido/).click();
    await button(page, "Jogar com Vidro líquido").click();
    await shake(page);
    await button(page, "Ver regras").click();
    await button(page, /^Voltar ao início/).click(); // a tap is not enough
    await button(page, "Segure para voltar").waitFor();
    assert.equal(path(page), "/jogar");
    await hold(page, /^(Voltar ao início|Segure para voltar)/);
    await button(page, "Jogar offline").waitFor();
    assert.equal(path(page), "/");
    await page.waitForFunction(() => document.activeElement?.textContent === "Perudo", undefined, { timeout: 5000 });
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("perudo")!));
    assert.deepEqual([saved.themeId, saved.game], ["glass", null]);

    await page.reload();
    await button(page, "Jogar offline").waitFor();
    assert.equal(path(page), "/");
    await button(page, "Jogar offline").click();
    await button(page, "Jogar com Vidro líquido").click();
    await button(page, "Chacoalhar").waitFor(); // a new game
  });

  phoneTest("the game can be given up with storage blocked", {}, async (page) => {
    await page.addInitScript(blockStorage);
    await play(page, app);
    await shake(page);
    await button(page, "Ver regras").click();
    await hold(page, /^(Voltar ao início|Segure para voltar)/);
    await button(page, "Jogar offline").click();
    await button(page, /^Jogar com/).click();
    await button(page, "Chacoalhar").waitFor();
  });

  phoneTest("each page opens and reloads on its own", {}, async (page) => {
    await page.goto(`${app.url}estilo`);
    await button(page, /^Jogar com/).waitFor();
    await page.goto(`${app.url}jogar`); // nothing saved: a new game, right here
    await button(page, "Chacoalhar").waitFor();
    assert.equal(path(page), "/jogar");
    await shake(page);
    const hand = await dice(page);

    await page.reload();
    await button(page, "Ver meus dados").click();
    assert.deepEqual(await dice(page), hand);

    await page.goto(`${app.url}estilo`);
    await button(page, /^Continuar com/).waitFor();
    await page.reload();
    await button(page, /Vidro líquido/).click();
    await button(page, "Continuar com Vidro líquido").click();
    await button(page, "Ver meus dados").click();
    assert.deepEqual(await dice(page), hand);
    assert.equal(path(page), "/jogar");
  });

  phoneTest("the phone's back button goes from the styles to the game, not round in circles", {}, async (page) => {
    await play(page, app);
    await shake(page);
    const hand = await dice(page);
    const picture = async () => {
      await page.waitForTimeout(300);
      return (await page.screenshot({ clip: { x: 0, y: 190, width: 390, height: 400 } })).toString("base64");
    };
    const original = await picture();

    await openStyles(page);
    await page.goBack();
    await button(page, "Tampar").waitFor();
    assert.equal(path(page), "/jogar");
    assert.equal(await page.getByRole("dialog").count(), 0, "the rules are closed");
    assert.deepEqual(await dice(page), hand);
    assert.equal((await picture()) === original, true, "the table looks the same as before");

    await openStyles(page);
    await button(page, /^Continuar com/).click();
    await button(page, "Tampar").waitFor();
    assert.equal(await page.getByRole("dialog").count(), 0, "the rules are closed");
    await page.goBack(); // out of the app, not to another of its screens
    assert.equal(page.url(), "about:blank");
  });

  test("a game the browser froze comes back with the dice covered and the rules closed", { timeout: 60_000 }, async () => {
    const browser = await launchBrowser({ freezesPages: true });
    try {
      const page = await (await newPhone({ ...app, browser })).newPage();
      await play(page, app);
      await shake(page);
      const hand = await dice(page);
      await button(page, "Ver regras").click();
      await page.goto(`${app.url}estilo`); // loaded in full, as with a bad network
      await button(page, /^Continuar com/).click(); // the same style, and nothing played
      await button(page, "Ver meus dados").waitFor();
      await page.goBack({ waitUntil: "commit" });
      await button(page, "Ver meus dados").click({ timeout: 5000 });
      assert.equal(await page.getByRole("dialog").count(), 0);
      assert.deepEqual(await dice(page), hand);
    } finally {
      await browser.close();
    }
  });

  phoneTest("leaving the game while the dice roll does not leave them rolling", { animated: true }, async (page) => {
    await play(page, app);
    await button(page, "Chacoalhar").click();
    await button(page, "Ver regras").click();
    assert.equal(await page.locator(".actions .primary").isDisabled(), true, "still rolling");
    await button(page, "Trocar estilo").click();
    await page.waitForURL("**/estilo");
    await page.goBack();
    await button(page, "Tampar").waitFor({ timeout: 1000 });
  });

  phoneTest("the style can change with storage blocked, without losing the game", {}, async (page) => {
    await page.addInitScript(blockStorage);
    await play(page, app);
    await shake(page);
    await nextRound(page, "Tirar um");
    const hand = await dice(page);

    await openStyles(page);
    await button(page, /Vidro líquido/).click();
    await button(page, "Continuar com Vidro líquido").click();
    assert.equal(await round(page), "Rodada 2");
    assert.deepEqual(await dice(page), hand);
    await openStyles(page);
    await button(page, "Continuar com Vidro líquido").waitFor();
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
      await endRound(page);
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
