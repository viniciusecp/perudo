import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bidderText,
  bidLead,
  challengeText,
  countText,
  cupText,
  diceText,
  hostNotice,
  joinNames,
  loserText,
  movedText,
  newGameText,
  noticeText,
  orderHint,
  presenceText,
  removeLabel,
  removalFailedText,
  removedText,
  resultText,
  shakeLabel,
  startLabel,
  typedCode,
  waitingText,
  winnerText,
} from "./roomText.ts";
import { createTable, sceneOf, tableReducer } from "./table.ts";
import { act, back, bid, challenged, drop, lobby, shake, table } from "./testRoom.ts";
import { viewFor } from "./view.ts";
import type { Room } from "./room.ts";

const DICE = { a: [2, 2, 3, 4, 5], b: [3, 3, 4, 6, 6], c: [5, 5, 5, 6, 1] };

/** What the phone of `id` reads above its cup. */
function read(room: Room, id: string) {
  const view = viewFor(room, id);
  const state = tableReducer(createTable(), { type: "view", view, now: 0, time: 0, reducedMotion: true });
  return cupText(view, sceneOf(view, state));
}

/** Round 1 with only these shaken. */
function shaken(...ids: (keyof typeof DICE)[]) {
  const room = table(DICE);
  const players = room.players.map((player) => ({ ...player, shookRound: 0, roll: null }));
  return ids.reduce((next: Room, id) => shake(next, id, DICE[id]), { ...room, players });
}

test("a host who is out reads who has not shaken", () => {
  const room = table({ a: [], b: [3], c: [4] });
  const players = room.players.map((player) => ({ ...player, shookRound: 0, roll: null }));
  const waiting = shake({ ...room, players }, "b", [3]);
  assert.equal(read(waiting, "a").lead, "Falta chacoalhar: C.");
  assert.match(read(shake(waiting, "c", [4]), "a").lead, /^Seus dados acabaram/);
});

test("a host who has just lost the last die reads who has not shaken for the next round", () => {
  const lost = challenged(table({ a: [2], b: [3], c: [4] }), "b", 2, 2);
  const seen = (room: Room) => read(room, "a").lead;
  assert.equal(viewFor(lost, "a").challenge!.loser, "a");
  assert.match(seen(lost), /^Seus dados acabaram/);
  const waiting = shake(lost, "b", [3]);
  assert.equal(seen(waiting), "Falta chacoalhar: C.");
  assert.match(seen(shake(waiting, "c", [4])), /^Seus dados acabaram/);
});

test("who has no dice reads that the round waits for someone to come back", () => {
  const over = challenged(table({ a: [2, 2], b: [3, 3], c: [] }), "a", 1, 4);
  const before = drop(shake(over, "a"), "b");
  assert.equal(read(before, "c").lead, "Esperando os outros voltarem.");
  assert.match(read(back(before, "b"), "c").lead, /^Seus dados acabaram/);
  const after = drop(shake(shake(over, "a"), "b"), "b");
  assert.equal(read(after, "c").lead, "Esperando os outros voltarem.");
});

test("a host without dice reads who has not shaken, or that the round waits", () => {
  const over = challenged(table({ a: [], b: [3, 3], c: [4, 4] }), "b", 1, 4);
  const dropped = drop(over, "c");
  const next = shake(dropped, "b");
  assert.equal(read(next, "a").lead, "Esperando os outros voltarem.");
  assert.equal(read(back(next, "c"), "a").lead, "Falta chacoalhar: C.");
});

/** The "Jogadores" sheet as the host of the room reads it, `!` for what stands out. */
function sheet(room: Room) {
  const view = viewFor(room, room.hostId);
  return view.players.map((player) => {
    const { text, alert } = presenceText(view, player);
    return `${player.name} ${text}${alert ? "!" : ""}`;
  });
}

test("the host reads how each one is in the round", () => {
  const room = table({ a: [2, 2], b: [3, 3], c: [4, 4], d: [] });
  const over = challenged(room, "a", 1, 4);
  const next = shake(drop(over, "c"), "a");
  assert.deepEqual(sheet(next), [
    "A Já chacoalhou",
    "B Falta chacoalhar!",
    "C Sem conexão, fora da rodada!",
    "D Sem dados, assistindo",
  ]);
  assert.deepEqual(sheet(drop(back(next, "c"), "d")).slice(2), [
    "C Fora da rodada, volta na próxima",
    "D Sem dados e sem conexão",
  ]);
  // After the challenge the dice still count.
  const doubt = act(shake(shake(back(next, "c"), "b"), "c"), "a", "challenge");
  assert.equal(sheet(drop(doubt, "b"))[1], "B Sem conexão!");
});

