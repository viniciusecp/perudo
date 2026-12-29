// The online game up to the waiting room, in Chrome: two servers over one Redis
// (`npm run redis`), with short times.

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { BrowserContext, Page } from "playwright-core";
import {
  button,
  codeShown,
  createRoom,
  dice,
  hold,
  inRoom,
  joinRoom,
  launchBrowser,
  newOnlinePhone,
  newPhone,
  nextRound,
  play,
  round,
  shake,
  startOnlineApp,
  title,
  until,
  type OnlineApp,
} from "./helpers.ts";

/** Connections last, so only what a test breaks makes a phone open another. */
let app: OnlineApp;
/** Connections are swapped every second and a half. */
let swapping: OnlineApp;

before(async () => {
  app = await startOnlineApp({ connectionMs: 60_000, awayMs: 4000 });
  swapping = await startOnlineApp({ connectionMs: 1500, awayMs: 8000 });
});
after(() => Promise.all([app?.close(), swapping?.close()]));

const path = (page: Page) => new URL(page.url()).pathname;
const names = (page: Page) =>
  page.locator(".seats .seat-name").evaluateAll((all) => all.map((each) => each.firstChild!.textContent));
/** Waits for the table order to be this one. */
const seated = (page: Page, order: string[], timeout = 10_000) =>
  page.waitForFunction(
    (wanted) => [...document.querySelectorAll(".seats .seat-name")].map((each) => each.firstChild!.textContent).join() === wanted,
    order.join(),
    { timeout },
  );
const seat = (page: Page, name: string) => page.locator(".seats .seat").filter({ hasText: name });
const handle = (page: Page, name: string) => button(page, `Mover ${name} na ordem`);
const away = (page: Page, name: string) => seat(page, name).getByText("sem conexão");
const lost = (page: Page) => page.getByText("Sem conexão. Tentando de novo…");
const alert = (page: Page, text: string | RegExp) => page.getByRole("alert").filter({ hasText: text });
const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("aria-label"));

/** A screen just reached has the focus on its title, with no box around it: it is not a button. */
async function onTitle(page: Page, title: string) {
  await page.waitForFunction((text) => document.activeElement?.matches("h1") && document.activeElement.textContent === text, title, {
    timeout: 5000,
  });
  assert.equal(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle), "none");
}
/** The first round, with the cup still to be shaken. */
const matchStarted = (page: Page) => page.getByRole("heading", { name: "Cinco dados" }).waitFor();
const savedRoom = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("perudo-online") ?? "null"));

