import { afterEach, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { POST_TIMEOUT_MS, RoomConnection, type Device, type RoomState } from "./roomConnection.ts";
import type { ConnectionTimes, RoomEvents, RoomView } from "./protocol.ts";

const TIMES: ConnectionTimes = { replaceAfterMs: 10_000, pingEveryMs: 3000, silenceMs: 8000 };

const view = (version: number, name = `Sexta ${version}`): RoomView => ({
  version,
  code: "K7P4",
  name,
  you: "a",
  hostId: "a",
  phase: "lobby",
  players: [{ id: "a", name: "Ana" }],
  round: 0,
  palifico: false,
  diceCount: 5,
  roll: null,
  sittingOut: false,
  everyoneShook: false,
  waiting: false,
  challenge: null,
  canCorrect: false,
  winner: null,
});

class FakeStream extends EventTarget {
  url: string;
  closed = false;
  constructor(url: string) {
    super();
    this.url = url;
  }
  close() {
    this.closed = true;
  }
  emit<Name extends keyof RoomEvents>(name: Name, data: RoomEvents[Name]) {
    this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) }));
  }
  /** What the server sends first. */
  greet(version: number) {
    this.emit("hello", TIMES);
    this.emit("room", view(version));
  }
  fail() {
    this.dispatchEvent(new Event("error"));
  }
}

interface Request {
  path: string;
  body: unknown;
  signal: AbortSignal;
  answer: (status: number, body?: unknown) => void;
  lose: () => void;
}

class FakePage extends EventTarget {
  visibilityState = "visible";
}

function setUp() {
  const streams: FakeStream[] = [];
  const requests: Request[] = [];
  const states: RoomState[] = [];
  const document = new FakePage();
  const window = new EventTarget();
  const listeners = { count: 0 };
  for (const target of [document, window]) {
    const add = target.addEventListener.bind(target);
    const remove = target.removeEventListener.bind(target);
    target.addEventListener = (...args: Parameters<typeof add>) => {
      listeners.count += 1;
      add(...args);
    };
    target.removeEventListener = (...args: Parameters<typeof remove>) => {
      listeners.count -= 1;
      remove(...args);
    };
  }
  const device: Device = {
    openEvents: (url) => {
      const stream = new FakeStream(url);
      streams.push(stream);
      return stream;
    },
    fetch: (url, init) =>
      new Promise((resolve, reject) => {
        const signal = init.signal!;
        signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        requests.push({
          path: url,
          body: init.body && JSON.parse(init.body as string),
          signal,
          answer: (status, body) => resolve(new Response(body === undefined ? null : JSON.stringify(body), { status })),
          lose: () => reject(new TypeError("Failed to fetch")),
        });
      }),
    document,
    window,
  };
  const connection = new RoomConnection("K7P4", (state) => states.push(state), device);
  connection.start();
  return {
    connection,
    streams,
    requests,
    states,
    listeners,
    /** The newest connection. */
    stream: () => streams.at(-1)!,
    open: () => streams.filter((stream) => !stream.closed),
    pings: () => requests.filter(({ path }) => path.endsWith("/ping")).length,
    state: () => states.at(-1)!,
    show: (visibility: "visible" | "hidden") => {
      document.visibilityState = visibility;
      document.dispatchEvent(new Event("visibilitychange"));
    },
    emit: (type: string, more?: object) => window.dispatchEvent(Object.assign(new Event(type), more)),
  };
}

