// What may go wrong in an online match, in Chrome: dropped connections, a new host,
// removals, leaving, watching with no dice and a room that ends (`npm run redis`).

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { BrowserContext, Page } from "playwright-core";
import type { PlayerAction, RoomView } from "../lib/online/protocol.ts";
import { removalFailedText, ROOM_ERRORS } from "../lib/online/roomText.ts";
import {
  actionsOf,
  alerts,
  announced,
  assertNoSecrets,
  button,
  challenge,
  challengeButton,
  challengeReady,
  dice,
  heading,
  hold,
  inRoom,
  line,
  moveOn,
  play,
  received,
  shake,
  shakeOn,
  startMatch,
  startOnlineApp,
  type Match,
  type OnlineApp,
} from "./helpers.ts";

const AWAY_MS = 2000;

/** Connections last; a phone that goes is noticed fast. */
let app: OnlineApp;

before(async () => {
  app = await startOnlineApp({ connectionMs: 60_000, awayMs: AWAY_MS });
});
after(() => app?.close());

/** Closes the app on a phone, as whoever loses the connection. */
const drop = (match: Match, ...who: number[]) => Promise.all(who.map((i) => match.pages[i].close()));

/** Opens the app again on those phones. */
async function comeBack(match: Match, ...who: number[]) {
  await Promise.all(
    who.map(async (i) => {
      const page = await match.contexts[i].newPage();
      match.watch(page);
      match.pages[i] = page;
      await page.goto(`${app.url}sala`);
      await page.getByRole("heading", { level: 1 }).waitFor();
    }),
  );
}

/** What the host is told on becoming one. */
const noticed = (page: Page, gone: string) =>
  page.locator(".host-notice").filter({ hasText: `${gone}. Agora você é o dono da sala.` }).waitFor();
const notices = (page: Page) => page.locator(".host-notice").count();
const playersButtons = (page: Page) => button(page, "Ver jogadores").count();
const playersSheet = (page: Page) => page.getByRole("dialog", { name: "Jogadores" });

async function openPlayers(page: Page) {
  await button(page, "Ver jogadores").click();
  await playersSheet(page).waitFor();
}

const closeSheet = (page: Page) => button(page, "Fechar").click();

/** Waits for the sheet to say this about someone. */
const presence = (page: Page, name: string, state: string) =>
  page.locator(".presence li").filter({ hasText: name }).getByText(state, { exact: true }).waitFor();

/** The sheet's rows as read, with "!" on the ones in the color of a warning. */
const rows = (page: Page) =>
  page.locator(".presence li").evaluateAll((all) =>
    all.map((row) => {
      const state = row.querySelector(".presence-state")!;
      const alert = state.hasAttribute("data-alert") ? "!" : "";
      return `${row.querySelector(".presence-name")!.textContent}: ${state.textContent}${alert}`;
    }),
  );

const remove = (page: Page, name: string) => hold(page, `Remover ${name} da partida`);

const focusedLabel = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("aria-label"));

/** Through the rules, which every screen of a match has. */
async function leave(page: Page) {
  await button(page, "Ver regras").click();
  await hold(page, /^Sair da sala/);
  await button(page, "Jogar offline").waitFor();
}

/** The host writes down more dice than there can be of a number, so that whoever made the bid loses. */
async function bidTooHigh(host: Page) {
  const more = button(host, "Um dado a mais");
  for (let count = 1; count < 15 && (await more.isEnabled()); count++) await more.click();
  await button(host, "Número 2").click();
  await button(host, "Confirmar aposta").click();
}

/**
 * From the bid written down to the result: those `here` show their own dice, and
 * the host shows the dice of whoever is not.
 */
async function revealRest(match: Match, here: number[], host: number) {
  const { pages } = match;
  const result = pages[host].getByRole("heading", { level: 1, name: /perde um dado$/ });
  const forOther = button(pages[host], /^Revelar os dados de /);
  const limit = Date.now() + 20_000;
  // A button may be gone by the time of the tap: the next turn of the loop sees what there is.
  const tap = (name: ReturnType<typeof button>) => name.click({ timeout: 1000 }).catch(() => {});
  while (!(await result.isVisible())) {
    assert.ok(Date.now() < limit, "still not: the result");
    for (const i of here) {
      const mine = button(pages[i], "Revelar meus dados");
      if (await mine.isVisible()) await tap(mine);
    }
    if (await forOther.isVisible()) await tap(forOther);
    await pages[host].waitForTimeout(100);
  }
  for (const i of here) await heading(pages[i], /perde um dado$/);
}

