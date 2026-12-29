// From what the room says to what this phone shows: which screen, and the cup and
// dice on its table. Only what belongs to the phone is kept here: its hand as it
// is animated or covered, and the result it has already left behind.

import { createGame, gameReducer, type DiceRoll, type GameAction, type GameState } from "../game.ts";
import type { RoomView } from "./protocol.ts";
import { POST_TIMEOUT_MS } from "./roomConnection.ts";
import { matchesBid } from "./room.ts";

/**
 * How long after the tap to shake the dice that come are still shown to whoever asked: time to give up on the request
 * and open another connection. Any later, someone else may be looking.
 */
export const ASK_MS = POST_TIMEOUT_MS + 2000;

/** A tap to shake: the round, and when, by the wall clock, which goes on while the phone is locked. */
export interface Ask {
  round: number;
  time: number;
}

/** The ask that still counts at this time, or null. */
export const standingAsk = (asked: Ask | null, time: number): Ask | null =>
  asked && time >= asked.time && time - asked.time < ASK_MS ? asked : null;

export interface TableState {
  /** The view taken in last: the screen is drawn from it, so that both change together. */
  view: RoomView | null;
  /** This phone's dice, as they were last on its table. */
  game: GameState;
  /** The round of those dice; 0 when there are none. */
  hand: number;
  /** The shake this phone has asked for and has no dice of yet. */
  asked: Ask | null;
  /** The result already left behind, see `resultKey`. */
  seen: string | null;
}

export type TableAction =
  /** What the 3D table and the buttons do with the hand: the animation ends, the cup covers it. */
  | GameAction
  /** `now` times the animation; `time` is the wall clock, see `Ask`. */
  | { type: "view"; view: RoomView; now: number; time: number; reducedMotion: boolean }
  /** This phone tapped to shake. */
  | { type: "asked"; round: number; time: number }
  /** The tap failed. */
  | { type: "refused" }
  | { type: "seen"; result: string | null };

export type MatchScreen = "cup" | "bid" | "reveal" | "winner";

export function createTable(): TableState {
  return { view: null, game: createGame(), hand: 0, asked: null, seen: null };
}

/** Changes when the result does: a corrected bid is a result not seen yet. */
export function resultKey({ phase, round, challenge }: RoomView): string | null {
  if (phase !== "result" || !challenge) return null;
  const { by, against, bid, total, loser } = challenge;
  return JSON.stringify([round, by.id, against.id, bid, total, loser]);
}

/** Your dice, without the one a result takes: the view keeps it until the next shake. */
export function diceLeft(view: RoomView): number {
  return view.diceCount - (view.phase === "result" && view.challenge?.loser === view.you ? 1 : 0);
}

/** The round a shake is for: from a result, the next one. */
export const shakeRound = (view: RoomView): number => (view.phase === "result" ? view.round + 1 : view.round);

const sameRoll = (a: DiceRoll, b: DiceRoll) => a.faces.join() === b.faces.join() && a.spins.join() === b.spins.join();

function takeIn(state: TableState, view: RoomView, now: number, time: number, reducedMotion: boolean): TableState {
  const { round, roll, palifico } = view;
  if (view.phase === "lobby") return { ...createTable(), view };

  const result = resultKey(view);
  const seen = state.seen === result ? state.seen : null;
  const standing = standingAsk(state.asked, time);
  const asked = standing && standing.round >= round ? standing : null;
  const diceCount = diceLeft(view);
  const before = state.game;

  if (!roll) {
    const game: GameState = { ...createGame(), phase: "ready", diceCount: view.diceCount, round, palifico };
    return { view, game, hand: 0, asked, seen };
  }

  if (state.hand === round && sameRoll(before.roll, roll)) {
    // The same dice: nothing is shaken again or uncovered. A challenge cuts the animation short.
    const phase = view.phase !== "round" && before.phase === "rolling" ? "table" : before.phase;
    return { view, game: { ...before, phase, diceCount, palifico }, hand: round, asked: null, seen };
  }

  // Dice this phone didn't just ask for lie still under the cup: someone may be looking.
  const fresh = asked?.round === round;
  const animated = fresh && view.phase === "round" && !reducedMotion;
  const game: GameState = {
    ...createGame(),
    phase: animated ? "rolling" : "table",
    diceCount,
    round,
    palifico,
    covered: !fresh,
    roll,
    // From the result the dice go from the table back into the cup first.
    previousRoll: before.phase === "table" ? before.roll : null,
    fromTable: before.phase === "table",
    rollStartedAt: fresh ? now : 0,
  };
  return { view, game, hand: round, asked: null, seen };
}

export function tableReducer(state: TableState, action: TableAction): TableState {
  switch (action.type) {
    case "view":
      return takeIn(state, action.view, action.now, action.time, action.reducedMotion);
    case "asked":
      return { ...state, asked: { round: action.round, time: action.time } };
    case "refused":
      return { ...state, asked: null };
    case "seen":
      return { ...state, seen: action.result };
    default: {
      const game = gameReducer(state.game, action);
      return game === state.game ? state : { ...state, game };
    }
  }
}

export function screenOf(view: RoomView, table: TableState, correcting: boolean): MatchScreen {
  if (correcting && view.canCorrect && view.challenge) return "bid";
  if (view.phase === "bid" && view.you === view.hostId) return "bid";
  const result = resultKey(view);
  if (view.phase === "reveal" || (result !== null && table.seen !== result)) return "reveal";
  return view.winner ? "winner" : "cup";
}

/** The cup and the dice to draw for this phone. */
export function sceneOf(view: RoomView, { game }: TableState): GameState {
  const { winner } = view;
  if (winner) {
    // The winner's dice, when they were shown; a shut cup otherwise, which tells nothing.
    return winner.roll && winner.diceCount
      ? { ...createGame(), phase: "table", diceCount: winner.diceCount, roll: winner.roll }
      : createGame();
  }
  if (diceLeft(view) === 0) return { ...game, phase: "out", diceCount: 0, covered: false };
  if (view.sittingOut) return { ...game, phase: "ready", diceCount: view.diceCount, covered: false };
  return game;
}

/** The revealed dice that count for the bid, in reveal order. */
export function foundFaces({ challenge, palifico }: RoomView): number[] {
  const bid = challenge?.bid;
  if (!bid) return [];
  return challenge.hands.flatMap((hand) => hand.faces ?? []).filter((face) => matchesBid(face, bid, palifico));
}
