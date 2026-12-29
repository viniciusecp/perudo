// A match of the online game in Chrome, from the code of the room to a new match,
// on two servers over one Redis (`npm run redis`).

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { ROLL_DURATION_MS } from "../lib/three/choreography.ts";
import {
  actionsOf,
  alerts,
  announced,
  announcer,
  assertNoSecrets,
  button,
  challenge,
  challengeButton,
  challengeReady,
  dice,
  heading,
  hold,
  holdAway,
  inRoom,
  line,
  moveOn,
  reveal,
  round,
  settled,
  shake,
  shakeOn,
  startMatch,
  startOnlineApp,
  title,
  until,
  writeBid,
  type Match,
  type OnlineApp,
} from "./helpers.ts";

/** Connections last; a phone that goes is noticed fast. */
let app: OnlineApp;

before(async () => {
  app = await startOnlineApp({ connectionMs: 60_000, awayMs: 3000 });
});
after(() => app?.close());

const NAMES = ["Ana", "Bia", "Caio"];

/** A match just started, with a phone for each of the three. */
const withMatch = (run: (match: Match) => Promise<void>, options?: { animated?: boolean }) =>
  startMatch(app, NAMES, run, options);

/** The line under the title; empty when there is none. */
const lead = async (page: Page) => (await page.locator(".lead").allInnerTexts()).join();
/** Pixels of the table in the red that only the 1 has in the Mono style. */
async function redPixels(page: Page): Promise<number> {
  const picture = (await page.locator(".table-area").screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const ctx = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height }).getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    const { data: rgba } = ctx.getImageData(0, 0, image.width, image.height);
    let count = 0;
    for (let i = 0; i < rgba.length; i += 4) if (rgba[i] > 120 && rgba[i + 1] < 80 && rgba[i + 2] < 90) count += 1;
    return count;
  }, picture);
}
const actions = (phone: string) => actionsOf(app, phone);
/** Two taps of a hurried finger on one spot, the second on whatever is there by then. */
async function tapTwice(page: Page, name: string | RegExp) {
  const box = (await button(page, name).boundingBox())!;
  const spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await page.mouse.click(...spot);
  await page.waitForTimeout(250);
  await page.mouse.click(...spot);
  return spot;
}

const focused = (page: Page) => page.evaluate(() => document.activeElement?.textContent ?? "");

interface Outcome {
  loser: string;
  text: string;
  hands: { name: string; faces: number[] }[];
}

/** The result as one phone shows it, with "Você" put back into its name. */
async function outcome(page: Page, name: string): Promise<Outcome> {
  await heading(page, /perde um dado$/);
  const named = (text: string) => text.replace(/^Você/, name);
  const hands = await page.locator(".reveal-hands li").evaluateAll((all) =>
    all.map((hand) => ({
      name: hand.querySelector(".reveal-name")!.textContent!,
      faces: [...hand.querySelectorAll(".reveal-dice [role=img]")].map((die) =>
        Number(die.getAttribute("aria-label")!.replace("Dado ", "")),
      ),
    })),
  );
  return {
    loser: named(await title(page)).split(" ")[0],
    text: named(await lead(page)),
    hands: hands.map((hand) => ({ ...hand, name: named(hand.name) })),
  };
}

/** All three see the same dice, the same count and the same loser, and the count is right. */
async function sameOutcome(pages: Page[], face: number, palifico: boolean): Promise<Outcome> {
  const seen = await Promise.all(pages.map((page, i) => outcome(page, NAMES[i])));
  for (const other of seen.slice(1)) assert.deepEqual(other, seen[0]);
  const found = seen[0].hands.flatMap((hand) => hand.faces).filter((each) => each === face || (!palifico && each === 1));
  assert.match(seen[0].text, new RegExp(` e havia ${found.length}\\.$`));
  return seen[0];
}