test("whoever has just lost the last die is watching, before the next round starts", () => {
  const over = challenged(table({ a: [2], b: [3, 3], c: [4, 4] }), "b", 1, 6);
  assert.equal(viewFor(over, "a").challenge!.loser, "a");
  assert.equal(sheet(over)[0], "A Sem dados, assistindo");
  assert.equal(sheet(over)[1], "B Já chacoalhou");
  assert.equal(sheet(shake(over, "b"))[0], "A Sem dados, assistindo");
  // With a die left, nothing changes until the next round.
  const left = challenged(table({ a: [2, 2], b: [3], c: [4, 4] }), "b", 1, 6);
  assert.equal(sheet(left)[0], "A Já chacoalhou");
});

test("once the match is over, nobody is told to shake", () => {
  const over = challenged(table({ a: [2, 2], b: [3], c: [] }), "a", 3, 3);
  assert.equal(viewFor(over, "a").winner!.id, "a");
  assert.deepEqual(sheet(over), ["A Venceu", "B Sem dados, assistindo", "C Sem dados, assistindo"]);
  assert.deepEqual(sheet(drop(over, "b")).slice(1), ["B Sem dados e sem conexão", "C Sem dados, assistindo"]);
  // The others were removed in the middle of the round, before anyone shook again.
  const next = shake(challenged(table({ a: [2, 2], b: [3, 3], c: [4] }), "a", 3, 3), "b");
  const alone = act(act(next, "a", { type: "remove", playerId: "b" }), "a", { type: "remove", playerId: "c" });
  assert.deepEqual(sheet(alone), ["A Venceu"]);
});

test("removing someone during a match is named in full", () => {
  assert.equal(removeLabel("Bruno"), "Remover Bruno da partida");
});

test("a removal that failed says whose it was", () => {
  assert.equal(removalFailedText("Caio"), "Não deu para confirmar a remoção de Caio. Tente de novo.");
});

test("whoever becomes the host is told why, until the round changes", () => {
  const room = table({ a: [2, 2], b: [3, 3], c: [4, 4] });
  const before = viewFor(room, "b");
  const left = viewFor(act(room, "a", { type: "leave" }), "b");
  const lost = viewFor(drop(room, "a"), "b");
  const told = hostNotice(null, before, lost);
  assert.deepEqual(told, { round: 1, text: "A ficou sem conexão. Agora você é o dono da sala." });
  assert.equal(hostNotice(null, before, left)!.text, "A saiu. Agora você é o dono da sala.");
  // It stays while the round goes on, also after the old host is back, and goes with it.
  const later = back(drop(room, "a"), "a");
  assert.equal(hostNotice(told, lost, viewFor(later, "b")), told);
  const next = shake(challenged(later, "b", 1, 2), "b");
  assert.equal(hostNotice(told, viewFor(later, "b"), viewFor(next, "b")), null);
});

test("nobody else is told of a new host, nor whoever opens the room as the host", () => {
  const room = table({ a: [2, 2], b: [3, 3], c: [4, 4] });
  const lost = drop(room, "a");
  assert.equal(hostNotice(null, viewFor(room, "c"), viewFor(lost, "c")), null);
  assert.equal(hostNotice(null, null, viewFor(lost, "b")), null);
  assert.equal(hostNotice(null, viewFor(room, "a"), viewFor(room, "a")), null);
  // It goes if the person stops being the host.
  const told = { round: 1, text: "…" };
  assert.equal(hostNotice(told, viewFor(lost, "b"), viewFor(drop(back(lost, "a"), "b"), "b")), null);
});

test("the notice of a new host goes when the match starts", () => {
  const room = lobby("a", "b", "c");
  const lost = drop(room, "a");
  const told = hostNotice(null, viewFor(room, "b"), viewFor(lost, "b"));
  assert.equal(told!.round, 0);
  const started = act(lost, "b", { type: "start" });
  assert.equal(hostNotice(told, viewFor(lost, "b"), viewFor(started, "b")), null);
});

test("a pasted code is cleaned before it is cut", () => {
  assert.equal(typedCode(" k7p4"), "K7P4");
  assert.equal(typedCode("k7-p4 \n"), "K7P4");
  assert.equal(typedCode("K 7 P 4 X"), "K7P4");
  assert.equal(typedCode("…"), "");
});

test("starting needs two players", () => {
  assert.equal(startLabel(1), "Esperando jogadores…");
  assert.equal(startLabel(2), "Começar com 2 jogadores");
});

test("only the host is told to arrange the order", () => {
  assert.match(orderHint(true), /Arraste/);
  assert.doesNotMatch(orderHint(false), /Arraste/);
});

test("only known notices are shown", () => {
  assert.equal(noticeText("encerrada"), "A sala foi encerrada.");
  assert.equal(noticeText("saiu"), "Você saiu da sala.");
  assert.equal(noticeText("toString"), null);
  assert.equal(noticeText(null), null);
});

