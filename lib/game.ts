// Game state and rules for one player's cup. Bets and turns are spoken at the
// table, so the app only tracks this player's dice.

export const MAX_DICE = 5;
export const ROLL_DURATION_MS = 2640;
/** Extra time at the start of a roll when the dice first go back into the cup. */
export const RETURN_TO_CUP_MS = 900;

export type Phase = "ready" | "rolling" | "table" | "end" | "out";
export type Choice = -1 | 0 | 1;

export interface DiceRoll {
  /** Value (1 to 6) of each of the 5 dice slots. */
  faces: number[];
  /** Spin in degrees (-25 to 25) of each die once it rests on the table. */
  spins: number[];
}

export interface GameState {
  phase: Phase;
  diceCount: number;
  round: number;
  /** Dice held in the previous round, to correct a wrong choice; null in the first round. */
  previousCount: number | null;
  /** End-of-round decision: lose one, keep, or gain one die. */
  choice: Choice;
  covered: boolean;
  /** True for the round in which the player's dice count changed to 1. */
  palifico: boolean;
  roll: DiceRoll;
  /** The previous roll, so the dice can fly from the table back into the cup. */
  previousRoll: DiceRoll | null;
  /** The roll started from the table (end of a round) rather than from the cup. */
  fromTable: boolean;
  /** performance.now() when the current roll animation started. */
  rollStartedAt: number;
  rulesOpen: boolean;
}

export type GameAction =
  | { type: "shake"; roll: DiceRoll; now: number; reducedMotion: boolean }
  | { type: "rollFinished" }
  | { type: "cover" }
  | { type: "uncover" }
  | { type: "endRound" }
  | { type: "backToHand" }
  | { type: "choose"; choice: Choice }
  | { type: "correct"; choice: Choice }
  | { type: "returnFromOut" }
  | { type: "restart" }
  | { type: "openRules" }
  | { type: "closeRules" };

const FIRST_ROLL: DiceRoll = { faces: [3, 1, 5, 3, 6], spins: [-14, 9, 21, 12, -18] };

export function createGame(): GameState {
  return {
    phase: "ready",
    diceCount: MAX_DICE,
    round: 1,
    previousCount: null,
    choice: 0,
    covered: false,
    palifico: false,
    roll: FIRST_ROLL,
    previousRoll: null,
    fromTable: false,
    rollStartedAt: 0,
    rulesOpen: false,
  };
}

export function randomRoll(random: () => number = Math.random): DiceRoll {
  const slots = Array.from({ length: MAX_DICE });
  return {
    faces: slots.map(() => 1 + Math.floor(random() * 6)),
    spins: slots.map(() => Math.round(random() * 50 - 25)),
  };
}

/** Dice the player will have once the end-of-round choice is applied. */
export function diceAfterChoice(state: GameState): number {
  return state.phase === "end" ? state.diceCount + state.choice : state.diceCount;
}

/** The choice made at the end of the previous round, while it can still be corrected. */
export function correctableChoice(state: GameState): Choice | null {
  if (state.phase !== "table" || state.previousCount === null) return null;
  return (state.diceCount - state.previousCount) as Choice;
}

/**
 * Palifico happens only in the round in which the dice count changes to 1.
 * Staying on 1 die for more rounds does not repeat it; gaining dice and later
 * dropping back to 1 does.
 */
export function isPalifico(previousCount: number, newCount: number): boolean {
  return newCount === 1 && previousCount > 1;
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case "shake": {
      if (state.phase !== "ready" && state.phase !== "end") return state;
      const fromTable = state.phase === "end";
      const diceCount = diceAfterChoice(state);
      if (diceCount <= 0) {
        return {
          ...state,
          phase: "out",
          previousCount: state.diceCount,
          diceCount: 0,
          choice: 0,
          covered: false,
          palifico: false,
        };
      }
      return {
        ...state,
        phase: action.reducedMotion ? "table" : "rolling",
        diceCount,
        round: fromTable ? state.round + 1 : state.round,
        previousCount: fromTable ? state.diceCount : null,
        choice: 0,
        covered: false,
        palifico: fromTable && isPalifico(state.diceCount, diceCount),
        previousRoll: state.roll,
        roll: action.roll,
        fromTable,
        rollStartedAt: action.now,
      };
    }
    case "rollFinished":
      return state.phase === "rolling" ? { ...state, phase: "table" } : state;
    case "cover":
      return state.phase === "table" ? { ...state, covered: true } : state;
    case "uncover":
      return { ...state, covered: false };
    case "endRound":
      return state.phase === "table" ? { ...state, phase: "end", choice: 0, covered: false } : state;
    case "backToHand":
      return state.phase === "end" ? { ...state, phase: "table", choice: 0 } : state;
    case "choose":
      if (state.phase !== "end") return state;
      if (action.choice === 1 && state.diceCount >= MAX_DICE) return state;
      return { ...state, choice: action.choice };
    case "correct": {
      // Only the number of dice changes, never what was rolled, so correcting
      // can't be used to get a better hand.
      if (correctableChoice(state) === null || state.previousCount === null) return state;
      const diceCount = state.previousCount + action.choice;
      if (diceCount < 1 || diceCount > MAX_DICE) return state;
      return { ...state, diceCount, palifico: isPalifico(state.previousCount, diceCount) };
    }
    case "returnFromOut":
      if (state.phase !== "out" || state.previousCount === null) return state;
      return { ...state, phase: "end", diceCount: state.previousCount, previousCount: null };
    case "restart":
      return createGame();
    case "openRules":
      return { ...state, rulesOpen: true };
    case "closeRules":
      return { ...state, rulesOpen: false };
  }
}

/** Label of the main button, in Portuguese as shown on screen. */
export function shakeLabel(state: GameState): string {
  if (state.phase === "rolling") return "Chacoalhando…";
  if (state.phase === "ready") return "Chacoalhar";
  const total = diceAfterChoice(state);
  if (total === 0) return "Sair da partida";
  if (total === 1) return "Chacoalhar 1 dado";
  return `Chacoalhar ${total} dados`;
}
