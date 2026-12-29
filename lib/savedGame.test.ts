import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, gameReducer, type GameState } from "./game.ts";
import { RESUME_SCRIPT, parse, serialize, withTheme } from "./savedGame.ts";

const roll = { faces: [6, 5, 4, 3, 2], spins: [1, 2, 3, 4, 5] };
const rolling = gameReducer(createGame(), { type: "shake", roll, now: 123, reducedMotion: false });
const table = gameReducer(rolling, { type: "rollFinished" });
const reopen = (game: GameState | null) => parse(serialize({ themeId: "glass", game }));

test("a hand on the table comes back the same, but covered", () => {
  const saved = reopen({ ...table, diceCount: 3, round: 4, previousCount: 4 });
  assert.equal(saved?.themeId, "glass");
  assert.deepEqual(saved?.game, { ...createGame(), phase: "table", diceCount: 3, round: 4, previousCount: 4, roll, covered: true });
});

test("closing during the roll animation keeps the rolled dice", () => {
  const game = reopen(rolling)?.game;
  assert.equal(game?.phase, "table");
  assert.deepEqual(game?.roll, roll);
});

test("the end-of-round choice comes back", () => {
  const end = gameReducer(gameReducer(table, { type: "endRound" }), { type: "choose", choice: -1 });
  const game = reopen(end)?.game;
  assert.equal(game?.phase, "end");
  assert.equal(game?.choice, -1);
  assert.equal(game?.covered, false);
});

test("without a game in progress only the style is kept", () => {
  assert.deepEqual(reopen(null), { themeId: "glass", game: null });
  assert.deepEqual(reopen({ ...createGame(), phase: "out", diceCount: 0 }), { themeId: "glass", game: null });
});

test("missing or broken saves are ignored", () => {
  for (const text of [null, "", "{", "null", "[]", '{"version":0,"themeId":"mono"}', '{"version":1,"themeId":"toString"}']) {
    assert.equal(parse(text), null, String(text));
  }
  const good = JSON.parse(serialize({ themeId: "mono", game: table }));
  const broken = [
    { diceCount: 6 }, { diceCount: 0 }, { round: "2" }, { phase: "rolling" }, { choice: 1 }, { previousCount: 2 },
    { roll: { faces: [1, 2, 3, 4, 7], spins: roll.spins } }, { roll: { faces: [1], spins: [0] } }, { roll: null },
  ];
  for (const change of broken) {
    const text = JSON.stringify({ ...good, game: { ...good.game, ...change } });
    assert.deepEqual(parse(text), { themeId: "mono", game: null }, JSON.stringify(change));
  }
});

test("changing only the style leaves the saved game untouched", () => {
  const text = serialize({ themeId: "mono", game: table });
  const changed = withTheme(text, "glass");
  assert.equal(changed, text.replace('"mono"', '"glass"'));
  assert.deepEqual(parse(withTheme(null, "glass")), { themeId: "glass", game: null });
  assert.deepEqual(parse(withTheme("{", "glass")), { themeId: "glass", game: null });
});

/** Runs what the pages run before they are painted; says where it sends them. */
function resume(address: string, saved: Record<string, string>) {
  const url = new URL(address, "http://app");
  const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> };
  let sent = "";
  new Function("document", "localStorage", "location", RESUME_SCRIPT)(
    { documentElement: root },
    { getItem: (key: string) => saved[key] ?? null },
    { pathname: url.pathname, search: url.search, replace: (to: string) => (sent = to) },
  );
  return { sent, hidden: root.dataset.resuming !== undefined };
}

test("opening the app goes to the room first, then to the saved game", () => {
  const perudo = serialize({ themeId: "mono", game: table });
  const room = JSON.stringify({ version: 1, name: "Ana", code: "K7P4" });
  assert.deepEqual(resume("/", {}), { sent: "", hidden: false });
  assert.deepEqual(resume("/", { perudo }), { sent: "/jogar", hidden: true });
  assert.deepEqual(resume("/", { "perudo-online": room }), { sent: "/sala", hidden: true });
  assert.deepEqual(resume("/", { perudo, "perudo-online": room }), { sent: "/sala", hidden: true });
  assert.equal(resume("/", { perudo, "perudo-online": "{" }).sent, "/jogar");
  assert.equal(resume("/", { perudo: "{", "perudo-online": room }).sent, "/sala");
  assert.equal(resume("/", { "perudo-online": JSON.stringify({ version: 1, code: null }) }).sent, "");
});

test("only opening the app is sent elsewhere", () => {
  const perudo = serialize({ themeId: "mono", game: table });
  for (const address of ["/?inicio", "/online", "/sala", "/estilo", "/jogar"]) {
    assert.deepEqual(resume(address, { perudo }), { sent: "", hidden: true }, address);
  }
});