/** Phones of one test, told apart at the proxy; fails on any error in their pages. */
async function withPhones(
  on: OnlineApp,
  who: string[],
  run: (pages: Page[], ids: string[]) => Promise<void>,
  setUp: (context: BrowserContext) => Promise<void> = async () => {},
  options?: Parameters<typeof newPhone>[1],
) {
  phoneSet += 1;
  const ids = who.map((name) => `${name}-${phoneSet}`);
  const contexts = await Promise.all(ids.map((id) => newOnlinePhone(on, id, options)));
  const errors: string[] = [];
  try {
    const pages = await Promise.all(
      contexts.map(async (context) => {
        await setUp(context);
        const page = await context.newPage();
        page.on("pageerror", (error) => errors.push(error.message));
        return page;
      }),
    );
    await run(pages, ids);
    assert.deepEqual(errors, []);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
}
let phoneSet = 0;

/** A room with a phone for each name, the first one the host. */
const withRoom = (
  on: OnlineApp,
  who: string[],
  run: (pages: Page[], ids: string[], code: string) => Promise<void>,
  setUp?: (context: BrowserContext) => Promise<void>,
  options?: Parameters<typeof newPhone>[1],
) =>
  withPhones(
    on,
    who,
    async (pages, ids) => {
      const code = await createRoom(pages[0], on.url, who[0]);
      for (const [i, page] of pages.slice(1).entries()) await joinRoom(page, on.url, code, who[i + 1]);
      for (const page of pages) await seated(page, who);
      await run(pages, ids, code);
    },
    setUp,
    options,
  );

const actions = (on: OnlineApp, phone: string) =>
  on.requests.filter((made) => made.phone === phone && made.path.endsWith("/actions"));

/** Keeps every table order the screen showed. */
async function watchOrder(context: BrowserContext) {
  await context.addInitScript(() => {
    const shown: string[] = [];
    new MutationObserver(() => {
      const order = [...document.querySelectorAll(".seats .seat-name")].map((each) => each.firstChild!.textContent).join();
      if (order && shown.at(-1) !== order) shown.push(order);
    }).observe(document, { subtree: true, childList: true, characterData: true });
    Object.assign(window, { shown });
  });
}
const shown = (page: Page) => page.evaluate(() => (window as unknown as { shown: string[] }).shown);

/** Orders of the table, each one move of one seat from the one before, and none twice. */
const ORDERS = [
  "Ana Bia Caio Duda", "Ana Bia Duda Caio", "Ana Duda Bia Caio", "Duda Ana Bia Caio", "Duda Ana Caio Bia",
  "Ana Duda Caio Bia", "Ana Caio Duda Bia", "Ana Caio Bia Duda", "Caio Ana Bia Duda", "Caio Ana Duda Bia",
  "Caio Duda Ana Bia", "Duda Caio Ana Bia", "Duda Caio Bia Ana", "Caio Duda Bia Ana", "Caio Bia Duda Ana",
  "Caio Bia Ana Duda", "Bia Caio Ana Duda", "Bia Caio Duda Ana", "Bia Duda Caio Ana", "Duda Bia Caio Ana",
  "Duda Bia Ana Caio", "Bia Duda Ana Caio", "Bia Ana Duda Caio", "Bia Ana Caio Duda",
].map((order) => order.split(" "));

/** Whose handle turns one order into the next, by going down one seat. */
const movedDown = (from: string[], to: string[]) => from[from.findIndex((name, at) => name !== to[at])];

// One at a time: the proxy's turns and counts are what the tests look at.
describe("online connection", { concurrency: false }, () => {
  test("two phones on different servers keep each other up to date", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia"], async ([ana, bia], [anaId, biaId], code) => {
      const serverOf = (phone: string) => app.streams(phone).at(-1)!.server;
      await until(() => app.streams(anaId).length === 1 && app.streams(biaId).length === 1, "one connection each");
      // Turns are shared with refused connections; one more load puts Bia on the other server.
      if (serverOf(anaId) === serverOf(biaId)) {
        await bia.reload();
        await inRoom(bia);
      }
      await until(() => app.streams(biaId).length === 1, "one connection");
      assert.notEqual(serverOf(anaId), serverOf(biaId));
      assert.match(code, /^[A-HJKMNP-Z2-9]{4}$/);

      await handle(ana, "Ana").press("ArrowDown");
      await seated(bia, ["Bia", "Ana"]);
      await seat(bia, "Ana").filter({ hasText: "dono da sala" }).waitFor();
      await seat(bia, "Bia").filter({ hasText: "você" }).waitFor();
      await button(bia, "Sair da sala").click();
      await seated(ana, ["Ana"]);
      await joinRoom(bia, app.url, code);
      await seated(ana, ["Ana", "Bia"]);

      await bia.reload(); // the saved code, and the cookie the place
      await seated(bia, ["Ana", "Bia"]);
      assert.equal(await seat(ana, "Bia").count(), 1);
    }));

  test("swapping connections loses no change, repeats none and never goes back", { timeout: 90_000 }, () =>
    // Three screens, so that connections taking turns don't keep a phone on one server.
    withRoom(
      swapping,
      ["Ana", "Bia", "Caio"],
      async ([ana, bia], [anaId, biaId], code) => {
        const fourth = await addPlayer(swapping, code, "Duda");
        await seated(ana, ORDERS[0]);
        await seated(bia, ORDERS[0]);
        const opened = (phone: string) => swapping.requests.filter((made) => made.phone === phone && made.path.endsWith("/events"));
        const before = [opened(anaId).length, opened(biaId).length];
        const earlier = [(await shown(ana)).length, (await shown(bia)).length];
        const start = Date.now();
        for (let i = 1; i < ORDERS.length; i += 1) {
          await handle(ana, movedDown(ORDERS[i - 1], ORDERS[i])).press("ArrowDown");
          await ana.waitForTimeout(250);
        }
        const elapsed = Date.now() - start;
        const last = ORDERS.at(-1)!;
        await seated(ana, last);
        await seated(bia, last);
        await ana.waitForTimeout(2000); // and stays there, through further swaps
        for (const [i, page, phone] of [[0, ana, anaId], [1, bia, biaId]] as const) {
          assert.deepEqual(await names(page), last);
          const seen = (await shown(page)).slice(earlier[i] - 1).map((order) => ORDERS.findIndex((each) => each.join() === order));
          assert.ok(!seen.includes(-1), "only orders that were made");
          assert.deepEqual(seen, [...seen].sort((a, b) => a - b), "never went back");
          const swaps = opened(phone).length - before[i];
          assert.ok(swaps >= 3, `${swaps} swaps`);
          assert.ok(Math.max(...opened(phone).map((made) => made.alongside)) <= 2, "never more than two at once");
          assert.equal(new Set(opened(phone).map((made) => made.server)).size, 2, "both servers");
          console.log(`# ${phone}: ${swaps} new connections during ${elapsed} ms of changes, ${seen.length} orders shown`);
        }
        assert.equal(actions(swapping, anaId).length, ORDERS.length - 1, "one request for each change");
        await fourth.close();
      },
      watchOrder,
    ));

  test("two taps at the same time both count", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia", "Caio"], async ([ana, bia, caio], _ids, code) => {
      for (let turn = 1; turn <= 5; turn += 1) {
        app.holdTaps(2); // both reach the servers together
        await Promise.all([button(bia, "Sair da sala").click(), button(caio, "Sair da sala").click()]);
        await seated(ana, ["Ana"]);
        await joinRoom(bia, app.url, code, "Bia");
        await joinRoom(caio, app.url, code, "Caio");
        await seated(ana, ["Ana", "Bia", "Caio"]);
      }
      assert.equal(await ana.getByRole("alert").filter({ hasText: /./ }).count(), 0);
    }));

  test("a phone without network says so, is seen as away, and comes back by itself", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia", "Caio"], async ([ana, bia, caio], [, biaId]) => {
      await bia.context().setOffline(true);
      await lost(bia).waitFor();
      await away(ana, "Bia").waitFor({ timeout: 15_000 });
      assert.equal(await caio.getByText("sem conexão").count(), 0, "only the host is told");
      await handle(ana, "Caio").press("ArrowUp");
      await seated(caio, ["Ana", "Caio", "Bia"]);
      assert.deepEqual(await names(bia), ["Ana", "Bia", "Caio"]);

      await bia.context().setOffline(false);
      await seated(bia, ["Ana", "Caio", "Bia"]);
      await lost(bia).waitFor({ state: "detached" });
      await away(ana, "Bia").waitFor({ state: "detached" });
      assert.equal(app.streams(biaId).length, 1);
    }));

  test("a connection that dies without saying so is noticed by its silence", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia"], async ([ana, bia], [, biaId]) => {
      await until(() => app.streams(biaId).length === 1, "one connection");
      app.mute(biaId);
      await handle(ana, "Ana").press("ArrowDown");
      await seated(ana, ["Bia", "Ana"]);
      await bia.waitForTimeout(500);
      assert.deepEqual(await names(bia), ["Ana", "Bia"], "nothing reaches it");
      await seated(bia, ["Bia", "Ana"], 20_000); // silent for too long: another connection
      await lost(bia).waitFor({ state: "detached" });
      await until(() => app.streams(biaId).length === 1, "one connection");
    }));

  test("a change whose answer is lost is not repeated, and the order ends up right", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia"], async ([ana, bia], [anaId]) => {
      app.loseAnswer(anaId);
      await handle(ana, "Ana").press("ArrowDown");
      await alert(ana, "Sem conexão com o servidor. Tente de novo.").waitFor();
      await seated(ana, ["Bia", "Ana"]);
      await seated(bia, ["Bia", "Ana"]);
      await ana.waitForTimeout(2000);
      assert.equal(actions(app, anaId).length, 1);
      assert.deepEqual(await names(ana), ["Bia", "Ana"]);
      await handle(ana, "Ana").press("ArrowUp");
      await seated(bia, ["Ana", "Bia"]);
      await alert(ana, "Sem conexão").waitFor({ state: "detached" });
    }));

  test("leaving the page closes its connection, and going back opens one", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia", "Caio"], async ([ana, bia, caio], [anaId]) => {
      // A change of page without loading: Next.js keeps the room, hidden.
      await ana.evaluate(() => (window as unknown as { next: { router: { push: (path: string) => void } } }).next.router.push("/online"));
      await button(ana, "Criar uma sala").waitFor();
      await until(() => app.streams(anaId).length === 0, "no connection of the page left");
      await button(bia, "Sair da sala").click();
      await ana.goBack();
      await seated(ana, ["Ana", "Caio"]);
      await ana.waitForTimeout(500);
      assert.equal(app.streams(anaId).length, 1);

      // Loading another page, and back.
      await ana.goto(`${app.url}estilo`);
      await until(() => app.streams(anaId).length === 0, "no connection of the page left");
      await button(caio, "Sair da sala").click();
      await ana.goBack();
      await seated(ana, ["Ana"]);
      await ana.waitForTimeout(500);
      assert.equal(app.streams(anaId).length, 1);
    }));

  test("a page the browser froze comes back connected", { timeout: 60_000 }, async () => {
    const browser = await launchBrowser({ freezesPages: true });
    try {
      const frozen = { ...app, browser };
      const ana = await (await newOnlinePhone(frozen, "gelo")).newPage();
      await ana.addInitScript(() => {
        window.addEventListener("pageshow", (event) => {
          if (event.persisted) Object.assign(window, { restored: true });
        });
      });
      const code = await createRoom(ana, app.url);
      await ana.goto(`${app.url}estilo`);
      await until(() => app.streams("gelo").length === 0, "no connection of the frozen page");
      await ana.goBack({ waitUntil: "commit" });
      const bia = await (await newOnlinePhone(app, "gelo-bia")).newPage();
      await joinRoom(bia, app.url, code);
      await seated(ana, ["Ana", "Bia"]);
      await handle(ana, "Ana").press("ArrowDown");
      await seated(bia, ["Bia", "Ana"]);
      assert.equal(app.streams("gelo").length, 1);
      assert.equal(await ana.evaluate(() => (window as unknown as { restored?: boolean }).restored), true, "shown again, not loaded");
      await bia.context().close();
    } finally {
      await browser.close();
    }
  });

  test("with the service worker on, events arrive and nothing of /api/ is kept", { timeout: 60_000 }, async () => {
    const context = await newOnlinePhone(app, "dani", { offline: true }); // turns the service worker on
    const friend = await newOnlinePhone(app, "edu");
    try {
      const page = await context.newPage();
      const byWorker: string[] = [];
      context.on("response", (response) => {
        if (response.url().includes("/api/") && response.fromServiceWorker()) byWorker.push(response.url());
      });
      await page.goto(`${app.url}online`);
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
        while (!navigator.serviceWorker.controller) await new Promise((r) => setTimeout(r, 50));
      });
      const code = await createRoom(page, app.url);
      assert.equal(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), true);
      const other = await friend.newPage();
      await joinRoom(other, app.url, code, "Edu");
      await seated(page, ["Ana", "Edu"]);
      await page.reload(); // the page hands the worker what it loaded, requests to /api/ too
      await seated(page, ["Ana", "Edu"]);
      // The same, spelled out; the icon tells when the worker is done with the list.
      await page.evaluate(async (room) => {
        const marker = "/icons/icon-maskable-512.png?kept";
        navigator.serviceWorker.controller!.postMessage({
          type: "cache-urls",
          urls: ["/api/keep-alive", `/api/rooms/${room}/events`, marker].map((path) => new URL(path, location.origin).href),
        });
        while (!(await caches.match(marker))) await new Promise((r) => setTimeout(r, 50));
      }, code);
      await page.waitForTimeout(500);
      const kept = await page.evaluate(async () => {
        const names = await caches.keys();
        const urls = await Promise.all(names.map(async (name) => (await (await caches.open(name)).keys()).map(({ url }) => url)));
        return urls.flat();
      });
      assert.ok(kept.length > 0);
      assert.deepEqual(kept.filter((url) => new URL(url).pathname.startsWith("/api/")), []);
      assert.deepEqual(byWorker, []);
    } finally {
      await context.close();
      await friend.close();
    }
  });
});

