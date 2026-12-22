// What the game screen says at each moment, in Portuguese as shown on screen.

import { diceAfterChoice, type GameState } from "./game.ts";

/** Title and explanation at the top of the screen. */
export function statusText(state: GameState): { title: string; lead?: string } {
  switch (state.phase) {
    case "ready":
      return { title: "Cinco dados", lead: "Chacoalhe para começar a rodada." };
    case "rolling":
      return { title: "Chacoalhando" };
    case "table":
      if (state.covered) return { title: "Dados tampados", lead: "Pode deixar o celular na mesa." };
      return state.palifico
        ? { title: "Sua mão", lead: "Palifico! Avise a mesa: nesta rodada o 1 não é coringa." }
        : { title: "Sua mão", lead: "O 1 é coringa: vale qualquer número." };
    case "end":
      return { title: "Fim da rodada", lead: "O que acontece com seus dados?" };
    case "out":
      return { title: "Você saiu", lead: "Seus dados acabaram. Agora é torcer." };
  }
}

/** Label of the main button. */
export function shakeLabel(state: GameState): string {
  if (state.phase === "rolling") return "Chacoalhando…";
  if (state.phase === "ready") return "Chacoalhar";
  const total = diceAfterChoice(state);
  if (total === 0) return "Sair da partida";
  if (total === 1) return "Chacoalhar 1 dado";
  return `Chacoalhar ${total} dados`;
}
