import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { button, dice, launchBrowser, newPhone, nextRound, play, round, shake, startApp, type TestApp } from "./helpers.ts";

let app: TestApp;
let page: Page;

before(async () => {
  app = await startApp();
  page = await (await newPhone(app, { offline: true })).newPage();
  await play(page, app);
  await shake(page);
  await allKept(page);
});
after(() => app.close());

/** Waits until the app can open without the network. */
async function allKept(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const kept = async () => (await Promise.all(["/", "/jogar", "/estilo", "/online", "/sala"].map((page) => caches.match(page)))).every(Boolean);
    while (!(await kept()) || !navigator.serviceWorker.controller) await new Promise((r) => setTimeout(r, 50));
  });
  await page.waitForLoadState("networkidle");
}

/** Opens the app again and plays, with the network failing. */
async function reopen() {
  const start = Date.now();
  await page.goto(app.url);
  await button(page, "Ver meus dados").click();
  assert.equal((await dice(page)).length, 5);
  return Date.now() - start;
}

test("without internet the home screen says so, and only the offline game is on", { timeout: 30_000 }, async () => {
  const context = await newPhone(app, { offline: true });
  try {
    const home = await context.newPage();
    await home.goto(app.url);
    await allKept(home);
    const online = button(home, "Jogar online");
    const notice = home.getByText("Sem internet. O jogo offline funciona normalmente.");
    assert.equal(await online.isEnabled(), true);
    await context.setOffline(true); // live, on the open screen
    await notice.waitFor();
    assert.equal(await online.isDisabled(), true);
    await home.reload(); // and when opened like that
    await notice.waitFor();
    assert.equal(await online.isDisabled(), true);
    await context.setOffline(false);
    await notice.waitFor({ state: "detached" });
    assert.equal(await online.isEnabled(), true);
  } finally {
    await context.close();
  }
});

test("a server error opens the saved app, now and later", { timeout: 30_000 }, async () => {
  app.setNetwork("error");
  await reopen();
  await reopen();
});

test("a stuck network opens the saved app after a short wait", { timeout: 30_000 }, async () => {
  app.setNetwork("stuck");
  const elapsed = await reopen();
  assert.ok(elapsed < 5000, `opened in ${elapsed} ms`);
});

test("the page is kept with every file it needs", { timeout: 30_000 }, async () => {
  app.setNetwork("ok");
  const missing = await page.evaluate(async () => {
    // Page data ("_rsc") is never kept, on purpose: see public/sw.js.
    const loaded = performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .filter((url) => !new URL(url).searchParams.has("_rsc"));
    const checks = loaded.map(async (url) => ((await caches.match(url)) ? null : url));
    return (await Promise.all(checks)).filter(Boolean);
  });
  assert.deepEqual(missing, []);
});

test("files of past builds go away, without losing any in use", { timeout: 30_000 }, async () => {
  await page.evaluate(async () => {
    const [name] = await caches.keys();
    await (await caches.open(name)).put("/_next/static/chunks/past-build.js", new Response("old"));
  });
  await page.reload();
  await page.evaluate(async () => {
    while (await caches.match("/_next/static/chunks/past-build.js")) await new Promise((r) => setTimeout(r, 50));
  });
  app.setNetwork("error");
  await reopen();
  app.setNetwork("ok");
});

for (const network of ["error", "stuck"] as const) {
  test(`with the network in ${network}, each page opens and leads to the others`, { timeout: 60_000 }, async () => {
    app.setNetwork(network);
    /** From a tap to the next page, loaded from the copy if need be. */
    const change = async (tap: string | RegExp, arrives: string | RegExp) => {
      const start = Date.now();
      await button(page, tap).click();
      await button(page, arrives).waitFor();
      const elapsed = Date.now() - start;
      assert.ok(elapsed < 3900, `"${arrives}" after ${elapsed} ms`); // never the wait twice
    };

    await page.goto(app.url);
    await button(page, "Ver meus dados").waitFor();
    await page.goto(`${app.url}jogar`);
    await button(page, "Ver regras").click();
    await change("Trocar estilo", /^Continuar com/);
    await change(/^Continuar com/, "Ver meus dados");
    await page.goto(`${app.url}estilo`);
    await change(/^Continuar com/, "Ver meus dados");

    await page.goto(`${app.url}online?codigo=K7P4`); // a link to a room, with its code
    await button(page, "Criar uma sala").waitFor();
    assert.equal(await page.getByLabel("Código da sala").inputValue(), "K7P4");
    await page.goto(`${app.url}sala`); // no room saved: on to the entry screen
    await button(page, "Criar uma sala").waitFor();

    await page.evaluate(() => localStorage.clear());
    await page.goto(app.url);
    await change("Jogar online", "Criar uma sala");
    await page.goto(app.url);
    await change("Jogar offline", /^Jogar com/);
    await change(/^Jogar com/, "Chacoalhar");
    await shake(page);
    app.setNetwork("ok");
  });
}