// One at a time: the proxy's counts are what the tests look at.
describe("online match", { concurrency: false }, () => {
  test("from the code of the room to a winner and a new match, with a palifico and a correction", { timeout: 240_000 }, () =>
    withMatch(async ({ pages, ids }) => {
      const [ana, bia, caio] = pages;
      const left = [5, 5, 5];
      await button(ana, "Ver regras").click();
      await button(ana, "Trocar estilo").click();
      await button(ana, "Mono").click();
      await button(ana, "Fechar").click();
      let redSeen = 0;

      /** A round that `loser` loses: the next one challenges, and the bid is too high to be true. */
      async function playRound(loser: number, number: number, palifico: boolean) {
        const playing = [0, 1, 2].filter((i) => left[i] > 0);
        const first = playing[(playing.indexOf(loser) + 1) % playing.length];
        const order = [...playing.slice(playing.indexOf(first)), ...playing.slice(0, playing.indexOf(first))];
        for (const i of playing) assert.equal(await round(pages[i]), `Rodada ${number}`);
        for (const i of playing) assert.equal((await dice(pages[i])).length, left[i]);
        await challengeReady(ana);
        assert.equal(await lead(ana), palifico ? "Palifico: nesta rodada o 1 não é coringa." : "");
        const red = await redPixels(ana);
        if (palifico) assert.equal(red, 0, "a 1 in the color of a wild one");
        redSeen += red;
        await challenge(pages[first]);
        await writeBid(ana, 15, 2);
        for (const i of order) await reveal(pages[i]);
        const result = await sameOutcome(pages, 2, palifico);
        assert.equal(result.loser, NAMES[loser]);
        assert.deepEqual(result.hands.map((hand) => [hand.name, hand.faces.length]), order.map((i) => [NAMES[i], left[i]]));
        return result;
      }

      /** From the result, everyone with dice left shakes, and whoever has none watches. */
      async function goOn() {
        for (const [i, page] of pages.entries()) {
          if (left[i] > 0) await shakeOn(page);
          else if (await button(page, "Continuar assistindo").isVisible()) await moveOn(page, "Continuar assistindo");
        }
      }

      for (const page of pages) await shake(page);
      let number = 1;
      // Caio goes down to the last die, which makes a palifico, and is out.
      for (let lost = 0; lost < 5; lost += 1, number += 1) {
        await playRound(2, number, lost === 4);
        left[2] -= 1;
        await goOn();
      }
      await heading(caio, "Você saiu");
      await button(caio, /^Sair da sala/).waitFor();

      for (let lost = 0; lost < 4; lost += 1, number += 1) {
        await playRound(1, number, false);
        left[1] -= 1;
        await goOn();
      }
      assert.ok(redSeen > 0, "the 1 has its color in the other rounds");
      const last = await playRound(1, number, true);
      // The second tap of a double tap would find "Nova partida" or "Sair da sala" under the finger.
      const taps = ids.map((id) => actions(id).length);
      for (const page of pages) {
        await settled(page, "Ver quem venceu");
        await tapTwice(page, "Ver quem venceu");
      }
      await ana.waitForTimeout(600);
      await heading(ana, "Você venceu");
      for (const page of [bia, caio]) await heading(page, "Ana venceu");
      assert.deepEqual(ids.map((id) => actions(id).length), taps);

      // It was a mistake: the bid was one die of a number that is there, and Ana loses instead.
      const there = last.hands.flatMap((hand) => hand.faces)[0];
      await button(ana, "Corrigir aposta").click();
      await heading(ana, "Corrigir aposta");
      await writeBid(ana, 1, there, "Salvar correção");
      const corrected = await sameOutcome(pages, there, true);
      assert.equal(corrected.loser, "Ana");
      left[0] -= 1;
      await goOn();
      number += 1;

      await playRound(1, number, false);
      left[1] -= 1;
      for (const page of pages) await moveOn(page, "Ver quem venceu");
      await heading(ana, "Você venceu");
      for (const page of [bia, caio]) {
        await heading(page, "Ana venceu");
        assert.equal(await lead(page), `Terminou com 4 dados na rodada ${number}.`);
        assert.equal((await page.getByRole("list", { name: "Dados de Ana" }).getByRole("listitem").all()).length, 4);
        await line(page, "Esperando Ana abrir uma nova partida").waitFor();
      }
      await bia.reload();
      await heading(bia, /perde um dado$/); // the result again: what was left behind is not kept
      await moveOn(bia, "Ver quem venceu");
      await heading(bia, "Ana venceu");

      // The second tap of a double tap would start the match before the host can change the order.
      await settled(ana, "Nova partida");
      await tapTwice(ana, "Nova partida");
      await ana.waitForTimeout(600);
      for (const page of pages) await inRoom(page);
      // The next match opens without a word about how the last one ended.
      await ana.evaluate((selector) => {
        const node = document.querySelector(selector)!;
        const said: string[] = [];
        Object.assign(window, { said });
        new MutationObserver(() => said.push(node.textContent!)).observe(node, { childList: true, characterData: true, subtree: true });
      }, announcer);
      await button(ana, "Começar com 3 jogadores").click();
      for (const page of pages) await heading(page, "Cinco dados");
      // The title took the focus and was read with it: only the rest is announced.
      await announced(ana, "Chacoalhe");
      assert.equal(await ana.evaluate(() => document.activeElement?.textContent), "Cinco dados");
      assert.doesNotMatch(await ana.locator(announcer).first().textContent() ?? "", /Cinco dados/);
      assert.doesNotMatch(await ana.evaluate(() => (window as unknown as { said: string[] }).said.join()), /venceu/);

      assertNoSecrets(app, ids);
    }));

  test("a challenge waits for everyone and a real hold, can be called off, and leaves covered dice covered", { timeout: 90_000 }, () =>
    withMatch(async ({ pages: [ana, bia, caio], ids }) => {
      await shake(ana);
      await shake(bia);
      for (const page of [ana, bia]) assert.equal(await challengeButton(page).isDisabled(), true);
      await line(ana, "Falta chacoalhar: Caio.").waitFor();
      assert.equal(await lead(bia), "Espere todos chacoalharem.");
      await shake(caio);
      await challengeReady(bia);
      await challengeReady(ana);
      assert.equal(await ana.locator(announcer).first().textContent(), "", "the same title is not read again");

      await button(bia, "Tampar").click();
      await heading(bia, "Dados tampados");
      assert.equal((await dice(bia)).length, 0);

      await challengeReady(caio);
      await hold(caio, /^Duvidar/, 500);
      await button(caio, /^Segure para duvidar/).waitFor();
      assert.equal(actions(ids[2]).length, 1); // the shake and nothing else

      await challenge(caio);
      await heading(ana, "Caio duvidou de Bia");
      await heading(bia, "Caio duvidou de você");
      await heading(caio, "Você duvidou de Bia");
      assert.equal(await lead(bia), "Ana está anotando a aposta.");
      assert.equal((await dice(bia)).length, 0);
      assert.equal(await challengeButton(bia).count(), 0);

      await button(ana, "Foi engano, cancelar dúvida").click();
      await button(bia, "Ver dados").waitFor();
      await heading(bia, "Dados tampados");
      assert.equal((await dice(bia)).length, 0);
      await heading(caio, "Sua mão");
      assert.equal((await dice(caio)).length, 5);

      // Sliding off the button keeps the hold, with a finger or a mouse.
      for (const pointer of ["finger", "mouse"] as const) {
        await challengeReady(caio);
        await holdAway(caio, /^Duvidar/, pointer, 1600);
        await heading(ana, "Caio duvidou de Bia");
        await button(ana, "Foi engano, cancelar dúvida").click();
        await heading(caio, "Sua mão");
      }
      assertNoSecrets(app, ids);
    }));

  test("two challenges at once make one", { timeout: 60_000 }, () =>
    withMatch(async ({ pages, ids }) => {
      const [ana, bia, caio] = pages;
      for (const page of pages) await shake(page);
      for (const page of [bia, caio]) await challengeReady(page);
      app.holdTaps(2);
      await Promise.all([challenge(bia), challenge(caio)]);
      await button(ana, "Confirmar aposta").waitFor();
      const made = await title(ana);
      assert.match(made, /^(Bia duvidou de você|Caio duvidou de Bia)$/);
      const byBia = made.startsWith("Bia");
      await heading(bia, byBia ? "Você duvidou de Ana" : "Caio duvidou de você");
      await heading(caio, byBia ? "Bia duvidou de Ana" : "Você duvidou de Bia");
      for (const page of pages) assert.equal(await alerts(page), 0);
      for (const id of [ids[1], ids[2]]) assert.equal(actions(id).length, 2);
    }));

  test("opening the app again, in any phase, comes back to it with the dice still and covered", { timeout: 90_000 }, () =>
    withMatch(async ({ pages, ids }) => {
      const [ana, bia, caio] = pages;
      await bia.reload();
      await heading(bia, "Cinco dados");
      for (const page of pages) await shake(page);
      const rolled = await dice(bia);

      await bia.reload();
      await heading(bia, "Dados tampados");
      assert.equal((await dice(bia)).length, 0);
      assert.equal(await button(bia, /^Chacoalha/).count(), 0);
      await button(bia, "Ver dados").click();
      assert.deepEqual(await dice(bia), rolled);

      await challenge(bia);
      await button(ana, "Confirmar aposta").waitFor();
      await ana.reload();
      await button(ana, "Confirmar aposta").waitFor();
      await caio.reload();
      await heading(caio, "Bia duvidou de Ana");
      await writeBid(ana, 15, 3);

      await button(bia, "Revelar meus dados").waitFor();
      await bia.reload();
      await reveal(bia);
      await caio.reload();
      await reveal(caio);
      await reveal(ana);
      for (const page of pages) await heading(page, /perde um dado$/);
      await bia.reload();
      await heading(bia, /perde um dado$/);

      // Someone shaking for the next round does not take the result away from the others.
      await moveOn(ana, "Chacoalhar 4 dados");
      await button(ana, "Tampar").waitFor();
      await bia.reload();
      await heading(bia, /perde um dado$/);
      await shakeOn(bia);
      await shakeOn(caio);
      for (const page of pages) await challengeReady(page);
      assertNoSecrets(app, ids);
    }));

  test("the host shows the dice of whoever lost the connection in their turn", { timeout: 60_000 }, () =>
    withMatch(async ({ pages, ids }) => {
      const [ana, bia, caio] = pages;
      for (const page of pages) await shake(page);
      await challenge(bia); // Bia, Caio, Ana
      await writeBid(ana, 15, 4);
      await reveal(bia);
      for (const page of [ana, bia]) await line(page, "Vez de Caio revelar").waitFor();
      for (const page of [ana, bia]) await announced(page, "Vez de Caio revelar");
      await announced(caio, "Sua vez de revelar");
      assert.equal(await button(ana, /^Revelar os dados/).count(), 0);

      await caio.close();
      await line(ana, "Caio está sem conexão.").waitFor();
      assert.equal(await button(bia, /^Revelar os dados/).count(), 0);
      assert.equal(await bia.getByText("sem conexão").count(), 0);
      await button(ana, "Revelar os dados de Caio").click();
      await reveal(ana);
      for (const page of [ana, bia]) await heading(page, /perde um dado$/);
      assertNoSecrets(app, ids);
    }));

  test("a shake that fails or loses its answer is neither lost nor made twice", { timeout: 60_000 }, () =>
    withMatch(async ({ pages: [ana, bia, caio], ids, code }) => {
      app.breakPath(`/api/rooms/${code}/actions`);
      await button(ana, "Chacoalhar").press("Enter");
      await ana.getByRole("alert").filter({ hasText: /./ }).waitFor();
      await heading(ana, "Cinco dados");
      assert.equal(await focused(ana), "Chacoalhar", "the keyboard stays on the button");
      app.breakPath(null);
      await shake(ana);
      assert.equal(await alerts(ana), 0);
      assert.equal((await dice(ana)).length, 5);
      assert.equal(actions(ids[0]).length, 2); // the start and one shake: the broken one reached no server

      app.loseAnswer(ids[1]);
      await shake(bia); // the server did it, and the dice come over the connection
      await heading(bia, "Sua mão");
      assert.equal((await dice(bia)).length, 5);
      assert.equal(actions(ids[1]).length, 1);

      // Tapped twice while the answer is slow: one shake, and nothing moves before it.
      let asked = 0;
      caio.on("request", (request) => {
        if (request.url().endsWith("/actions")) asked += 1;
      });
      await caio.route("**/actions", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 800));
        await route.continue();
      });
      await button(caio, "Chacoalhar").dblclick();
      assert.equal(await button(caio, "Chacoalhar").isDisabled(), true);
      assert.equal((await dice(caio)).length, 0);
      await button(caio, "Tampar").waitFor();
      await caio.waitForTimeout(1500); // a second request, held back until the first was answered, would be out
      assert.equal(asked, 1, "one shake");
      assert.equal(actions(ids[2]).length, 1);

      // The hold button too, when the challenge fails.
      app.breakPath(`/api/rooms/${code}/actions`);
      await challengeReady(bia);
      await challengeButton(bia).focus();
      await bia.keyboard.down("Enter");
      await bia.waitForTimeout(1600);
      await bia.keyboard.up("Enter");
      await bia.getByRole("alert").filter({ hasText: /./ }).waitFor();
      assert.match(await focused(bia), /^Duvidar/);
      app.breakPath(null);
      assertNoSecrets(app, ids);
    }));

  test("dice that arrive long after the tap to shake arrive covered", { timeout: 60_000 }, () =>
    withMatch(async ({ pages: [, bia], ids, code }) => {
      // The server gets the shake; the answer is lost and nothing else reaches the phone for a while.
      app.breakPath(`/api/rooms/${code}/events`);
      app.mute(ids[1]);
      app.loseAnswer(ids[1]);
      await button(bia, "Chacoalhar").click();
      await bia.getByRole("alert").filter({ hasText: /./ }).waitFor();
      // As after a minute with the phone locked: the wall clock went on.
      await bia.evaluate(() => {
        const clock = Date.now;
        Date.now = () => clock() + 60_000;
      });
      app.breakPath(null);
      await heading(bia, "Dados tampados");
      assert.equal((await dice(bia)).length, 0);
      assert.equal(actions(ids[1]).length, 1);
    }));

  test("the title has the focus when the match takes the lobby's place, and not when opened in it", { timeout: 60_000 }, () =>
    withMatch(async ({ pages }) => {
      const focusedTag = (page: Page) => page.evaluate(() => document.activeElement?.tagName);
      for (const page of pages) {
        await page.waitForFunction(() => document.activeElement?.tagName === "H1", undefined, { timeout: 5000 });
      }
      await pages[1].reload();
      await heading(pages[1], "Cinco dados");
      await pages[1].waitForTimeout(500);
      assert.equal(await focusedTag(pages[1]), "BODY");
    }));

  test("a button that has just appeared takes no tap, whoever made it appear", { timeout: 90_000 }, () =>
    withMatch(async ({ pages, ids }) => {
      const [ana, bia, caio] = pages;
      for (const page of pages) await shake(page);
      await challenge(bia); // Bia, Caio, Ana
      await writeBid(ana, 15, 4);
      await reveal(bia);
      await reveal(caio);
      await button(ana, "Revelar meus dados").waitFor();
      // Caio taps the very instant Ana's reveal brings the button, and his busy phone only gets to the tap later.
      await caio.evaluate(() => {
        new MutationObserver((_, observer) => {
          const next = [...document.querySelectorAll("button")].find((each) => each.textContent!.startsWith("Chacoalhar"));
          if (!next) return;
          observer.disconnect();
          const tap = new MouseEvent("click", { bubbles: true, cancelable: true });
          while (performance.now() - tap.timeStamp < 650);
          next.dispatchEvent(tap);
          Object.assign(window, { tapped: true });
        }).observe(document.body, { childList: true, subtree: true });
      });
      const taps = ids.map((id) => actions(id).length);
      const spot = await tapTwice(ana, "Revelar meus dados");
      await caio.waitForFunction(() => "tapped" in window);
      await ana.waitForTimeout(600);
      assert.deepEqual(ids.map((id) => actions(id).length), [taps[0] + 1, taps[1], taps[2]], "the reveal and no shake");
      for (const page of pages) await heading(page, /perde um dado$/);
      // The same spot does shake once the screen has settled.
      await ana.mouse.click(...spot);
      await button(ana, "Tampar").waitFor();
    }));

  test("a host who is out still corrects the last result", { timeout: 180_000 }, () =>
    withMatch(async ({ pages, ids }) => {
      const [ana, bia, caio] = pages;
      for (const page of pages) await shake(page);
      // Bia challenges, so Ana is the one who bid, and always more dice than there are of a number.
      for (let left = 5; left > 0; left -= 1) {
        await challenge(bia);
        await writeBid(ana, 10 + left, 2);
        for (const page of [bia, caio, ana]) await reveal(page);
        await heading(ana, "Você perde um dado");
        if (left > 1) for (const page of pages) await shakeOn(page);
      }
      await moveOn(ana, "Continuar assistindo");
      await heading(ana, "Você saiu");
      await button(ana, "Corrigir aposta").click();
      await heading(ana, "Corrigir aposta");

      // The same bid, saved with no answer: nothing changes, so the phone has to say so, also once back in touch.
      app.loseAnswer(ids[0]);
      await writeBid(ana, 11, 2, "Salvar correção");
      await ana.getByRole("alert").filter({ hasText: /./ }).waitFor();
      const lost = ana.locator('[role="status"] .room-lost');
      await ana.context().setOffline(true);
      await lost.waitFor();
      await ana.context().setOffline(false);
      await lost.waitFor({ state: "detached" });
      assert.equal(await alerts(ana), 1);
      await heading(ana, "Corrigir aposta");

      // Another bid, saved with no answer: the server has it, and the screen is done.
      app.loseAnswer(ids[0]);
      await writeBid(ana, 10, 3, "Salvar correção");
      await heading(ana, /^(Você perde um dado|Você saiu)$/);

      // Corrected again before the last answer comes: that answer does not close this one.
      let answered = false;
      await ana.route("**/actions", async (route) => {
        const response = await route.fetch();
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.fulfill({ response });
        answered = true;
      });
      await button(ana, "Corrigir aposta").click();
      await writeBid(ana, 9, 3, "Salvar correção");
      await button(ana, "Corrigir aposta").click();
      assert.equal(answered, false);
      await until(() => answered, "the late answer");
      await ana.waitForTimeout(300);
      await heading(ana, "Corrigir aposta");
      await writeBid(ana, 11, 2, "Salvar correção");
      await moveOn(ana, "Continuar assistindo");
      await heading(ana, "Você saiu");

      // The round goes on without her, and she still knows who it waits for.
      await shakeOn(bia);
      await line(ana, "Falta chacoalhar: Caio.").waitFor();
      await shakeOn(caio);
      await line(ana, "Seus dados acabaram. Agora é torcer: as revelações aparecem aqui.").waitFor();
      assertNoSecrets(app, ids);
    }));

  test("a challenge in the middle of the shake, called off, shows no dice early and sticks nowhere", { timeout: 90_000 }, () =>
    withMatch(
      async ({ pages: [ana, bia, caio] }) => {
        await shake(ana);
        await shake(bia);
        const started = Date.now();
        await button(caio, "Chacoalhar").click();
        await heading(caio, "Chacoalhando");
        assert.equal((await dice(caio)).length, 0);
        await challengeReady(bia);
        await hold(bia, /^Duvidar/, 1300);
        // The challenge cuts the roll short: Caio's own dice are on the table at once.
        await heading(caio, "Bia duvidou de Ana");
        assert.ok(Date.now() - started < ROLL_DURATION_MS, "in the middle of the shake");
        const rolled = await dice(caio);
        assert.equal(rolled.length, 5);
        await button(ana, "Foi engano, cancelar dúvida").click();
        await heading(caio, "Sua mão");
        assert.deepEqual(await dice(caio), rolled);
        assert.equal(await button(caio, /^Chacoalha/).count(), 0);
        await challengeReady(caio);
      },
      { animated: true },
    ));

  test("a challenge that arrives with the rules open waits under them", { timeout: 60_000 }, () =>
    withMatch(async ({ pages }) => {
      const [ana, bia, caio] = pages;
      for (const page of pages) await shake(page);
      await button(bia, "Ver regras").click();
      await bia.getByRole("dialog", { name: "Como se joga" }).waitFor();
      await challenge(caio);
      await button(ana, "Confirmar aposta").waitFor();
      await bia.getByRole("heading", { level: 1, name: "Caio duvidou de você", includeHidden: true }).waitFor();
      assert.equal(await bia.getByRole("dialog", { name: "Como se joga" }).isVisible(), true);
      await button(bia, "Fechar").click();
      await heading(bia, "Caio duvidou de você");
      assert.equal(await bia.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Ver regras");
    }));
});
