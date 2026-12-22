import { test } from "node:test";
import assert from "node:assert/strict";
import {
  correctableChoice,
  createGame,
  gameReducer,
  isPalifico,
  type Choice,
  type DiceRoll,
  type GameState,
} from "./game.ts";
import { shakeLabel } from "./gameText.ts";

const roll: DiceRoll = { faces: [6, 5, 4, 3, 2], spins: [0, 0, 0, 0, 0] };

function shake(state: GameState): GameState {
  return gameReducer(state, { type: "shake", roll, now: 0, reducedMotion: false });
}

/** Plays a full round: shake, finish the animation, end the round, pick a choice. */
function playRound(state: GameState, choice: Choice): GameState {
  let next = gameReducer(shake(state), { type: "rollFinished" });
  next = gameReducer(next, { type: "endRound" });
  return gameReducer(next, { type: "choose", choice });
}

test("a new game starts with 5 dice, round 1, in the cup", () => {
  const game = createGame();
  assert.equal(game.phase, "ready");
  assert.equal(game.diceCount, 5);
  assert.equal(game.round, 1);
  assert.equal(game.palifico, false);
});

test("shaking rolls the dice and finishing shows the hand", () => {
  const rolling = shake(createGame());
  assert.equal(rolling.phase, "rolling");
  assert.deepEqual(rolling.roll, roll);
  assert.equal(rolling.round, 1);
  assert.equal(gameReducer(rolling, { type: "rollFinished" }).phase, "table");
});

test("reduced motion skips the roll animation", () => {
  const next = gameReducer(createGame(), { type: "shake", roll, now: 0, reducedMotion: true });
  assert.equal(next.phase, "table");
});

test("the end-of-round choice changes the dice count and the round", () => {
  let game = playRound(createGame(), -1);
  assert.equal(shakeLabel(game), "Chacoalhar 4 dados");
  game = shake(game);
  assert.equal(game.diceCount, 4);
  assert.equal(game.round, 2);
  assert.equal(game.fromTable, true);
});

test("gaining a die is blocked at 5 dice", () => {
  const game = playRound(createGame(), 1);
  assert.equal(game.choice, 0);
});

test("going back from the end of the round keeps the hand unchanged", () => {
  const end = playRound(createGame(), -1);
  const back = gameReducer(end, { type: "backToHand" });
  assert.equal(back.phase, "table");
  assert.equal(back.choice, 0);
  assert.equal(back.diceCount, 5);
});

test("losing the last die leaves the game", () => {
  let game: GameState = { ...createGame(), diceCount: 1 };
  game = playRound(game, -1);
  assert.equal(shakeLabel(game), "Sair da partida");
  game = shake(game);
  assert.equal(game.phase, "out");
  assert.equal(game.diceCount, 0);
});

test("palifico only when the count changes to 1", () => {
  assert.equal(isPalifico(2, 1), true);
  assert.equal(isPalifico(5, 1), true);
  assert.equal(isPalifico(1, 1), false);
  assert.equal(isPalifico(2, 2), false);
});

test("palifico on reaching 1 die, not again while staying on 1, again after gaining dice", () => {
  let game: GameState = { ...createGame(), diceCount: 2 };

  game = shake(playRound(game, -1)); // 2 -> 1
  assert.equal(game.diceCount, 1);
  assert.equal(game.palifico, true);

  game = shake(playRound(game, 0)); // stays on 1
  assert.equal(game.palifico, false);

  game = shake(playRound(game, 1)); // 1 -> 2
  assert.equal(game.diceCount, 2);
  assert.equal(game.palifico, false);

  game = shake(playRound(game, -1)); // 2 -> 1 again
  assert.equal(game.palifico, true);
});

test("restart returns to a fresh game", () => {
  const game = gameReducer(playRound(createGame(), -1), { type: "restart" });
  assert.deepEqual(game, createGame());
});

test("the shake button is idle while rolling", () => {
  const rolling = shake(createGame());
  assert.equal(shake(rolling), rolling);
  assert.equal(shakeLabel(rolling), "Chacoalhando…");
});

test("correcting the last choice changes the dice count but never the roll", () => {
  let game = gameReducer(shake(playRound(createGame(), -1)), { type: "rollFinished" });
  assert.equal(correctableChoice(game), -1);
  const before = game.roll;
  game = gameReducer(game, { type: "correct", choice: 0 });
  assert.equal(game.diceCount, 5);
  assert.equal(game.round, 2);
  assert.equal(game.roll, before);
  assert.equal(correctableChoice(game), 0);
  assert.equal(gameReducer(game, { type: "correct", choice: 1 }), game); // never more than 5
});

test("correcting follows the palifico rule", () => {
  let game = gameReducer(shake(playRound({ ...createGame(), diceCount: 2 }, 0)), { type: "rollFinished" });
  game = gameReducer(game, { type: "correct", choice: -1 });
  assert.equal(game.palifico, true);
  game = gameReducer(game, { type: "correct", choice: 0 });
  assert.equal(game.palifico, false);
});

test("there is nothing to correct in the first round, nor down to no dice", () => {
  const first = gameReducer(shake(createGame()), { type: "rollFinished" });
  assert.equal(correctableChoice(first), null);
  assert.equal(gameReducer(first, { type: "correct", choice: -1 }), first);
  const last = gameReducer(shake(playRound({ ...createGame(), diceCount: 1 }, 0)), { type: "rollFinished" });
  assert.equal(gameReducer(last, { type: "correct", choice: -1 }), last);
});

test("leaving the game by mistake can be undone", () => {
  const out = shake(playRound({ ...createGame(), diceCount: 1, round: 7 }, -1));
  const back = gameReducer(out, { type: "returnFromOut" });
  assert.equal(back.phase, "end");
  assert.equal(back.diceCount, 1);
  assert.equal(back.round, 7);
  assert.equal(back.choice, 0);
});
