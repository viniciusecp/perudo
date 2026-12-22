import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { button, dice, newPhone, play, shake, startApp, type TestApp } from "./helpers.ts";

let app: TestApp;
let page: Page;

before(async () => {
  app = await startApp();
  page = await (await newPhone(app, { offline: true })).newPage();
  await play(page, app);
  await shake(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    while (!(await caches.match("/")) || !navigator.serviceWorker.controller) await new Promise((r) => setTimeout(r, 50));
  });
  await page.waitForLoadState("networkidle");
});
after(() => app.close());

/** Opens the app again and plays, with the network failing. */
async function reopen() {
  const start = Date.now();
  await page.goto(app.url);
  await button(page, "Ver meus dados").click();
  assert.equal((await dice(page)).length, 5);
  return Date.now() - start;
}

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
    const loaded = performance.getEntriesByType("resource").map((entry) => entry.name);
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