/** The newest view a phone was sent. */
const latest = (match: Match, i: number): RoomView =>
  received(app, match.ids[i]).views.sort((a, b) => a.version - b.version).at(-1)!;

/** Whole rounds played by requests alone, one for each of `losers`, to get far into a match fast. */
async function fastForward(match: Match, losers: number[], host: number) {
  const { pages, code } = match;
  const views = pages.map((_, i) => latest(match, i));
  const left = views.map((view) => view.diceCount - (view.challenge?.loser === view.you ? 1 : 0));
  let round = views[host].phase === "result" ? views[host].round + 1 : views[host].round;
  const act = async (i: number, action: PlayerAction): Promise<RoomView> => {
    const answer = await pages[i].evaluate(
      async ([url, body]) => {
        const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body });
        return response.json();
      },
      [`/api/rooms/${code}/actions`, JSON.stringify(action)] as const,
    );
    assert.ok(answer.view, `${action.type} by ${i}: ${answer.error}`);
    return answer.view;
  };
  for (const loser of losers) {
    const playing = pages.map((_, i) => i).filter((i) => left[i] > 0);
    // The one before whoever challenges made the bid, and it is for as many dice as the server takes.
    const at = (playing.indexOf(loser) + 1) % playing.length;
    for (const i of playing) await act(i, { type: "shake", round });
    const { challenge } = await act(playing[at], { type: "challenge", round });
    await act(host, { type: "setBid", round, bid: { count: challenge!.largestBid, face: 2 } });
    for (const i of [...playing.slice(at), ...playing.slice(0, at)]) {
      await act(i, { type: "reveal", round, playerId: views[i].you });
    }
    left[loser] -= 1;
    round += 1;
  }
}

/** A game in progress on this phone, offline, before it goes online; see `savedGame`. */
async function saveOfflineGame(context: BrowserContext, on: OnlineApp = app) {
  const page = await context.newPage();
  await play(page, on);
  await shake(page);
  await page.close();
}

const savedGame = (page: Page) =>
  page.evaluate(() => JSON.stringify((JSON.parse(localStorage.getItem("perudo") ?? "{}") as { game?: unknown }).game));