test("the texts name who they are about", () => {
  assert.equal(waitingText("Ana"), "Esperando Ana começar a partida");
  assert.equal(movedText("Bruno", 2, 3), "Bruno: posição 2 de 3");
  assert.equal(removedText("Bruno"), "Bruno saiu da sala");
});

test("one die is singular", () => {
  assert.equal(diceText(1), "1 dado");
  assert.equal(diceText(8), "8 dados");
  assert.equal(shakeLabel(1), "Chacoalhar 1 dado");
  assert.equal(shakeLabel(4), "Chacoalhar 4 dados");
});

test("names are listed up to three", () => {
  assert.equal(joinNames(["Bruno"]), "Bruno");
  assert.equal(joinNames(["Bruno", "Caio"]), "Bruno e Caio");
  assert.equal(joinNames(["Bruno", "Caio", "Duda"]), "Bruno, Caio e Duda");
  assert.equal(joinNames(["Bruno", "Caio", "Duda", "Eva"]), "Bruno, Caio e mais 2");
});

test("only the host reads who has not shaken", () => {
  assert.deepEqual(read(shaken("a"), "a"), { title: "Dados tampados", lead: "Falta chacoalhar: B e C." });
  assert.equal(read(shaken("b"), "b").lead, "Espere todos chacoalharem.");
});

test("before shaking, the title is how many dice you have", () => {
  assert.deepEqual(read(shaken(), "b"), { title: "Cinco dados", lead: "Chacoalhe para começar a rodada." });
  const room = table({ a: [2], b: [3, 3] });
  const players = room.players.map((player) => ({ ...player, shookRound: 0, roll: null }));
  assert.equal(read({ ...room, players }, "a").title, "Um dado");
});

test("the hand says when the round waits or the 1 is not wild", () => {
  assert.equal(read(table(DICE), "b").lead, "");
  assert.equal(read(table(DICE, true), "b").lead, "Palifico: nesta rodada o 1 não é coringa.");
  assert.equal(read(drop(table(DICE, true), "a", "c"), "b").lead, "Esperando os outros voltarem.");
});

test("a challenge is told from where you are", () => {
  const room = act(table(DICE), "b", "challenge");
  assert.deepEqual(read(room, "b"), { title: "Você duvidou de A", lead: "A está anotando a aposta." });
  assert.equal(read(room, "c").title, "B duvidou de A");
  assert.equal(challengeText(viewFor(room, "a").challenge!, "a"), "B duvidou de você");
});

test("the host is asked for the bid of who made it", () => {
  const challenge = viewFor(act(table(DICE), "b", "challenge"), "a").challenge!;
  assert.equal(bidLead(challenge, "a", false), "Qual foi a sua aposta?");
  assert.equal(bidLead(challenge, "c", true), "Qual foi mesmo a aposta de A? O resultado é refeito.");
});

test("the reveal counts towards the bid", () => {
  const room = bid(act(table(DICE), "b", "challenge"), "a", 6, 5);
  const start = viewFor(room, "b").challenge!;
  assert.equal(countText(start, 0, false), "Ninguém revelou ainda");
  assert.equal(countText(start, 0, true), "Palifico: o 1 não conta");
  const one = viewFor(act(room, "b", "reveal"), "b").challenge!;
  assert.equal(countText(one, 0, false), "0 encontrados, faltam 6");
  assert.equal(countText(one, 1, false), "1 encontrado, faltam 5");
  assert.equal(countText(one, 5, false), "5 encontrados, falta 1");
  assert.equal(countText(one, 6, false), "6 encontrados: a aposta vale");
  assert.equal(bidderText(one, "a"), "Você apostou");
  assert.equal(bidderText(one, "b"), "A apostou");
});

test("the result says who bid what and what there was", () => {
  const view = viewFor(challenged(table(DICE), "b", 8, 3), "a");
  assert.equal(resultText(view.challenge!, "a"), "Você apostou 8 dados 3 e havia 4.");
  assert.equal(loserText(view.challenge!, "a"), "Você perde um dado");
  assert.equal(loserText(view.challenge!, "b"), "A perde um dado");
});

test("the winner is named, with their dice only when shown", () => {
  const room = challenged(table({ a: [2, 2], b: [3] }), "b", 1, 2);
  assert.deepEqual(winnerText(viewFor(room, "a")), { title: "Você venceu", lead: "Terminou com 2 dados na rodada 1." });
  assert.equal(winnerText(viewFor(room, "b")).title, "A venceu");
  const hidden = { ...viewFor(room, "b"), winner: { id: "a", name: "A", diceCount: null, roll: null } };
  assert.equal(winnerText(hidden).lead, "Terminou na rodada 1.");
  assert.equal(newGameText(viewFor(room, "b")), "Esperando A abrir uma nova partida");
});