test("what Next.js fetches to change pages is never kept", { timeout: 30_000 }, async () => {
  await page.goto(`${app.url}jogar`);
  await button(page, "Ver regras").click();
  await button(page, "Trocar estilo").click();
  await button(page, /^Continuar com/).click();
  await page.waitForLoadState("networkidle");
  const pageData = await page.evaluate(async () => {
    const [name] = await caches.keys();
    const cache = await caches.open(name);
    const entries = await Promise.all(
      (await cache.keys()).map(async (request) => {
        const type = (await cache.match(request))!.headers.get("Content-Type") ?? "";
        return new URL(request.url).searchParams.has("_rsc") || type.startsWith("text/x-component") ? request.url : null;
      }),
    );
    return entries.filter(Boolean);
  });
  assert.deepEqual(pageData, []);
});

test("a page kept by an old version keeps its files until all pages can be renewed", { timeout: 30_000 }, async () => {
  await page.goto(`${app.url}jogar`);
  await page.waitForLoadState("networkidle");
  await page.evaluate(async () => {
    const [name] = await caches.keys();
    const cache = await caches.open(name);
    const html = { headers: { "Content-Type": "text/html" } };
    await cache.put("/estilo", new Response('<script src="/_next/static/chunks/old-version.js"></script>', html));
    await cache.put("/jogar", new Response((await (await cache.match("/jogar"))!.text()) + "<!--old-->", html));
    await cache.put("/_next/static/chunks/old-version.js", new Response("old"));
    await cache.put("/_next/static/chunks/past-build.js", new Response("old"));
  });
  const kept = () =>
    page.evaluate(async () => ({
      oldFile: Boolean(await caches.match("/_next/static/chunks/old-version.js")),
      oldStyles: (await (await caches.match("/estilo"))!.text()).includes("old-version"),
      oldGame: (await (await caches.match("/jogar"))!.text()).includes("<!--old-->"),
    }));
  /** Waits for the clean-up that follows each opening of the app. */
  const cleanedUp = (file: string) =>
    page.evaluate(async (url) => {
      while (await caches.match(url)) await new Promise((r) => setTimeout(r, 50));
    }, `/_next/static/chunks/${file}`);

  app.breakPath("/estilo"); // one of the new pages can't be had
  await page.reload();
  await cleanedUp("past-build.js");
  assert.deepEqual(await kept(), { oldFile: true, oldStyles: true, oldGame: true });

  app.breakPath(null);
  await page.reload();
  await page.evaluate(async () => {
    while ((await (await caches.match("/estilo"))!.text()).includes("old-version")) await new Promise((r) => setTimeout(r, 50));
  });
  await page.reload();
  await cleanedUp("old-version.js");
  assert.deepEqual(await kept(), { oldFile: false, oldStyles: false, oldGame: false });
});

test("a new icon with the same name replaces the kept one", { timeout: 30_000 }, async () => {
  await page.goto(app.url);
  await page.evaluate(async () => {
    const icon = "/icons/icon-192.png";
    const [name] = await caches.keys();
    await (await caches.open(name)).put(icon, new Response("old"));
    await fetch(icon);
    while ((await (await caches.match(icon))!.text()) === "old") await new Promise((r) => setTimeout(r, 50));
  });
});

test("going back to a page the browser froze never saves its old game over the current one", { timeout: 60_000 }, async () => {
  const browser = await launchBrowser({ freezesPages: true });
  try {
    const page = await (await newPhone({ ...app, browser }, { offline: true })).newPage();
    // Touches the old page while it waits for the network: Playwright itself would wait for the new one.
    await page.addInitScript(() => {
      window.addEventListener("pageshow", (event) => {
        if (!event.persisted) return;
        setTimeout(() => {
          const visible = [...document.querySelectorAll(".app")].some((app) => app.checkVisibility({ visibilityProperty: true }));
          sessionStorage.setItem("touched", visible ? "visible" : "hidden");
          document.querySelector<HTMLElement>(".hand-actions button")!.click();
        }, 300);
      });
    });
    await play(page, app);
    await shake(page);
    await allKept(page);
    await page.goto(`${app.url}estilo`); // loaded in full, as with a bad network
    await button(page, /Vidro líquido/).click();
    await button(page, "Continuar com Vidro líquido").click();
    await button(page, "Ver meus dados").click();
    await nextRound(page, "Tirar um");
    const hand = await dice(page);

    app.setNetwork("stuck");
    await page.goBack({ waitUntil: "commit" });
    await button(page, "Ver meus dados").click();
    assert.equal(await round(page), "Rodada 2");
    assert.deepEqual(await dice(page), hand);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("touched")), "hidden");
  } finally {
    app.setNetwork("ok");
    await browser.close();
  }
});