/** A player without a screen, to fill the room. */
async function addPlayer(on: OnlineApp, code: string, name: string): Promise<BrowserContext> {
  const context = await newPhone(on);
  await context.request.post(`${on.url}api/key`, { data: {} });
  const answer = await context.request.post(`${on.url}api/rooms/${code}/join`, { data: { playerName: name } });
  assert.ok(answer.ok(), `${name} joined`);
  return context;
}

/** Where to press and where to let go, to drag one player's handle onto another's row. */
async function dragPoints(page: Page, name: string, onto: string) {
  const from = (await handle(page, name).boundingBox())!;
  const to = (await seat(page, onto).boundingBox())!;
  const x = from.x + from.width / 2;
  return { start: { x, y: from.y + from.height / 2 }, end: { x, y: to.y + 4 } };
}

async function mouseDrag(page: Page, name: string, onto: string) {
  const { start, end } = await dragPoints(page, name, onto);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
}

describe("online screens", { concurrency: false }, () => {
  test("the keyboard stays on the button when creating or starting a room fails", { timeout: 60_000 }, () =>
    withPhones(app, ["Ana", "Bia"], async ([ana, bia]) => {
      const onButton = () => ana.evaluate(() => document.activeElement?.textContent);
      await ana.goto(`${app.url}online`);
      await button(ana, "Criar uma sala").click();
      await ana.getByLabel("Nome da sala").fill("Sexta");
      await ana.getByLabel("Seu nome").fill("Ana");
      app.breakPath("/api/rooms");
      await button(ana, "Criar sala").press("Enter");
      await alert(ana, "Sem conexão com o servidor. Tente de novo.").waitFor();
      assert.equal(await onButton(), "Criar sala");

      app.breakPath(null);
      await button(ana, "Criar sala").press("Enter");
      await inRoom(ana);
      const code = await codeShown(ana);
      await joinRoom(bia, app.url, code, "Bia");
      app.breakPath(`/api/rooms/${code}/actions`);
      await button(ana, "Começar com 2 jogadores").press("Enter");
      await alert(ana, "Sem conexão com o servidor. Tente de novo.").waitFor();
      assert.equal(await onButton(), "Começar com 2 jogadores");
      app.breakPath(null);
    }));

  test("from home to a room created and joined, by the code and by the link, and started", { timeout: 60_000 }, () =>
    withPhones(app, ["Ana", "Bia", "Caio"], async ([ana, bia, caio], [anaId]) => {
      await ana.goto(app.url);
      await button(ana, "Jogar online").click();
      await onTitle(ana, "Jogar online");
      await button(ana, "Voltar para o início").click(); // now with a style saved, which hides the page for a moment
      await onTitle(ana, "Perudo");
      await button(ana, "Jogar online").click();
      await onTitle(ana, "Jogar online");
      await button(ana, "Criar uma sala").click();
      assert.equal(await button(ana, "Criar sala").isDisabled(), true);
      await ana.getByLabel("Nome da sala").fill("Sexta");
      await ana.getByLabel("Seu nome").fill("Ana");
      await button(ana, "Criar sala").dblclick(); // one room, however many taps
      await inRoom(ana);
      await onTitle(ana, "Sexta");
      assert.equal(app.requests.filter((made) => made.phone === anaId && made.path === "/api/rooms").length, 1);
      assert.equal(path(ana), "/sala");
      const code = await codeShown(ana);
      assert.equal(await button(ana, "Esperando jogadores…").isDisabled(), true);

      await bia.goto(`${app.url}online`);
      // Pasted with spaces and symbols: cleaned before it is cut to four.
      await bia.getByLabel("Código da sala").fill(` ${code.slice(0, 2).toLowerCase()} - ${code.slice(2).toLowerCase()} `);
      assert.equal(await bia.getByLabel("Código da sala").inputValue(), code);
      await bia.getByLabel("Seu nome").fill("Bia");
      await button(bia, "Entrar na sala").click();
      await inRoom(bia);

      await caio.goto(`${app.url}online?codigo=${code}`);
      assert.equal(await caio.getByLabel("Código da sala").inputValue(), code);
      await caio.getByLabel("Seu nome").fill("Caio");
      await button(caio, "Entrar na sala").click();
      await inRoom(caio);

      for (const page of [ana, bia, caio]) await seated(page, ["Ana", "Bia", "Caio"]);
      await bia.getByText("Esperando Ana começar a partida").waitFor();
      assert.equal(await bia.locator(".seat-handle, .seat-remove").count(), 0, "only the host changes the table");

      // The link of the room this phone is in leads right back to it.
      await caio.goto(`${app.url}online?codigo=${code}`);
      await inRoom(caio);
      assert.equal(path(caio), "/sala");

      await button(ana, "Começar com 3 jogadores").click();
      for (const page of [ana, bia, caio]) await matchStarted(page);

      const late = await (await newOnlinePhone(app, "atrasado")).newPage();
      await late.goto(`${app.url}online?codigo=${code}`);
      await late.getByLabel("Seu nome").fill("Duda");
      await button(late, "Entrar na sala").click();
      await alert(late, "A partida já começou. Espere a próxima.").waitFor();
      await late.context().close();

      await button(bia, "Ver regras").click();
      await hold(bia, /^Sair da sala/);
      await button(bia, "Jogar online").waitFor();
    }));

  test("refusals are explained, and the name is remembered", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana"], async (_pages, _ids, code) => {
      const context = await newOnlinePhone(app, "recusado");
      try {
        const page = await context.newPage();
        await page.goto(`${app.url}online`);
        const enter = async (typed: string, name: string) => {
          await page.getByLabel("Código da sala").fill(typed);
          await page.getByLabel("Seu nome").fill(name);
          await button(page, "Entrar na sala").click();
        };
        await enter("zzzz", "Caio");
        await alert(page, "Nenhuma sala com esse código. Confira com quem criou.").waitFor();
        assert.equal(await page.getByLabel("Código da sala").getAttribute("aria-invalid"), "true");
        await page.getByLabel("Código da sala").fill(code);
        assert.equal(await page.getByRole("alert").filter({ hasText: /./ }).count(), 0, "typing clears it");
        await enter(code, "ana");
        await alert(page, "Já tem alguém com esse nome nesta sala.").waitFor();
        assert.equal(await page.getByLabel("Código da sala").getAttribute("aria-invalid"), null, "the code is right");
        assert.equal(await page.getByLabel("Seu nome").getAttribute("aria-invalid"), "true");
        await enter(code, "Caio");
        await inRoom(page);
        await button(page, "Sair da sala").click();
        await button(page, "Jogar online").click();
        assert.equal(await page.getByLabel("Seu nome").inputValue(), "Caio");
        assert.equal(await page.getByLabel("Código da sala").inputValue(), "");
      } finally {
        await context.close();
      }
    }));

  test("the host orders the table by mouse, finger and keyboard, and all see it", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia", "Caio"], async ([ana, bia], [anaId], code) => {
      await mouseDrag(ana, "Caio", "Ana");
      await seated(ana, ["Caio", "Ana", "Bia"]);
      await seated(bia, ["Caio", "Ana", "Bia"]);
      assert.equal(actions(app, anaId).length, 1, "one request, when let go");

      const { start, end } = await dragPoints(ana, "Bia", "Caio");
      const finger = await ana.context().newCDPSession(ana);
      await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
      for (let i = 1; i <= 8; i += 1) {
        const point = { x: start.x, y: start.y + ((end.y - start.y) * i) / 8 };
        await finger.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
      }
      await seated(ana, ["Bia", "Caio", "Ana"]); // shown while still dragging
      assert.equal(actions(app, anaId).length, 1);
      await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await seated(bia, ["Bia", "Caio", "Ana"]);
      assert.equal(actions(app, anaId).length, 2);

      await handle(ana, "Ana").focus();
      await ana.keyboard.press("ArrowUp");
      await ana.getByText("Ana: posição 2 de 3").waitFor();
      await seated(bia, ["Bia", "Ana", "Caio"]);
      assert.equal(await focused(ana), "Mover Ana na ordem");
      await ana.keyboard.press("ArrowUp");
      await ana.getByText("Ana: posição 1 de 3").waitFor();
      await seated(bia, ["Ana", "Bia", "Caio"]);
      await ana.keyboard.press("ArrowUp"); // already first
      await ana.waitForTimeout(300);
      assert.equal(actions(app, anaId).length, 4, "one request for each key");
      // Moving down takes the row out of the page for a moment; the focus stays on it.
      await ana.keyboard.press("ArrowDown");
      await seated(bia, ["Bia", "Ana", "Caio"]);
      await ana.waitForTimeout(300);
      assert.equal(await focused(ana), "Mover Ana na ordem");

      // A change the server doesn't take goes back to what it has.
      app.breakPath(`/api/rooms/${code}/actions`);
      await mouseDrag(ana, "Caio", "Bia");
      await alert(ana, "Sem conexão com o servidor. Tente de novo.").waitFor();
      await seated(ana, ["Bia", "Ana", "Caio"]);
      app.breakPath(null);
      assert.deepEqual(await names(bia), ["Bia", "Ana", "Caio"]);
    }));

  test("the room may change in the middle of a drag", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia", "Caio", "Duda"], async ([ana, bia, caio], [anaId]) => {
      const { start, end } = await dragPoints(ana, "Duda", "Ana");
      await ana.mouse.move(start.x, start.y);
      await ana.mouse.down();
      await ana.mouse.move(start.x, start.y - 40, { steps: 4 });
      await button(bia, "Sair da sala").click(); // someone else leaves
      await seat(ana, "Bia").waitFor({ state: "detached" });
      await ana.mouse.move(end.x, end.y, { steps: 6 });
      await ana.mouse.up();
      await seated(ana, ["Duda", "Ana", "Caio"]);
      await seated(caio, ["Duda", "Ana", "Caio"]);

      const held = (await handle(ana, "Caio").boundingBox())!;
      await ana.mouse.move(held.x + 24, held.y + 24);
      await ana.mouse.down();
      await ana.mouse.move(held.x + 24, held.y - 30, { steps: 4 });
      await button(caio, "Sair da sala").click(); // the one being dragged leaves
      await seat(ana, "Caio").waitFor({ state: "detached" });
      await ana.mouse.move(held.x + 24, held.y - 90, { steps: 4 });
      await ana.mouse.up();
      await ana.waitForTimeout(500);
      assert.deepEqual(await names(ana), ["Duda", "Ana"]);
      assert.equal(actions(app, anaId).length, 1);
    }));

  test("the match starts with the order on screen, even when it is slow to arrive", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia"], async ([ana, bia], [anaId], code) => {
      const start = button(ana, "Começar com 2 jogadores");
      const waiting = bia.getByText("Esperando Ana começar a partida");
      let refuse = true;
      await ana.route(`**/api/rooms/${code}/actions`, async (route) => {
        if (route.request().postDataJSON().type !== "reorder") return route.continue();
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return refuse ? route.abort() : route.continue();
      });

      // An order that does not arrive: nothing starts, and the host sees the one that counts.
      await handle(ana, "Bia").focus();
      await ana.keyboard.press("ArrowUp");
      await start.click();
      await alert(ana, "Sem conexão com o servidor. Tente de novo.").waitFor();
      await seated(ana, ["Ana", "Bia"]);
      await ana.waitForTimeout(300);
      assert.ok(await waiting.isVisible());
      assert.equal(actions(app, anaId).length, 0);

      refuse = false;
      await handle(ana, "Bia").focus();
      await ana.keyboard.press("ArrowUp");
      await start.click();
      await matchStarted(ana);
      assert.equal((await shown(bia)).at(-1), "Bia,Ana");
      assert.equal(actions(app, anaId).length, 2);
    }, watchOrder));

  test("the match starts with the order on screen, with someone removed on the way", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia", "Caio", "Duda"], async ([ana, bia], _ids, code) => {
      await ana.route(`**/api/rooms/${code}/actions`, async (route) => {
        if (route.request().postDataJSON().type !== "reorder") return route.continue();
        const response = await route.fetch();
        await new Promise((resolve) => setTimeout(resolve, 1000));
        await route.fulfill({ response });
      });
      // The second order leaves after the removal, still with Caio in it.
      await handle(ana, "Duda").focus();
      await ana.keyboard.press("ArrowUp");
      await ana.keyboard.press("ArrowUp");
      await button(ana, "Remover Caio").click();
      await seated(ana, ["Ana", "Duda", "Bia"]);
      await button(ana, "Começar com 3 jogadores").click();
      await matchStarted(bia);
      assert.equal((await shown(bia)).at(-1), "Ana,Duda,Bia");
    }, watchOrder));

  test("a failure is forgotten when the connection comes back", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia"], async ([ana]) => {
      const failure = alert(ana, "Sem conexão com o servidor. Tente de novo.");
      await ana.context().setOffline(true);
      await lost(ana).waitFor();
      await button(ana, "Começar com 2 jogadores").click();
      await failure.waitFor();
      await ana.context().setOffline(false);
      await lost(ana).waitFor({ state: "detached" });
      await failure.waitFor({ state: "detached" });
    }));

  test("the focus is not lost with what had it", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia", "Caio"], async ([ana, bia], _ids, code) => {
      // The room without Bia arrives before the answer.
      await ana.route(`**/api/rooms/${code}/actions`, async (route) => {
        const response = await route.fetch();
        await new Promise((resolve) => setTimeout(resolve, 300));
        await route.fulfill({ response });
      });
      const remove = async () => {
        await button(ana, "Remover Bia").focus();
        await ana.keyboard.press("Enter");
        await seated(ana, ["Ana", "Caio"]);
        await ana.getByText("Bia saiu da sala").waitFor();
        await ana.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Mover Caio na ordem", undefined, { timeout: 5000 });
      };
      await remove();
      await alert(bia, "Você saiu da sala.").waitFor();
      await joinRoom(bia, app.url, code);
      await seated(ana, ["Ana", "Caio", "Bia"]);
      await remove();

      await button(ana, "Trocar estilo").focus();
      await ana.keyboard.press("Enter");
      await ana.getByRole("dialog").waitFor();
      assert.equal(await focused(ana), "Fechar");
      await ana.keyboard.press("Escape");
      await ana.getByRole("dialog").waitFor({ state: "detached" });
      assert.equal(await ana.evaluate(() => document.activeElement?.textContent), "Trocar estilo");
    }));

  test("a long list scrolls, also while dragging to its edge", { timeout: 60_000 }, () =>
    withRoom(
      app,
      ["Ana"],
      async ([ana], _ids, code) => {
        const others = ["Bia", "Caio", "Duda", "Edu", "Fabi", "Gil", "Hugo"];
        const players: BrowserContext[] = [];
        try {
          for (const name of others) players.push(await addPlayer(app, code, name));
          await seated(ana, ["Ana", ...others]);
          const list = ana.locator(".seats");
          const hidden = await list.evaluate((each) => each.scrollHeight - each.clientHeight);
          assert.ok(hidden > 0, "more players than fit");
          const from = (await handle(ana, "Ana").boundingBox())!;
          const box = (await list.boundingBox())!;
          await ana.mouse.move(from.x + 24, from.y + 24);
          await ana.mouse.down();
          await ana.mouse.move(from.x + 24, box.y + box.height - 2, { steps: 8 });
          await ana.waitForFunction(() => {
            const each = document.querySelector(".seats")!;
            return each.scrollTop >= each.scrollHeight - each.clientHeight - 1;
          });
          await ana.mouse.up();
          await seated(ana, [...others, "Ana"]);
          await ana.waitForTimeout(500);
          assert.deepEqual(await names(ana), [...others, "Ana"]);
        } finally {
          await Promise.all(players.map((context) => context.close()));
        }
      },
      undefined,
      { width: 320, height: 568 },
    ));

  test("removing, leaving and entering another room", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia", "Caio"], async ([ana, bia, caio]) => {
      await button(ana, "Remover Bia").click();
      await seated(ana, ["Ana", "Caio"]);
      await alert(bia, "Você saiu da sala.").waitFor();
      await onTitle(bia, "Jogar online");
      assert.equal(path(bia), "/online");
      assert.equal((await savedRoom(bia)).code, null);

      // On the same page, without loading it again: nothing of the first room gets in the way.
      await button(bia, "Criar uma sala").click();
      await bia.getByLabel("Nome da sala").fill("Nova");
      await button(bia, "Criar sala").click();
      await inRoom(bia, "Nova");
      await bia.waitForTimeout(500);
      assert.equal(path(bia), "/sala");
      await seated(bia, ["Bia"]);
      await button(bia, "Sair da sala").click();
      await button(bia, "Jogar online").waitFor();
      await onTitle(bia, "Perudo");
      await bia.goto(app.url);
      await button(bia, "Jogar online").waitFor();
      assert.equal(path(bia), "/");

      // Caio creates a room of their own, and is out of the first one.
      await createRoom(caio, app.url, "Caio", "Outra");
      await seated(ana, ["Ana"]);
    }));

  test("leaving works without network too", { timeout: 60_000 }, () =>
    withRoom(
      app,
      ["Ana"],
      async ([ana]) => {
        await ana.evaluate(async () => {
          await navigator.serviceWorker.ready;
          while (!navigator.serviceWorker.controller || !(await caches.match("/"))) await new Promise((r) => setTimeout(r, 50));
        });
        await ana.context().setOffline(true);
        await lost(ana).waitFor();
        await button(ana, "Sair da sala").click();
        await ana.getByText("Sem internet. O jogo offline funciona normalmente.").waitFor();
        assert.equal(path(ana), "/");
        assert.equal((await savedRoom(ana)).code, null);
        await ana.reload(); // and stays out
        await button(ana, "Jogar online").waitFor();
        assert.equal(path(ana), "/");
      },
      undefined,
      { offline: true },
    ));

  test("opening the app again comes back to the room, ahead of the offline game", { timeout: 60_000 }, () =>
    withPhones(app, ["Ana"], async ([ana], [anaId]) => {
      await play(ana, app);
      await shake(ana);
      await createRoom(ana, app.url);
      await ana.goto(app.url);
      await inRoom(ana);
      assert.equal(path(ana), "/sala");

      // A room that is gone is forgotten, with a word about it.
      await ana.evaluate(() => localStorage.setItem("perudo-online", JSON.stringify({ version: 1, name: "Ana", code: "ZZZZ" })));
      await ana.goto(app.url);
      await alert(ana, "A sala foi encerrada.").waitFor();
      assert.equal(path(ana), "/online");
      assert.equal((await savedRoom(ana)).code, null);
      assert.equal(app.streams(anaId).length, 0, "nothing left trying");
      await ana.goto(app.url);
      await ana.waitForURL("**/jogar"); // the offline game again
      await ana.goto(`${app.url}sala`);
      await button(ana, "Criar uma sala").waitFor();
      assert.equal(path(ana), "/online");
    }));

  test("a room that breaks the app is left behind, and the offline game stays", { timeout: 60_000 }, () =>
    withRoom(app, ["Ana", "Bia"], async ([ana, bia]) => {
      const saved = () => bia.evaluate(() => localStorage.getItem("perudo"));
      await bia.goto(`${app.url}?inicio`);
      await button(bia, "Jogar offline").click();
      await button(bia, /^Jogar com/).click();
      await shake(bia);
      const before = await saved();

      // Only the room uses it, so this breaks the app each time the room opens.
      await bia.addInitScript(() => {
        window.EventSource = class {
          constructor() {
            throw new Error("broken");
          }
        } as unknown as typeof EventSource;
      });
      await bia.goto(`${app.url}sala`);
      assert.equal(await title(bia), "Algo deu errado");
      await hold(bia, /^Voltar ao início/);
      await button(bia, "Jogar offline").click();
      await button(bia, "Ver meus dados").waitFor();
      assert.equal(await saved(), before);
      assert.equal((await savedRoom(bia)).code, null);
      await seated(ana, ["Ana"]); // and the place is given up
    }));

  test("the style changed online is the offline one too, and the offline game stays", { timeout: 60_000 }, () =>
    withPhones(app, ["Ana"], async ([ana]) => {
      await play(ana, app);
      await shake(ana);
      await nextRound(ana, "Tirar um");
      const hand = await dice(ana);
      const saved = () => ana.evaluate(() => JSON.parse(localStorage.getItem("perudo")!));
      const before = await saved();

      await ana.goto(`${app.url}?inicio`);
      await button(ana, "Jogar online").click();
      await button(ana, "Criar uma sala").click();
      await ana.getByLabel("Nome da sala").fill("Sexta");
      await ana.getByLabel("Seu nome").fill("Ana");
      await button(ana, "Criar sala").click();
      await inRoom(ana);
      await button(ana, "Trocar estilo").click();
      await button(ana, "Vidro líquido").click();
      assert.equal(await button(ana, "Vidro líquido").getAttribute("aria-pressed"), "true");
      await button(ana, "Fechar").click();
      assert.deepEqual(await saved(), { ...before, themeId: "glass" });

      await button(ana, "Sair da sala").click();
      await button(ana, "Jogar offline").click();
      await button(ana, "Ver meus dados").click();
      assert.equal(await round(ana), "Rodada 2");
      assert.deepEqual(await dice(ana), hand);
      assert.deepEqual((await saved()).themeId, "glass");
      await button(ana, "Ver regras").click();
      await button(ana, "Trocar estilo").click();
      await button(ana, "Continuar com Vidro líquido").waitFor();
      assert.equal(await title(ana), "Escolha o estilo");
    }));

  test("the link is copied where there is no share menu nor clipboard", { timeout: 60_000 }, () =>
    withRoom(
      app,
      ["Ana"],
      async ([ana], _ids, code) => {
        await button(ana, "Compartilhar").click();
        await button(ana, "Link copiado").waitFor();
        const copied = await ana.evaluate(() => (window as unknown as { copied: string }).copied);
        assert.equal(copied, `${new URL(app.url).origin}/online?codigo=${code}`);
        await button(ana, "Compartilhar").waitFor({ timeout: 4000 });

        // With a share menu, closing it is not an error, and nothing is copied.
        await ana.evaluate(() => {
          Object.defineProperty(navigator, "share", {
            configurable: true,
            value: async (data: ShareData) => {
              Object.assign(window, { sharedUrl: data.url, copied: "" });
              throw new DOMException("closed", "AbortError");
            },
          });
        });
        await button(ana, "Compartilhar").click();
        assert.equal(await ana.evaluate(() => (window as unknown as { sharedUrl: string }).sharedUrl), copied);
        await ana.waitForTimeout(200);
        assert.equal(await button(ana, "Link copiado").count(), 0);
        assert.equal(await ana.evaluate(() => (window as unknown as { copied: string }).copied), "");
      },
      async (context) => {
        await context.addInitScript(() => {
          Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
          Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
          document.addEventListener("copy", () => {
            Object.assign(window, { copied: (document.activeElement as HTMLTextAreaElement).value });
          });
        });
      },
    ));
});