/** Lets promises already settled run their course. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe("room connection", () => {
  let room: ReturnType<typeof setUp>;
  beforeEach(() => {
    mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
    room = setUp();
  });
  afterEach(() => {
    room.connection.close();
    mock.timers.reset();
  });

  test("starts connecting, says it is here and is live with the first view", () => {
    assert.deepEqual(room.state(), { view: null, status: "connecting", closed: null });
    assert.equal(room.stream().url, "/api/rooms/K7P4/events");
    assert.equal(room.pings(), 1);
    room.stream().greet(3);
    assert.equal(room.state().status, "live");
    assert.equal(room.state().view?.version, 3);
  });

  test("ignores a view that is not newer than the one it has", () => {
    room.stream().greet(5);
    const reports = room.states.length;
    room.stream().emit("room", view(5, "Outra"));
    room.stream().emit("room", view(4));
    assert.equal(room.states.length, reports);
    room.stream().emit("room", view(6));
    assert.equal(room.state().view?.name, "Sexta 6");
  });

  test("says it is here as often as the server asks", () => {
    room.stream().greet(1);
    mock.timers.tick(TIMES.pingEveryMs - 1);
    assert.equal(room.pings(), 1);
    mock.timers.tick(1);
    assert.equal(room.pings(), 2);
  });

  test("swaps connections, closing the old one only when the new one brings a view", () => {
    const first = room.stream();
    first.greet(1);
    mock.timers.tick(TIMES.replaceAfterMs / 2);
    first.emit("alive", {});
    mock.timers.tick(TIMES.replaceAfterMs / 2);
    assert.equal(room.streams.length, 2);
    const second = room.stream();
    second.emit("hello", TIMES);
    assert.equal(first.closed, false);
    first.emit("room", view(2)); // the old one still counts
    assert.equal(room.state().view?.version, 2);
    second.emit("room", view(2));
    assert.deepEqual(room.open(), [second]);
    assert.equal(room.state().status, "live");
    second.emit("room", view(3));
    assert.equal(room.state().view?.version, 3);
  });

  test("keeps the old connection when the new one fails, and tries the swap again", () => {
    const first = room.stream();
    first.greet(1);
    mock.timers.tick(TIMES.replaceAfterMs / 2);
    first.emit("alive", {});
    mock.timers.tick(TIMES.replaceAfterMs / 2);
    room.stream().fail();
    assert.equal(first.closed, false);
    assert.equal(room.state().status, "live");
    mock.timers.tick(1000);
    assert.equal(room.streams.length, 3);
    room.stream().greet(1);
    assert.equal(first.closed, true);
    assert.equal(room.open().length, 1);
  });

  test("does not claim to be live when the old connection ends before the new one brings a view", () => {
    const first = room.stream();
    first.greet(1);
    mock.timers.tick(TIMES.replaceAfterMs / 2);
    first.emit("alive", {});
    mock.timers.tick(TIMES.replaceAfterMs / 2);
    first.fail();
    assert.equal(room.state().status, "connecting");
    assert.equal(room.streams.length, 2);
    room.stream().greet(2);
    assert.equal(room.state().status, "live");
  });

  test("waits longer after each failure in a row, up to 8 seconds", () => {
    for (const wait of [1000, 2000, 4000, 8000, 8000]) {
      const count = room.streams.length;
      room.stream().fail();
      assert.equal(room.state().status, "lost");
      assert.equal(room.stream().closed, true);
      mock.timers.tick(wait - 1);
      assert.equal(room.streams.length, count, `before ${wait} ms`);
      mock.timers.tick(1);
      assert.equal(room.streams.length, count + 1, `after ${wait} ms`);
    }
    room.stream().greet(1);
    room.stream().fail();
    const count = room.streams.length;
    mock.timers.tick(1000); // a view starts the waits over
    assert.equal(room.streams.length, count + 1);
  });

  test("opens another connection after too long a silence", () => {
    const first = room.stream();
    first.greet(1);
    mock.timers.tick(TIMES.silenceMs - 1);
    first.emit("alive", {});
    mock.timers.tick(TIMES.silenceMs - 1);
    assert.equal(first.closed, false);
    // The scheduled swap came in between, and got no answer either.
    mock.timers.tick(1);
    assert.equal(first.closed, true);
    assert.equal(room.state().status, "lost");
    assert.equal(room.open().length, 1);
    room.stream().greet(2);
    assert.equal(room.state().status, "live");
  });

  test("a connection that never says anything is given up on", () => {
    const first = room.stream();
    mock.timers.tick(40_000);
    assert.equal(first.closed, true);
    assert.equal(room.open().length, 1);
    assert.notEqual(room.stream(), first);
  });

  test("stops for good when there is nothing to connect to", () => {
    room.stream().emit("closed", { error: "not-in-room" });
    assert.deepEqual(room.state(), { view: null, status: "lost", closed: "not-in-room" });
    assert.equal(room.open().length, 0);
    assert.equal(room.listeners.count, 0);
    room.stream().fail();
    room.show("visible");
    mock.timers.tick(60_000);
    assert.equal(room.streams.length, 1);
    assert.equal(room.pings(), 1);
  });

  test("a signal answered with no place in the room also stops it", async () => {
    room.requests[0].answer(404, { error: "room-not-found" });
    await settle();
    assert.equal(room.state().closed, "room-not-found");
    assert.equal(room.open().length, 0);
  });

  test("a signal that fails changes nothing", async () => {
    room.stream().greet(1);
    room.requests[0].lose();
    await settle();
    assert.equal(room.state().status, "live");
    assert.equal(room.open().length, 1);
  });

  for (const [name, wake] of [
    ["coming back to the screen", () => room.show("visible")],
    ["a page shown again", () => room.emit("pageshow", { persisted: true })],
    ["the network coming back", () => room.emit("online")],
  ] as const) {
    test(`${name} sends the signal and opens a connection at once`, () => {
      const first = room.stream();
      first.greet(1);
      wake();
      assert.equal(room.pings(), 2);
      assert.equal(room.streams.length, 2);
      assert.equal(first.closed, false); // until the new one answers
      wake();
      assert.equal(room.open().length, 2); // never more than two
      room.stream().greet(2);
      assert.deepEqual(room.open(), [room.stream()]);
    });
  }

  test("a page shown for the first time does not reconnect", () => {
    room.emit("pageshow", { persisted: false });
    assert.equal(room.streams.length, 1);
  });

  test("out of sight it does not insist, and tries on the way back", () => {
    room.stream().greet(1);
    room.show("hidden");
    room.stream().fail();
    mock.timers.tick(60_000);
    assert.equal(room.streams.length, 1);
    room.show("visible");
    assert.equal(room.streams.length, 2);
  });

  test("a retry already waiting is dropped when the page is hidden", () => {
    room.stream().fail();
    room.show("hidden");
    mock.timers.tick(60_000);
    assert.equal(room.streams.length, 1);
  });

  test("without network it says so at once, and recovers when it is back", () => {
    room.stream().greet(1);
    room.emit("offline");
    assert.equal(room.state().status, "lost");
    assert.equal(room.state().view?.version, 1);
    assert.equal(room.open().length, 0);
    room.emit("online");
    room.stream().greet(2);
    assert.equal(room.state().status, "live");
  });

  test("tells it is here again as soon as it recovers", () => {
    room.stream().greet(1);
    room.stream().fail();
    mock.timers.tick(1000);
    const pings = room.pings();
    room.stream().greet(1);
    assert.equal(room.pings(), pings + 1);
  });

  test("a page that is left closes its connection, and opens one when shown again", () => {
    room.stream().greet(1);
    room.emit("pagehide", { persisted: true });
    assert.equal(room.open().length, 0);
    const pings = room.pings();
    mock.timers.tick(60_000);
    assert.equal(room.streams.length, 1);
    assert.equal(room.pings(), pings);
    room.emit("pageshow", { persisted: true });
    assert.equal(room.open().length, 1);
    assert.equal(room.pings(), pings + 1);
  });

  test("a tap that fails after the page was left opens nothing", async () => {
    room.stream().greet(1);
    const sent = room.connection.send({ type: "start" });
    room.emit("pagehide", { persisted: true });
    room.requests.at(-1)!.lose();
    assert.equal(await sent, "unavailable");
    assert.equal(room.open().length, 0);
    room.emit("pageshow", { persisted: true });
    assert.equal(room.open().length, 1);
  });

  test("a tap is one request, and its answer is shown at once", async () => {
    room.stream().greet(1);
    const sent = room.connection.send({ type: "start" });
    const request = room.requests.at(-1)!;
    assert.equal(request.path, "/api/rooms/K7P4/actions");
    assert.deepEqual(request.body, { type: "start" });
    request.answer(200, { view: view(2) });
    assert.equal(await sent, null);
    assert.equal(room.state().view?.name, "Sexta 2");
    room.stream().emit("room", view(2, "Outra"));
    assert.equal(room.state().view?.name, "Sexta 2");
  });

  test("a late answer does not take the view back", async () => {
    room.stream().greet(1);
    const sent = room.connection.send({ type: "start" });
    room.stream().emit("room", view(3));
    room.requests.at(-1)!.answer(200, { view: view(2) });
    await sent;
    assert.equal(room.state().view?.version, 3);
  });

  for (const [name, fail] of [
    ["without an answer", (request: Request) => request.lose()],
    ["answered as unavailable", (request: Request) => request.answer(503, { error: "unavailable" })],
    ["answered with something else", (request: Request) => request.answer(500, "server error")],
    ["answered by the host of the site", (request: Request) => request.answer(429, { error: { code: "429" } })],
    ["that takes too long", () => mock.timers.tick(POST_TIMEOUT_MS)],
  ] as const) {
    test(`a tap ${name} is not repeated, and another connection is opened`, async () => {
      room.stream().emit("hello", { ...TIMES, silenceMs: 60_000 });
      room.stream().emit("room", view(1));
      const sent = room.connection.send({ type: "start" });
      fail(room.requests.at(-1)!);
      assert.equal(await sent, "unavailable");
      assert.equal(room.requests.filter(({ path }) => path.endsWith("/actions")).length, 1);
      assert.equal(room.streams.length, 2);
      assert.equal(room.open().length, 2); // the old one stays meanwhile
      room.stream().greet(2);
      assert.equal(room.state().view?.version, 2);
      assert.equal(room.open().length, 1);
    });
  }

  test("a tap the room was too busy for is reported, with the connection left alone", async () => {
    room.stream().greet(1);
    const sent = room.connection.send({ type: "start" });
    room.requests.at(-1)!.answer(503, { error: "busy" });
    assert.equal(await sent, "busy");
    assert.equal(room.streams.length, 1);
  });

  test("a tap answered with no place in the room stops it", async () => {
    room.stream().greet(1);
    const sent = room.connection.send({ type: "start" });
    room.requests.at(-1)!.answer(403, { error: "not-in-room" });
    assert.equal(await sent, "not-in-room");
    assert.equal(room.state().closed, "not-in-room");
    assert.equal(room.open().length, 0);
    assert.equal(await room.connection.send({ type: "start" }), "not-in-room");
  });

  test("out of sight when it is time to swap, it waits for the way back", () => {
    const first = room.stream();
    first.greet(1);
    room.show("hidden");
    mock.timers.tick(TIMES.replaceAfterMs / 2);
    first.emit("alive", {});
    mock.timers.tick(TIMES.replaceAfterMs / 2);
    assert.equal(room.streams.length, 1);
    room.show("visible");
    assert.equal(room.streams.length, 2);
  });

  test("closing leaves no connection, timer or listener behind", async () => {
    room.stream().greet(1);
    mock.timers.tick(TIMES.silenceMs - 1);
    room.emit("online"); // two connections open
    room.connection.close();
    assert.equal(room.open().length, 0);
    assert.equal(room.listeners.count, 0);
    const [streams, requests, reports] = [room.streams.length, room.requests.length, room.states.length];
    room.stream().greet(9);
    room.stream().fail();
    mock.timers.tick(600_000);
    await settle();
    assert.deepEqual([room.streams.length, room.requests.length, room.states.length], [streams, requests, reports]);
    assert.equal(await room.connection.send({ type: "start" }), "unavailable");
  });
});
