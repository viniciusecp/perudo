// The texts of the online screens, and what they do with what is typed.

import type { GameState } from "../game.ts";
import { CODE_LENGTH, type ChallengeView, type PlayerView, type RoomError, type RoomView } from "./protocol.ts";

export const ROOM_ERRORS: Record<RoomError, string> = {
  invalid: "Confira o que você digitou.",
  "room-not-found": "Nenhuma sala com esse código. Confira com quem criou.",
  "not-in-room": "Você saiu da sala.",
  "name-taken": "Já tem alguém com esse nome nesta sala.",
  "match-started": "A partida já começou. Espere a próxima.",
  busy: "Muita gente tocou ao mesmo tempo. Toque de novo.",
  unavailable: "Sem conexão com o servidor. Tente de novo.",
};

export const LOST_TEXT = "Sem conexão. Tentando de novo…";

/** Why the phone was taken out of its room, shown on the entry screen (`?aviso=`). */
export const ROOM_NOTICES = { encerrada: "A sala foi encerrada.", saiu: "Você saiu da sala." } as const;
export type RoomNotice = keyof typeof ROOM_NOTICES;

export function noticeText(notice: string | null): string | null {
  return notice && Object.hasOwn(ROOM_NOTICES, notice) ? ROOM_NOTICES[notice as RoomNotice] : null;
}

/** A code as typed or pasted: cleaned first, only then cut to size. */
export function typedCode(text: string): string {
  return text.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);
}

export function orderHint(host: boolean): string {
  const hint = "As apostas seguem esta ordem, de cima para baixo.";
  return host ? `${hint} Arraste para ficar igual à mesa.` : hint;
}

export function startLabel(players: number): string {
  return players < 2 ? "Esperando jogadores…" : `Começar com ${players} jogadores`;
}

export function waitingText(host: string): string {
  return `Esperando ${host} começar a partida`;
}

/** Said to screen readers after a place in the order changes. */
export function movedText(name: string, position: number, total: number): string {
  return `${name}: posição ${position} de ${total}`;
}

/** When the answer to a removal didn't come or said no: it may have been done. */
export function removalFailedText(name: string): string {
  return `Não deu para confirmar a remoção de ${name}. Tente de novo.`;
}

/** Said to screen readers after the host takes someone out. */
export function removedText(name: string): string {
  return `${name} saiu da sala`;
}

export const AWAY_HINT = "Quem está sem conexão fica fora da rodada e volta quando reabrir o app.";

/** The accessible name of the button that removes someone during a match. */
export const removeLabel = (name: string) => `Remover ${name} da partida`;

/** What the host reads about someone on the "Jogadores" sheet. An `alert` stands out. */
export function presenceText({ winner, challenge }: RoomView, { id, away, state }: PlayerView): { text: string; alert: boolean } {
  const calm = (text: string) => ({ text, alert: false });
  const alert = (text: string) => ({ text, alert: true });
  // The die lost leaves the room only when the next round starts; everyone has seen that it was the last.
  const lostLast = challenge?.loser === id && challenge.hands.find((hand) => hand.id === id)?.faces?.length === 1;
  // Once the match is over nobody shakes anymore, and only the winner has dice.
  if (winner ? id !== winner.id : state === "no-dice" || lostLast) {
    return calm(away ? "Sem dados e sem conexão" : "Sem dados, assistindo");
  }
  const out = !winner && state === "sitting-out";
  if (away) return alert(out ? "Sem conexão, fora da rodada" : "Sem conexão");
  if (winner) return calm("Venceu");
  if (out) return calm("Fora da rodada, volta na próxima");
  return state === "missing" ? alert("Falta chacoalhar") : calm("Já chacoalhou");
}

/** What whoever has just become the host is told. It stays until the round changes. */
export interface HostNotice {
  text: string;
  round: number;
}

/**
 * The notice to show with the view that has just come, by the one before it. A phone that opens already as the host has
 * no view before, and is told nothing.
 */
export function hostNotice(notice: HostNotice | null, before: RoomView | null, after: RoomView): HostNotice | null {
  if (after.hostId !== after.you) return null;
  if (!before || before.hostId === after.you) return notice?.round === after.round ? notice : null;
  const old = before.players.find(({ id }) => id === before.hostId);
  if (!old) return null;
  // Whoever is still in the room only lost the connection.
  const why = after.players.some(({ id }) => id === old.id) ? "ficou sem conexão" : "saiu";
  return { round: after.round, text: `${old.name} ${why}. Agora você é o dono da sala.` };
}

const COUNT_TITLES = ["Nenhum dado", "Um dado", "Dois dados", "Três dados", "Quatro dados", "Cinco dados"];