// Each test has its own room and phones.
describe("online match, special cases", { concurrency: 3 }, () => {
  test("whoever drops, in any phase, does not stop the match", { timeout: 300_000 }, () => {
    const NAMES = ["Ana", "Bia", "Caio", "Duda", "Edu"];
    const all = [0, 1, 2, 3, 4];
    return startMatch(app, NAMES, async (match) => {
      const { pages, ids } = match;
      let host = 0;
      const hosts = [ids[0]];
      /** The host drops and the next in the seating order takes over. */
      async function dropHost() {
        const old = host;
        await drop(match, old);
        host = (old + 1) % 5;
        hosts.push(ids[host]);
        await noticed(pages[host], `${NAMES[old]} ficou sem conexão`);
        assert.equal(await playersButtons(pages[host]), 1);
      }
      /** Whoever was host comes back with none of it. */
      async function returned(who: number[]) {
        await comeBack(match, ...who);
        for (const i of who) {
          assert.equal(await playersButtons(pages[i]), 0);
          assert.equal(await notices(pages[i]), 0);
          assert.equal(await button(pages[i], /^(Confirmar aposta|Nova partida|Corrigir aposta|Revelar os dados)/).count(), 0);
        }
      }
      /** Everyone, also those who were gone, plays the next round. */
      async function nextRound() {
        for (const i of all) {
          await shakeOn(pages[i]);
          assert.equal((await dice(pages[i])).length, latest(match, i).diceCount);
        }
        assert.equal(await notices(pages[host]), 0, "the notice goes with the round");
      }

      // Before anyone shakes.
      await dropHost(); // Ana
      await shake(pages[1]);
      await pages[1].locator(".lead").filter({ hasText: /^Falta chacoalhar: / }).waitFor();
      assert.equal(await notices(pages[1]), 1);
      await drop(match, 2, 3);
      await shake(pages[4]);
      await challenge(pages[4]);
      await bidTooHigh(pages[host]);
      await revealRest(match, [1, 4], host);
      assert.equal(await pages[4].getByText(/sem conexão/i).count(), 0);
      await returned([0, 2, 3]);

      // After everyone shook.
      await nextRound();
      await dropHost(); // Bia
      await drop(match, 3, 4);
      await openPlayers(pages[host]);
      for (const name of ["Bia", "Duda", "Edu"]) await presence(pages[host], name, "Sem conexão, fora da rodada");
      await closeSheet(pages[host]);
      await challenge(pages[0]);
      await bidTooHigh(pages[host]);
      await revealRest(match, [2, 0], host);
      await returned([1, 3, 4]);

      // While the bid is being written, with one already under the host's finger.
      await nextRound();
      await challenge(pages[4]);
      await button(pages[host], "Um dado a mais").click();
      await dropHost(); // Caio
      await button(pages[host], "Confirmar aposta").waitFor();
      await drop(match, 4, 0);
      await bidTooHigh(pages[host]);
      await revealRest(match, [3, 1], host);
      await returned([2, 4, 0]);

      // While the dice are shown, starting with the one whose turn it is.
      await nextRound();
      await challenge(pages[0]);
      await bidTooHigh(pages[host]);
      await button(pages[0], "Revelar meus dados").waitFor();
      await dropHost(); // Duda
      await drop(match, 0, 1);
      await button(pages[host], "Revelar os dados de Ana").waitFor();
      await revealRest(match, [4, 2], host);
      await returned([3, 0, 1]);

      // At the result.
      await nextRound();
      await challenge(pages[1]);
      await bidTooHigh(pages[host]);
      await pages[host].locator(".reveal-bid").waitFor();
      await button(pages[1], "Revelar meus dados").waitFor();
      assert.equal(await button(pages[host], /^Revelar os dados/).count(), 0, "with everyone there, each shows their own");
      await revealRest(match, all, host);
      for (const i of all) await heading(pages[i], /perde um dado$/);
      await dropHost(); // Edu
      await button(pages[host], "Corrigir aposta").click();
      await heading(pages[host], "Corrigir aposta");
      await button(pages[host], "Voltar").click();
      await drop(match, 1, 2);
      for (const i of [0, 3]) await shakeOn(pages[i]);
      await challenge(pages[3]);
      await bidTooHigh(pages[host]);
      await revealRest(match, [3, 0], host);
      await returned([4, 1, 2]);

      // With a winner, who is Caio: the others run out of dice.
      for (const i of all) await heading(pages[i], /perde um dado$/);
      const losers = [0, 1, 3, 4].flatMap((i) => {
        const view = latest(match, i);
        return Array<number>(view.diceCount - (view.challenge?.loser === view.you ? 1 : 0)).fill(i);
      });
      await fastForward(match, losers, host);
      for (const i of all) await moveOn(pages[i], "Ver quem venceu");
      for (const i of all) await heading(pages[i], i === 2 ? "Você venceu" : "Caio venceu");
      await dropHost(); // Ana
      await drop(match, 2, 3);
      await moveOn(pages[host], "Nova partida");
      await inRoom(pages[host]);
      assert.equal(await notices(pages[host]), 0);

      // And back in the lobby.
      await pages[1].locator(".seat-away").nth(2).waitFor();
      await drop(match, 1);
      host = 4;
      hosts.push(ids[host]);
      await noticed(pages[host], "Bia ficou sem conexão");
      await button(pages[host], "Mover Ana na ordem").waitFor();
      await returned([0, 1, 2, 3]);
      for (const i of [0, 1, 2, 3]) await inRoom(pages[i]);
      await pages[host].locator(".seat-away").first().waitFor({ state: "detached" });
      await button(pages[host], "Começar com 5 jogadores").click();
      for (const i of all) await heading(pages[i], "Cinco dados");
      assert.equal(await notices(pages[host]), 0);
      for (const i of all) await shake(pages[i]);
      await challenge(pages[0]);
      await bidTooHigh(pages[host]);
      await revealRest(match, all, host);

      assertNoSecrets(app, ids, hosts);
    });
  });

  test("sitting out until the next round, a round with too few, and everyone dropping at once", { timeout: 120_000 }, () =>
    startMatch(app, ["Ana", "Bia", "Caio"], async (match) => {
      const { pages, ids } = match;
      await drop(match, 2);
      await shake(pages[0]);
      await shake(pages[1]);
      await challengeReady(pages[0]); // the round no longer waits for Caio
      await comeBack(match, 2);
      await heading(pages[2], "Você ficou fora");
      assert.equal(await button(pages[2], /^Chacoalhar/).count(), 0);
      await challenge(pages[1]);
      await heading(pages[2], "Bia duvidou de Ana");
      await bidTooHigh(pages[0]);
      await revealRest(match, [1, 0], 0);
      await heading(pages[2], "Ana perde um dado");
      await button(pages[2], "Chacoalhar 5 dados").waitFor();
      await button(pages[0], "Chacoalhar 4 dados").waitFor();
      await shakeOn(pages[2]);

      // Caio has shaken and Bia has not when they go: Ana is alone.
      await drop(match, 1, 2);
      await shakeOn(pages[0]);
      await line(pages[0], "Esperando os outros voltarem.").waitFor();
      assert.equal(await challengeButton(pages[0]).isDisabled(), true);
      // Whoever comes back to a round that waits joins it at once, with the dice they had.
      await comeBack(match, 1);
      await shakeOn(pages[1]);
      assert.equal((await dice(pages[1])).length, 5);
      await challenge(pages[1]);
      await bidTooHigh(pages[0]);
      await revealRest(match, [1, 0], 0);
      await comeBack(match, 2);

      for (const page of pages) await shakeOn(page);
      await drop(match, 0, 1, 2);
      // With no one there, only time passes: long enough for all to be taken as gone, were anyone asking.
      await new Promise((resolve) => setTimeout(resolve, AWAY_MS + 500));
      await comeBack(match, 0, 1, 2);
      for (const page of pages) await heading(page, "Dados tampados");
      await openPlayers(pages[0]);
      for (const name of ["Ana", "Bia", "Caio"]) await presence(pages[0], name, "Já chacoalhou");
      await closeSheet(pages[0]);
      await challenge(pages[1]);
      await bidTooHigh(pages[0]);
      await revealRest(match, [0, 1, 2], 0);
      for (const page of pages) await heading(page, /perde um dado$/);
      assertNoSecrets(app, ids);
    }));

  test("the host's sheet of players: how each one is, removing with a hold, and closing on losing the role", { timeout: 120_000 }, () => {
    const saved: string[] = [];
    return startMatch(
      app,
      ["Ana", "Bia", "Caio", "Duda"],
      async (match) => {
        const { pages, ids, code } = match;
        const [ana, bia, caio] = pages;
        const offline = await savedGame(caio);
        saved.push(offline);
        await shake(ana);
        await shake(bia);
        assert.equal(await playersButtons(bia), 0);
        await openPlayers(ana);
        assert.deepEqual(await rows(ana), [
          "Ana (você): Já chacoalhou",
          "Bia: Já chacoalhou",
          "Caio: Falta chacoalhar!",
          "Duda: Falta chacoalhar!",
        ]);
        assert.equal(await playersSheet(ana).getByRole("button", { name: /^Remover / }).count(), 3);
        await shake(caio);
        await presence(ana, "Caio", "Já chacoalhou");
        await drop(match, 3);
        await presence(ana, "Duda", "Sem conexão, fora da rodada");
        await comeBack(match, 3);
        await presence(ana, "Duda", "Fora da rodada, volta na próxima");
        assert.deepEqual((await rows(ana)).at(-1), "Duda: Fora da rodada, volta na próxima");

        // A challenge arrives under the sheet.
        await challenge(bia);
        await ana.getByRole("heading", { level: 1, name: "Bia duvidou de você", includeHidden: true }).waitFor({ state: "attached" });
        assert.equal(await playersSheet(ana).isVisible(), true);

        // A removal that fails says so in the sheet, and a tap removes no one.
        app.breakPath(`/api/rooms/${code}/actions`);
        await remove(ana, "Caio");
        await playersSheet(ana).getByRole("alert").filter({ hasText: removalFailedText("Caio") }).waitFor();
        assert.equal(await alerts(ana), 1);
        app.breakPath(null);
        const taps = actionsOf(app, ids[0]).length;
        await button(ana, "Remover Caio da partida").click();
        await ana.waitForTimeout(500);
        assert.equal(actionsOf(app, ids[0]).length, taps);

        await remove(ana, "Caio");
        await announced(ana, "Caio saiu da sala");
        assert.equal(await ana.locator(".presence li").count(), 3);
        assert.equal(await focusedLabel(ana), "Remover Duda da partida, segure para confirmar");
        await caio.getByText("Você saiu da sala.").waitFor();
        assert.equal(await savedGame(caio), offline);
        // Removed during the match, there is no way back.
        await caio.goto(`${app.url}online?codigo=${code}`);
        await caio.getByLabel("Seu nome").fill("Caio");
        await button(caio, "Entrar na sala").click();
        await line(caio, ROOM_ERRORS["match-started"]).waitFor();

        await closeSheet(ana);
        assert.equal(await focusedLabel(ana), "Ver jogadores");
        await bidTooHigh(ana);
        await revealRest(match, [1, 0], 0);
        await line(bia, "Saiu da sala").waitFor();

        // Losing the connection with a correction and the sheet open: both are gone on return.
        await button(ana, "Corrigir aposta").click();
        await openPlayers(ana);
        await ana.context().setOffline(true);
        await noticed(bia, "Ana ficou sem conexão");
        await ana.context().setOffline(false);
        await playersSheet(ana).waitFor({ state: "detached" });
        assert.equal(await playersButtons(ana), 0);
        assert.equal(await notices(ana), 0);
        assert.equal(await ana.getByRole("heading", { level: 1, name: "Corrigir aposta" }).count(), 0);

        // The host removes whoever is absent until one is left, and sees who won.
        await drop(match, 0, 3);
        await openPlayers(bia);
        await presence(bia, "Ana", "Sem conexão");
        // Duda sat this round out, and its result is still the one on the screen.
        await presence(bia, "Duda", "Sem conexão, fora da rodada");
        await remove(bia, "Ana");
        await announced(bia, "Ana saiu da sala");
        await remove(bia, "Duda");
        await announced(bia, "Duda saiu da sala");
        assert.deepEqual(await rows(bia), ["Bia (você): Venceu"]);
        assert.equal(await focusedLabel(bia), "Jogadores na partida");
        await closeSheet(bia);
        await button(bia, "Ver quem venceu").click();
        await heading(bia, "Você venceu");
        await button(bia, "Nova partida").waitFor();
        await comeBack(match, 1);
        assertNoSecrets(app, ids, [ids[0], ids[1]]);
      },
      { prepare: async (context, i) => (i === 2 ? saveOfflineGame(context) : undefined) },
    );
  });

  test("a removal without an answer, answered after the sheet is closed, or with Enter still held", { timeout: 90_000 }, () =>
    startMatch(app, ["Ana", "Bia", "Caio", "Duda"], async ({ pages: [ana, , caio], ids }) => {
      // Done, and the answer lost: the list says so, and nothing says it failed.
      await openPlayers(ana);
      app.loseAnswer(ids[0]);
      await remove(ana, "Caio");
      await announced(ana, "Caio saiu da sala");
      await caio.getByText("Você saiu da sala.").waitFor();
      await ana.waitForTimeout(1000);
      assert.equal(await alerts(ana), 0);
      assert.equal(await ana.locator(".presence li").count(), 3);

      // Not done, and the sheet closed before that is known: it is told above the screen, or in the sheet opened again.
      await ana.route("**/actions", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.abort();
      });
      const failed = ana.getByRole("alert").filter({ hasText: removalFailedText("Duda") });
      await remove(ana, "Duda");
      await closeSheet(ana);
      assert.equal(await alerts(ana), 0);
      await failed.waitFor();
      await openPlayers(ana);
      await playersSheet(ana).getByText(removalFailedText("Duda")).waitFor();
      assert.equal(await alerts(ana), 0, "it was read above the screen");
      await remove(ana, "Duda");
      await closeSheet(ana);
      await openPlayers(ana);
      assert.equal(await alerts(ana), 0);
      await playersSheet(ana).getByRole("alert").filter({ hasText: removalFailedText("Duda") }).waitFor();
      await closeSheet(ana);
      assert.equal(await alerts(ana), 0, "it was read in the sheet");
      await ana.unroute("**/actions");

      // Enter goes on repeating after the last one is gone: it presses nothing else.
      await openPlayers(ana);
      await remove(ana, "Duda");
      await announced(ana, "Duda saiu da sala");
      await button(ana, /^Remover Bia da partida/).focus();
      await ana.evaluate(() => {
        const sheets: number[] = [];
        Object.assign(window, { sheets });
        new MutationObserver(() => sheets.push(document.querySelectorAll(".sheet").length)).observe(document.body, { childList: true, subtree: true });
      });
      for (let i = 0; i < 60; i++) {
        await ana.keyboard.down("Enter");
        await ana.waitForTimeout(50);
      }
      await ana.keyboard.up("Enter");
      await announced(ana, "Bia saiu da sala");
      assert.equal(await focusedLabel(ana), "Jogadores na partida");
      assert.ok((await ana.evaluate(() => (window as unknown as { sheets: number[] }).sheets)).every((open) => open === 1));
    }));

  test("a removal that failed is not told to who is no longer the host", { timeout: 60_000 }, () =>
    startMatch(app, ["Ana", "Bia", "Caio"], async ({ pages: [ana, bia] }) => {
      await openPlayers(ana);
      await ana.route("**/actions", (route) => route.abort());
      await remove(ana, "Caio");
      await playersSheet(ana).getByRole("alert").filter({ hasText: removalFailedText("Caio") }).waitFor();
      // Now nothing Ana sends arrives: the server takes them as gone, but they still hear from it.
      await ana.route("**/api/rooms/**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
      await noticed(bia, "Ana ficou sem conexão");
      await playersSheet(ana).waitFor({ state: "detached" });
      await ana.waitForTimeout(500);
      assert.equal(await alerts(ana), 0);
    }));

  test("leaving in any phase, also as host, passes the room on", { timeout: 180_000 }, () => {
    const NAMES = ["Ana", "Bia", "Caio", "Duda", "Edu", "Fabi", "Gil"];
    return startMatch(
      app,
      NAMES,
      async (match) => {
        const { pages, ids } = match;
        /** The host leaves, and the next in the seating order is told. */
        async function leaveHost(old: number) {
          await leave(pages[old]);
          await noticed(pages[old + 1], `${NAMES[old]} saiu`);
          assert.equal(await playersButtons(pages[old + 1]), 1);
        }
        const offline = await savedGame(pages[0]);

        // Before shaking.
        await leaveHost(0);
        assert.equal(await savedGame(pages[0]), offline);
        for (let i = 1; i < 7; i++) await shake(pages[i]);
        // After shaking.
        await leaveHost(1);
        // While the bid is being written: the new host may call the challenge off, or write it.
        await challenge(pages[3]);
        await button(pages[2], "Confirmar aposta").waitFor();
        await leaveHost(2);
        await button(pages[3], "Foi engano, cancelar dúvida").click();
        await challenge(pages[3]);
        await bidTooHigh(pages[3]);
        // While the dice are shown, in their own turn.
        await button(pages[3], "Revelar meus dados").waitFor();
        await leaveHost(3);
        await revealRest(match, [4, 5, 6], 4);
        // At the result. A tap at the very instant the new host's buttons come does nothing.
        await pages[5].evaluate(() => {
          new MutationObserver((_, observer) => {
            if (!document.querySelector(".host-notice")) return;
            observer.disconnect();
            [...document.querySelectorAll("button")].find((each) => each.textContent!.startsWith("Chacoalhar"))!.click();
            Object.assign(window, { tapped: true });
          }).observe(document.body, { childList: true, subtree: true });
        });
        const taps = actionsOf(app, ids[5]).length;
        await leaveHost(4);
        await pages[5].waitForFunction(() => "tapped" in window);
        await button(pages[5], "Corrigir aposta").waitFor();
        await pages[5].waitForTimeout(500);
        assert.equal(actionsOf(app, ids[5]).length, taps);
        for (const i of [5, 6]) await shakeOn(pages[i]);
        await challenge(pages[6]);
        await bidTooHigh(pages[5]);
        await revealRest(match, [6, 5], 5);
        // With a winner, and the one who is left has no dice.
        const view = latest(match, 6);
        const left = view.diceCount - (view.challenge?.loser === view.you ? 1 : 0);
        await fastForward({ ...match, pages: pages.slice(5), ids: ids.slice(5) }, Array<number>(left).fill(1), 0);
        for (const i of [5, 6]) await moveOn(pages[i], "Ver quem venceu");
        await heading(pages[5], "Você venceu");
        await leaveHost(5);
        await moveOn(pages[6], "Nova partida");
        await inRoom(pages[6]);
        assert.equal(await button(pages[6], "Esperando jogadores…").isDisabled(), true);
        assertNoSecrets(app, ids, ids);
      },
      { prepare: async (context, i) => (i === 0 ? saveOfflineGame(context) : undefined) },
    );
  });

  test("whoever has no dice watches, knows when the round waits, and may become the host", { timeout: 120_000 }, () =>
    startMatch(app, ["Ana", "Caio", "Bia", "Duda"], async (match) => {
      const { pages, ids } = match;
      const [, caio] = pages;
      await fastForward(match, [1, 1, 1, 1, 1], 0);
      await moveOn(caio, "Continuar assistindo");
      await heading(caio, "Você saiu");
      const watching = "Seus dados acabaram. Agora é torcer: as revelações aparecem aqui.";
      await line(caio, watching).waitFor();

      // Ana shakes alone for the next round: it waits, and Caio is told only that.
      await drop(match, 2, 3);
      await shakeOn(pages[0]);
      await line(caio, "Esperando os outros voltarem.").waitFor();
      assert.equal(await caio.getByText(/sem conexão|Falta chacoalhar/i).count(), 0);
      await comeBack(match, 2);
      await line(caio, watching).waitFor();
      await shakeOn(pages[2]);
      // Duda comes back to a round that goes on without them.
      await comeBack(match, 3);
      await heading(pages[3], "Você ficou fora");
      await challengeReady(pages[2]);

      // Ana drops: Caio, with no dice, is the host, and Duda is let in, as the round would wait.
      await drop(match, 0);
      await noticed(caio, "Ana ficou sem conexão");
      await openPlayers(caio);
      assert.deepEqual(await rows(caio), [
        "Ana: Sem conexão, fora da rodada!",
        "Caio (você): Sem dados, assistindo",
        "Bia: Já chacoalhou",
        "Duda: Falta chacoalhar!",
      ]);
      await closeSheet(caio);
      await shakeOn(pages[3]);
      await comeBack(match, 0);
      await openPlayers(caio);
      await presence(caio, "Ana", "Fora da rodada, volta na próxima");
      // Without Duda, the round would wait again, so Ana is back in it with the dice already shaken.
      await drop(match, 3);
      await presence(caio, "Ana", "Já chacoalhou");
      await presence(caio, "Duda", "Sem conexão, fora da rodada");
      await closeSheet(caio);
      await comeBack(match, 3);
      await challenge(pages[2]);
      await button(caio, "Confirmar aposta").waitFor();
      await bidTooHigh(caio);
      await revealRest(match, [2, 0], 1);
      await button(caio, "Corrigir aposta").waitFor();
      for (const i of [0, 2, 3]) await shakeOn(pages[i]);
      await challenge(pages[3]);
      await bidTooHigh(caio);
      await revealRest(match, [3, 0, 2], 1);
      await button(caio, "Continuar assistindo").waitFor();
      assertNoSecrets(app, ids, [ids[0], ids[1]]);
    }),
  );

  test("a room that ends in the middle of a match says so, and the offline game stays", { timeout: 90_000 }, async () => {
    const short = await startOnlineApp({ connectionMs: 60_000, awayMs: AWAY_MS, roomTtlMs: 8000 });
    try {
      await startMatch(
        short,
        ["Ana", "Bia"],
        async ({ pages }) => {
          const offline = await savedGame(pages[1]);
          await shake(pages[0]);
          for (const page of pages) await page.getByText("A sala foi encerrada.").waitFor({ timeout: 30_000 });
          assert.equal(await savedGame(pages[1]), offline);
        },
        { prepare: async (context, i) => (i === 1 ? saveOfflineGame(context, short) : undefined) },
      );
    } finally {
      await short.close();
    }
  });
});
