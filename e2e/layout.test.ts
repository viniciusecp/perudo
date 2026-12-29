// The main online screens on a small phone and on phones lying down: nothing to scroll for the
// button that moves on (or the line that says whom it waits for), nothing sideways (`npm run redis`).

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import {
  button,
  challenge,
  createRoom,
  heading,
  hold,
  joinRoom,
  moveOn,
  newOnlinePhone,
  shake,
  startOnlineApp,
  type OnlineApp,
} from "./helpers.ts";

const SIZES = [
  { width: 320, height: 568 },
  { width: 568, height: 320 }, // the smallest phone, lying down
  { width: 844, height: 390 },
];
/** The longest a player and a room can be called, and as many as fit in one. */
const NAMES = ["Bartholomeus", "Wanderleyson", "Maximiliana", "Washingtonia", "Cleomarcones", "Guilhermina", "Mariowellito", "Valdomiriana"];
const ROOM = "Sexta do Perudo da Firma";
/** Writing a bid down: the two ways on, and the six numbers. */
const BID = ".button, .bid-faces button";

let app: OnlineApp;

before(async () => {
  app = await startOnlineApp({ connectionMs: 60_000, awayMs: 30_000 });
});
after(() => app?.close());

/** The host is gone for good: the next one is told, above the screen they are on. */
async function leave(host: Page, next: Page) {
  await button(host, "Ver regras").click();
  await hold(host, /^Sair da sala/);
  await next.locator(".host-notice").filter({ hasText: "Agora você é o dono da sala" }).waitFor();
}

/** Reveals one by one until the bid turns out too high for whoever made it. */
async function reveal(pages: Page[], watching: Page) {
  const over = watching.getByRole("heading", { level: 1, name: /perde um dado$/ });
  while (!(await over.isVisible())) {
    for (const page of pages) {
      const mine = button(page, "Revelar meus dados");
      if (await mine.isVisible()) await mine.click({ timeout: 1000 }).catch(() => {});
    }
    await watching.waitForTimeout(100);
  }
}

/** The highest bid there is: nobody has that many, and the list to reveal is the longest. */
async function highestBid(host: Page) {
  const more = button(host, "Um dado a mais");
  await more.waitFor();
  while (await more.isEnabled()) await more.click();
  await button(host, "Número 2").click();
}

/** `selector`: what has to be in sight, whole. */
async function fits(page: Page, screen: string, selector = ".button, .home-button") {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    const wrong = await page.evaluate(async ({ width, height, selector }) => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const wrong: string[] = [];
      if (document.documentElement.scrollWidth > width) wrong.push("the page scrolls sideways");
      for (const element of document.querySelectorAll("body *")) {
        const { overflowX } = getComputedStyle(element);
        if (/auto|scroll/.test(overflowX) && element.scrollWidth > element.clientWidth + 1) {
          wrong.push(`.${element.className} scrolls sideways`);
        }
        element.scrollTop = 0;
      }
      const needed = [...document.querySelectorAll(selector)].filter((one) => one.getClientRects().length);
      if (!needed.length) wrong.push(`there is no ${selector}`);
      for (const one of needed) {
        const { left, right, top, bottom } = one.getBoundingClientRect();
        const middle = (left + right) / 2;
        // Seen whole: inside the window, and with nothing over it or cutting it.
        const seen = [top + 2, bottom - 2].every((y) => one.contains(document.elementFromPoint(middle, y)));
        if (!seen || left < 0 || right > width || top < 0 || bottom > height) {
          wrong.push(`"${one.textContent}" is out of sight (${Math.round(top)} to ${Math.round(bottom)})`);
        }
      }
      return wrong;
    }, { ...size, selector });
    assert.deepEqual(wrong, [], `${screen} at ${size.width}x${size.height}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test("the main screens fit a small phone and phones lying down", { timeout: 180_000 }, async () => {
  const contexts = await Promise.all(NAMES.map((name) => newOnlinePhone(app, name)));
  const errors: string[] = [];
  try {
    const pages = await Promise.all(contexts.map((context) => context.newPage()));
    for (const page of pages) page.on("pageerror", (error) => errors.push(error.message));
    const [host, second, third, fourth] = pages;

    await host.goto(app.url);
    await fits(host, "home");
    await second.goto(`${app.url}online?codigo=ZZZZ`);
    await second.getByLabel("Seu nome").fill(NAMES[1]);
    await button(second, "Entrar na sala").click();
    await second.getByRole("alert").filter({ hasText: /./ }).waitFor();
    await fits(second, "wrong code");
    await button(second, "Criar uma sala").click();
    await fits(second, "create");

    const code = await createRoom(host, app.url, NAMES[0], ROOM);
    await fits(host, "host alone in the room");
    for (let i = 1; i < pages.length; i++) await joinRoom(pages[i], app.url, code, NAMES[i]);
    const start = `Começar com ${pages.length} jogadores`;
    await button(host, start).waitFor();
    await fits(host, "full room, host", ".button, .share-button");
    await fits(second, "full room, player", ".room-waiting"); // nothing to press: whom they wait for
    await button(host, start).click();
    for (const page of pages) await heading(page, "Cinco dados");

    await fits(second, "shake");
    await Promise.all(pages.map(shake));
    await host.locator(".lead").filter({ hasText: "Falta chacoalhar" }).waitFor({ state: "detached" });
    await fits(second, "hand");
    await button(second, "Tampar").click();
    await fits(second, "covered");

    await challenge(third);
    await heading(second, /duvidou de/);
    await fits(second, "challenge, player", ".lead"); // the host writes the bid
    await highestBid(host);
    await fits(host, "write the bid", BID);
    await button(host, "Confirmar aposta").click();

    await button(third, "Revelar meus dados").waitFor();
    await fits(third, "reveal, their turn");
    await fits(host, "reveal, host", ".room-waiting"); // another one's turn
    await reveal(pages, host);
    await fits(host, "result, host");
    await fits(second, "result, player");
    await moveOn(host, "Corrigir aposta");
    await heading(host, "Corrigir aposta");
    await fits(host, "correct the bid", BID);

    // The host leaves for good: a line about it takes room from the result.
    await leave(host, second);
    await fits(second, "result, new host");

    // And then from the bid, in the next round.
    const left = pages.slice(1);
    await moveOn(second, /^Chacoalhar/);
    await button(second, "Tampar").waitFor();
    await Promise.all(left.slice(1).map(shake));
    await second.locator(".lead").filter({ hasText: "Falta chacoalhar" }).waitFor({ state: "detached" });
    await challenge(fourth);
    await highestBid(second);
    await leave(second, third);
    await fits(third, "write the bid, new host", BID);
    assert.deepEqual(errors, []);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