export const diceText = (count: number) => `${count} ${count === 1 ? "dado" : "dados"}`;

export const shakeLabel = (count: number) => `Chacoalhar ${diceText(count)}`;

/** "Bruno, Caio e Duda"; past three names, the rest is only counted. */
export function joinNames(names: string[]): string {
  if (names.length < 2) return names[0] ?? "";
  if (names.length > 3) return `${names[0]}, ${names[1]} e mais ${names.length - 2}`;
  return `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
}

/** The name of a player, as said to `you`. */
const called = (player: { id: string; name: string }, you: string) => (player.id === you ? "Você" : player.name);

const hostName = (view: RoomView) => view.players.find(({ id }) => id === view.hostId)?.name ?? "";

export function challengeText({ by, against }: ChallengeView, you: string): string {
  return `${called(by, you)} duvidou de ${against.id === you ? "você" : against.name}`;
}

/** Title and lead of the screen with the cup, by what is on the table. Only the host is told who is missing. */
export function cupText(view: RoomView, { phase, covered }: GameState): { title: string; lead: string } {
  if (phase === "rolling") return { title: "Chacoalhando", lead: "" };
  if (view.phase === "bid" && view.challenge) {
    return { title: challengeText(view.challenge, view.you), lead: `${hostName(view)} está anotando a aposta.` };
  }
  if (view.sittingOut) {
    return {
      title: "Você ficou fora",
      lead: "A rodada começou enquanto você estava sem conexão. Você volta na próxima.",
    };
  }
  const missing = view.players.filter(({ state }) => state === "missing").map(({ name }) => name);
  const missingText = missing.length > 0 ? `Falta chacoalhar: ${joinNames(missing)}.` : "";
  if (phase === "out") {
    // A host who is out still has to know who the round is waiting for. Whoever
    // has no dice is in the last result until everyone shakes, so the phase tells nothing.
    const watching = view.waiting
      ? "Esperando os outros voltarem."
      : "Seus dados acabaram. Agora é torcer: as revelações aparecem aqui.";
    return { title: "Você saiu", lead: missingText || watching };
  }
  if (phase === "ready") return { title: COUNT_TITLES[view.diceCount], lead: "Chacoalhe para começar a rodada." };

  const lead = view.waiting
    ? "Esperando os outros voltarem."
    : !view.everyoneShook
      ? missingText || "Espere todos chacoalharem."
      : view.palifico
        ? "Palifico: nesta rodada o 1 não é coringa."
        : "";
  return { title: covered ? "Dados tampados" : "Sua mão", lead };
}

export function bidderText({ against }: ChallengeView, you: string): string {
  return `${called(against, you)} apostou`;
}

/** How far the revealed dice are from the bid. `found` of them count. */
export function countText({ bid, hands }: ChallengeView, found: number, palifico: boolean): string {
  if (hands.every((hand) => hand.faces === null)) {
    return palifico ? "Palifico: o 1 não conta" : "Ninguém revelou ainda";
  }
  const counted = `${found} ${found === 1 ? "encontrado" : "encontrados"}`;
  const missing = (bid?.count ?? 0) - found;
  if (missing <= 0) return `${counted}: a aposta vale`;
  return `${counted}, ${missing === 1 ? "falta 1" : `faltam ${missing}`}`;
}

/** Whose turn it is to show their dice. */
export function turnText({ hands, turn }: ChallengeView, you: string): string {
  if (turn === you) return "Sua vez de revelar";
  const name = hands.find((hand) => hand.id === turn)?.name;
  return name ? `Vez de ${name} revelar` : "Contando os dados…";
}

/** For a challenge with its result. */
export function loserText({ by, against, loser }: ChallengeView, you: string): string {
  return `${called(loser === by.id ? by : against, you)} perde um dado`;
}

export function resultText({ against, bid, total }: ChallengeView, you: string): string {
  return `${called(against, you)} apostou ${diceText(bid!.count)} ${bid!.face} e havia ${total}.`;
}

export function bidLead({ against }: ChallengeView, you: string, correcting: boolean): string {
  const whose = against.id === you ? "a sua aposta" : `a aposta de ${against.name}`;
  return correcting ? `Qual foi mesmo ${whose}? O resultado é refeito.` : `Qual foi ${whose}?`;
}

export function winnerText({ winner, you, round }: RoomView): { title: string; lead: string } {
  const { diceCount } = winner!;
  return {
    title: `${called(winner!, you)} venceu`,
    lead: diceCount ? `Terminou com ${diceText(diceCount)} na rodada ${round}.` : `Terminou na rodada ${round}.`,
  };
}

export function newGameText(view: RoomView): string {
  return `Esperando ${hostName(view)} abrir uma nova partida`;
}
