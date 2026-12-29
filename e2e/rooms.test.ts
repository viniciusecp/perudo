// The rooms on the server, by HTTP and without a browser: two production servers
// over one Redis, as two instances on Vercel. Needs `npm run redis` and Docker.

import assert from "node:assert/strict";
import { execFile, type ChildProcess } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { after, before, describe, test } from "node:test";
import { promisify } from "node:util";
import { createClient } from "redis";
import { startNext } from "./helpers.ts";

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";

interface View {
  version: number;
  code: string;
  you: string;
  hostId: string;
  phase: string;
  players: { id: string; name: string; away?: boolean; state?: string }[];
  roll: { faces: number[]; spins: number[] } | null;
  everyoneShook: boolean;
}

interface Server {
  url: string;
  next: ChildProcess;
}

/** Everything the servers sent, except the cookie itself, and everything they printed. */
const sent: string[] = [];
const printed: string[] = [];
const keys = new Set<string>();
const servers: Server[] = [];
const streams: Stream[] = [];
const prefix = `e2e-${randomBytes(6).toString("hex")}`;

async function start(env: Record<string, string>): Promise<Server> {
  const { next, port } = await startNext({
    REDIS_URL,
    PERUDO_KEY_PREFIX: prefix,
    PERUDO_CONNECTION_MS: "60000",
    PERUDO_AWAY_MS: "60000",
    PERUDO_ROOM_TTL_MS: "60000",
    ...env,
  });
  for (const output of [next.stdout, next.stderr]) output!.on("data", (chunk: Buffer) => printed.push(String(chunk)));
  const server = { url: `http://localhost:${port}`, next };
  servers.push(server);
  return server;
}

/** A live connection, read as it arrives. */
class Stream {
  events: { name: string; data: unknown }[] = [];
  raw = "";
  /** How long the server kept it open; null while it is. */
  lasted: number | null = null;
  status = 0;
  headers = new Headers();
  private readonly abort = new AbortController();

  static async open(server: Server, path: string, headers: Record<string, string>): Promise<Stream> {
    const stream = new Stream();
    const started = Date.now();
    const response = await fetch(server.url + path, { headers, signal: stream.abort.signal });
    stream.status = response.status;
    stream.headers = response.headers;
    streams.push(stream);
    void stream.read(response, started);
    return stream;
  }

  private async read(response: Response, started: number) {
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      const reader = response.body!.getReader();
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        const chunk = part.value;
        const text = decoder.decode(chunk, { stream: true });
        this.raw += text;
        sent.push(text);
        buffer += text;
        for (let end = buffer.indexOf("\n\n"); end >= 0; end = buffer.indexOf("\n\n")) {
          const block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const name = /^event: (.*)$/m.exec(block)?.[1];
          if (name) this.events.push({ name, data: JSON.parse(/^data: (.*)$/m.exec(block)![1]) });
        }
      }
      this.lasted = Date.now() - started;
    } catch {
      // Closed from this side.
    }
  }

  get views(): View[] {
    return this.events.filter((event) => event.name === "room").map((event) => event.data as View);
  }

  get view(): View | undefined {
    return this.views.at(-1);
  }

  close() {
    this.abort.abort();
  }
}

/** One person: keeps the cookie the server gave. */
class Phone {
  cookie = "";

  private headers(): Record<string, string> {
    return this.cookie ? { cookie: this.cookie } : {};
  }

  async post(server: Server, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(server.url + path, {
      method: "POST",
      headers: { "content-type": "application/json", ...this.headers(), ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) {
      this.cookie = setCookie.split(";")[0];
      keys.add(this.cookie.split("=")[1]);
    }
    const text = await response.text();
    sent.push(text, JSON.stringify([...response.headers].filter(([name]) => name !== "set-cookie")));
    const answer = (text ? JSON.parse(text) : {}) as { view?: View; error?: string };
    return { status: response.status, setCookie, ...answer };
  }

  async create(server: Server, playerName = "Ana"): Promise<View> {
    const answer = await this.post(server, "/api/rooms", { roomName: "Mesa", playerName });
    assert.equal(answer.status, 200);
    return answer.view!;
  }

  async join(server: Server, code: string, playerName: string): Promise<View> {
    const answer = await this.post(server, `/api/rooms/${code}/join`, { playerName });
    assert.equal(answer.status, 200, answer.error);
    return answer.view!;
  }

  act(server: Server, code: string, action: { type: string } & Record<string, unknown>) {
    return this.post(server, `/api/rooms/${code}/actions`, action);
  }

  /** The host changes the order of the table. */
  reorder(server: Server, code: string, order: string[]) {
    return this.act(server, code, { type: "reorder", order });
  }

  /** A tap that changes nothing in the match: it only says who is there. */
  tap(server: Server, code: string) {
    return this.reorder(server, code, []);
  }

  ping(server: Server, code: string) {
    return this.post(server, `/api/rooms/${code}/ping`);
  }

  events(server: Server, code: string) {
    return Stream.open(server, `/api/rooms/${code}/events`, this.headers());
  }
}

async function until(what: string, condition: () => boolean | Promise<boolean>, ms = 5000) {
  const limit = Date.now() + ms;
  while (!(await condition())) {
    if (Date.now() > limit) assert.fail(`timed out waiting for ${what}`);
    await sleep(20);
  }
}

/** Says "I'm here" for `ms`, as a phone on the page does. */
async function stay(phones: Phone[], server: Server, code: string, ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    for (const phone of phones) assert.equal((await phone.ping(server, code)).status, 204);
    await sleep(150);
  }
}

const away = (view: View | undefined) => view!.players.filter((player) => player.away).map((player) => player.name);

const names = (view: View | undefined) => view!.players.map((player) => player.name).join();
const ids = (view: View) => view.players.map((player) => player.id);

const redis = createClient({ url: REDIS_URL });
redis.on("error", () => {});

async function subscribers(code: string): Promise<number> {
  const channel = `${prefix}:changed:${code}`;
  return Number((await redis.pubSubNumSub(channel))[channel]);
}

let a: Server;
let b: Server;

describe("rooms", () => {
  before(async () => {
    await redis.connect().catch(() => assert.fail(`no Redis at ${REDIS_URL}: run "npm run redis"`));
    [a, b] = await Promise.all([start({ PERUDO_AWAY_MS: "1500" }), start({ PERUDO_AWAY_MS: "1500" })]);
  });

  after(async () => {
    for (const stream of streams) stream.close();
    for (const { next } of servers) next.kill();
    if (!redis.isReady) return;
    for await (const found of redis.scanIterator({ MATCH: `${prefix}:*` })) if (found.length) await redis.del(found);
    redis.destroy();
  });

  test("a change made on one server reaches the connections on the other", async () => {
    const ana = new Phone();
    const bia = new Phone();
    const { code } = await ana.create(a);
    const onB = await ana.events(b, code);
    assert.equal(onB.status, 200);
    assert.equal(onB.headers.get("content-type"), "text/event-stream; charset=utf-8");
    assert.equal(onB.headers.get("cache-control"), "no-cache, no-transform");
    assert.equal(onB.headers.get("x-accel-buffering"), "no");
    await until("the first view", () => !!onB.view);
    assert.deepEqual(onB.events.slice(0, 2).map((event) => event.name), ["hello", "room"]);
    assert.deepEqual(onB.events[0].data, { replaceAfterMs: 60000, pingEveryMs: 375, silenceMs: 1000 });

    // A join on A arrives on B, and a tap on B arrives on A.
    const table = ids(await bia.join(a, code.toLowerCase(), "  Bia  "));
    await until("Bia on B", () => names(onB.view) === "Ana,Bia");
    const onA = await bia.events(a, code);
    await until("Bia's view on A", () => !!onA.view);
    assert.equal(names((await ana.reorder(a, code, table.toReversed())).view), "Bia,Ana");
    await until("A's tap on B", () => names(onB.view) === "Bia,Ana");
    assert.equal(names((await ana.reorder(b, code, table)).view), "Ana,Bia");
    await until("B's tap on A", () => names(onA.view) === "Ana,Bia");
    await until("alive", () => onA.events.some((event) => event.name === "alive"));
  });

  test("20 people shake at once, split between the servers: every shake is kept", async () => {
    for (let time = 1; time <= 3; time++) {
      const phones = Array.from({ length: 20 }, () => new Phone());
      const [ana, bia] = phones;
      const { code } = await ana.create(a);
      // All coming in at once, too.
      await Promise.all(phones.slice(1).map((phone, index) => phone.join(index % 2 ? a : b, code, `Pessoa ${index}`)));
      const base = (await ana.act(a, code, { type: "start" })).view!;
      assert.deepEqual([base.phase, base.players.length], ["round", 20]);
      const [host, guest] = await Promise.all([ana.events(a, code), bia.events(b, code)]);
      const answers = await Promise.all(
        phones.map((phone, index) => phone.act(index % 2 ? b : a, code, { type: "shake", round: 1 })),
      );
      assert.deepEqual(answers.map((answer) => answer.status), Array(20).fill(200), `time ${time}`);
      await until("all shakes on both", () => [host, guest].every((stream) => stream.view?.everyoneShook));
      // The host is told of each one, so none was saved over another.
      assert.equal(host.view!.version, base.version + 20);
      assert.ok(host.view!.players.every((player) => player.state === "shaken"));
      // The dice of each one stay as they fell, whatever is tapped again.
      for (const [index, phone] of phones.entries()) {
        const { roll } = answers[index].view!;
        assert.ok(roll!.faces.length === 5 && roll!.faces.every((face) => face >= 1 && face <= 6));
        assert.deepEqual((await phone.act(a, code, { type: "shake", round: 1 })).view!.roll, roll);
      }
      assert.equal(new Set(answers.map((answer) => JSON.stringify(answer.view!.roll))).size, 20);
      // Nobody else's dice go out, not even to the host.
      const count = (text: string) => text.split('"faces"').length - 1;
      for (const stream of [host, guest]) {
        const own = JSON.stringify(stream.view!.roll);
        assert.equal(count(stream.raw), stream.raw.split(own).length - 1);
      }
      for (const stream of [host, guest]) stream.close();
    }
  });

  test("nothing is lost between subscribing and reading, and a connection never goes back", async () => {
    const [ana, bia] = [new Phone(), new Phone()];
    const { code } = await ana.create(a);
    const table = ids(await bia.join(a, code, "Bia"));
    const opened: Promise<Stream>[] = [];
    const taps: Promise<unknown>[] = [];
    for (let index = 0; index < 30; index++) {
      opened.push(ana.events(index % 2 ? a : b, code));
      taps.push(ana.reorder(index % 3 ? a : b, code, index % 2 ? table : table.toReversed()));
      await sleep(5);
    }
    await Promise.all(taps);
    const all = await Promise.all(opened);
    const last = (await ana.reorder(a, code, table)).view!;
    await until("the last tap on all 30", () => all.every((stream) => stream.view?.version === last.version));
    for (const stream of all) {
      const versions = stream.views.map((view) => view.version);
      assert.ok(versions.every((version, index) => !index || version > versions[index - 1]), versions.join());
      stream.close();
    }
  });

  test("who stops saying 'I'm here' is away, for the host only, until coming back", async () => {
    const [ana, bia, caio] = [new Phone(), new Phone(), new Phone()];
    const { code } = await ana.create(a);
    await bia.join(b, code, "Bia");
    await caio.join(a, code, "Caio");
    const host = await ana.events(a, code);
    const guest = await caio.events(b, code);

    await stay([ana, caio], b, code, 2200);
    await until("Bia away", () => away(host.view).join() === "Bia");
    assert.ok(guest.view!.players.every((player) => !("away" in player)));

    assert.equal((await bia.ping(a, code)).status, 204);
    await until("Bia back", () => away(host.view).length === 0);

    // Everyone drops together: the first one back marks no one.
    const before = host.view!.version;
    await sleep(2200);
    await stay([ana], a, code, 300);
    await sleep(100);
    assert.equal(host.view!.version, before);
    // Caio returns within the new minute; Bia does not, and only Bia is marked.
    await stay([ana, caio], b, code, 2200);
    await until("only Bia away", () => away(host.view).join() === "Bia");

    // A tap also brings back.
    assert.equal((await bia.tap(b, code)).status, 200);
    await until("Bia back by tapping", () => away(host.view).length === 0);
  });

  /** Ana, the host, with Bia and Caio, and the host's view of them. */
  async function three() {
    const [ana, bia, caio] = [new Phone(), new Phone(), new Phone()];
    const { code } = await ana.create(a);
    await bia.join(b, code, "Bia");
    await caio.join(a, code, "Caio");
    const host = await ana.events(a, code);
    await until("the host's view", () => !!host.view);
    return { ana, bia, caio, code, host };
  }

  test("back after everyone dropped, someone already away gives the others a new minute", async () => {
    const { ana, bia, caio, code, host } = await three();
    await stay([ana, caio], b, code, 2200);
    await until("Bia away", () => away(host.view).join() === "Bia");

    await sleep(2200);
    assert.equal((await bia.ping(a, code)).status, 204);
    await until("Bia back", () => !away(host.view).includes("Bia"));
    await stay([bia], a, code, 300);
    await sleep(100);
    assert.deepEqual(away(host.view), []);
    // A new minute, not forever. Ana goes too, so Bia is the host and the one who is told.
    const next = await bia.events(b, code);
    await stay([bia], b, code, 2200);
    await until("the silent ones away", () => away(next.view).join() === "Ana,Caio");
    assert.equal(next.view!.hostId, next.view!.you);
    assert.deepEqual(away(host.view), []);
  });

  test("after everyone dropped, a first tap or rejoin gives the others a new minute", async () => {
    const tapping = await three();
    const rejoining = await three();
    await sleep(2200);
    assert.equal((await tapping.ana.tap(a, tapping.code)).status, 200);
    await rejoining.ana.join(b, rejoining.code, "Ana");
    await Promise.all([tapping, rejoining].map(({ ana, code }) => stay([ana], b, code, 300)));
    await sleep(100);
    // Together, so that a failure shows which of the two marked the others.
    assert.deepEqual(
      { tap: away(tapping.host.view), rejoin: away(rejoining.host.view) },
      { tap: [], rejoin: [] },
    );
    await Promise.all([tapping, rejoining].map(({ ana, code }) => stay([ana], a, code, 2200)));
    for (const { host } of [tapping, rejoining]) {
      await until("the silent ones away", () => away(host.view).join() === "Bia,Caio");
    }
  });

  test("everyone dropped, but not at the same instant: the first back still marks no one", async () => {
    const pinging = await three();
    const tapping = await three();
    const both = [pinging, tapping];
    for (const { ana, code } of both) await ana.ping(a, code);
    await sleep(350);
    for (const { bia, caio, code } of both) await stay([bia, caio], a, code, 1);
    // Ana was silent for too long; the others not yet, but for longer than they would be if connected.
    await sleep(1050);
    await pinging.ana.ping(b, pinging.code);
    await tapping.ana.tap(b, tapping.code);
    await Promise.all(both.map(({ ana, code }) => stay([ana], b, code, 700)));
    assert.deepEqual(both.map(({ host }) => away(host.view)), [[], []]);
  });

  test("while someone is there, a return gives the silent ones no new minute", async () => {
    const { ana, bia, caio, code, host } = await three();
    await stay([ana, caio], b, code, 2200);
    await until("Bia away", () => away(host.view).join() === "Bia");

    // Caio goes silent and Bia returns before Caio's minute is over.
    await stay([ana], a, code, 1100);
    assert.equal((await bia.ping(b, code)).status, 204);
    await until("Bia back", () => away(host.view).length === 0);
    // Past Caio's minute, but well inside one counted from Bia's return.
    await stay([ana], b, code, 700);
    await until("Caio away", () => away(host.view).join() === "Caio", 300);
  });

  test("a room is deleted after its time without taps; presence does not renew it", async () => {
    const c = await start({ PERUDO_AWAY_MS: "800", PERUDO_ROOM_TTL_MS: "6000" });
    const [ana, bia] = [new Phone(), new Phone()];
    const { code } = await ana.create(c);
    await bia.join(c, code, "Bia");
    const room = `${prefix}:room:${code}`;
    const seen = `${prefix}:seen:${code}`;
    const host = await ana.events(c, code);

    await stay([ana], c, code, 1500);
    await until("Bia away", () => away(host.view).join() === "Bia");
    assert.equal((await bia.ping(c, code)).status, 204);
    await until("Bia back", () => away(host.view).length === 0);
    // Signals, a mark of away and a return later, both keys have only what was left.
    for (const key of [room, seen]) assert.ok((await redis.pTTL(key)) <= 4600, key);

    assert.equal((await ana.tap(c, code)).status, 200);
    for (const key of [room, seen]) assert.ok((await redis.pTTL(key)) > 5500, key);

    const tapped = Date.now();
    await until("closed", () => host.lasted !== null, 9000);
    const took = Date.now() - tapped;
    assert.ok(took > 5500 && took < 8000, `closed after ${took} ms`);
    assert.deepEqual(host.events.at(-1), { name: "closed", data: { error: "room-not-found" } });
    assert.equal(await redis.exists([room, seen]), 0);

    for (const answer of [await ana.ping(c, code), await ana.tap(c, code), await bia.post(c, `/api/rooms/${code}/join`, { playerName: "Bia" })]) {
      assert.deepEqual([answer.status, answer.error], [404, "room-not-found"]);
    }
    const late = await ana.events(c, code);
    await until("closed at once", () => late.lasted !== null);
    assert.deepEqual(late.events, [{ name: "closed", data: { error: "room-not-found" } }]);
    c.next.kill();
  });

  test("the server ends a connection on time, and lets go of Redis when a phone leaves", async () => {
    const d = await start({ PERUDO_CONNECTION_MS: "2000" });
    const ana = new Phone();
    const { code } = await ana.create(d);
    const ended = await ana.events(d, code);
    await until("subscribed", async () => (await subscribers(code)) === 1);
    await until("the end", () => ended.lasted !== null);
    assert.ok(ended.lasted! >= 2100 && ended.lasted! < 3500, `lasted ${ended.lasted} ms`);
    assert.deepEqual(ended.events[0].data, { replaceAfterMs: 2000, pingEveryMs: 15000, silenceMs: 40000 });
    await until("let go after the end", async () => (await subscribers(code)) === 0);
    d.next.kill();

    // One subscription per server, whatever the number of connections.
    const open = await Promise.all([ana.events(a, code), ana.events(a, code), ana.events(b, code)]);
    await until("all connected", () => open.every((stream) => !!stream.view));
    assert.equal(await subscribers(code), 2);
    open[0].close();
    await sleep(200);
    assert.equal(await subscribers(code), 2);
    open[1].close();
    open[2].close();
    await until("let go after leaving", async () => (await subscribers(code)) === 0);
  });

  test("the cookie, strangers and requests that make no sense", async () => {
    const [ana, bia, stranger] = [new Phone(), new Phone(), new Phone()];
    const created = await ana.post(a, "/api/rooms", { roomName: " Mesa ", playerName: "Ana" });
    const code = created.view!.code;
    assert.match(code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
    const [pair, ...attributes] = created.setCookie!.split("; ");
    assert.match(pair, /^perudo-key=[A-Za-z0-9_-]{43}$/);
    assert.deepEqual(attributes, ["Path=/", "Max-Age=2592000", "HttpOnly", "SameSite=Lax"]);
    const https = await new Phone().post(a, "/api/rooms", { roomName: "Mesa", playerName: "Ana" }, { "x-forwarded-proto": "https" });
    assert.match(https.setCookie!, /; Secure$/);

    // The same phone gets its own seat back, and keeps its key in another room.
    const first = (await bia.join(a, code, "Bia")).you;
    const cookie = bia.cookie;
    const again = await bia.join(b, code, "Outro nome");
    assert.equal(again.you, first);
    assert.deepEqual(again.players.map((player) => player.name), ["Ana", "Bia"]);
    await bia.create(b, "Bia");
    assert.equal(bia.cookie, cookie);

    const refused = async (status: number, error: string, request: Promise<{ status: number; error?: string }>) => {
      const answer = await request;
      assert.deepEqual([answer.status, answer.error], [status, error]);
    };
    await refused(409, "name-taken", stranger.post(a, `/api/rooms/${code}/join`, { playerName: " aNA " }));

    // Someone with no key, and then someone with a key but no place.
    for (const who of ["no key", "no place"]) {
      if (who === "no place") await stranger.create(a, "Zeca");
      await refused(403, "not-in-room", stranger.tap(a, code));
      await refused(403, "not-in-room", stranger.ping(b, code));
      const stream = await stranger.events(b, code);
      await until("closed", () => stream.lasted !== null);
      assert.equal(stream.status, 200);
      assert.deepEqual(stream.events, [{ name: "closed", data: { error: "not-in-room" } }], who);
    }

    for (const body of ["{broken", "[1]", "null", "", { roomName: "Mesa" }, { roomName: "   ", playerName: "Ana" }]) {
      await refused(400, "invalid", stranger.post(a, "/api/rooms", body));
    }
    await refused(400, "invalid", stranger.post(a, "/api/rooms", { roomName: "x".repeat(25), playerName: "Ana" }));
    await refused(400, "invalid", stranger.post(a, "/api/rooms", { roomName: "Mesa", playerName: "x".repeat(13) }));
    await refused(400, "invalid", stranger.post(a, "/api/rooms", { roomName: "Mesa", playerName: 7 }));
    await refused(400, "invalid", stranger.post(a, "/api/rooms", { roomName: "Mesa", playerName: "Ana", x: "x".repeat(5000) }));
    await refused(400, "invalid", stranger.post(a, `/api/rooms/${code}/join`, "{broken"));
    await refused(400, "invalid", stranger.post(a, `/api/rooms/${code}/join`, { playerName: "a\ud800" }));
    await refused(400, "invalid", ana.post(a, `/api/rooms/${code}/actions`, { type: "shake" }));
    await refused(400, "invalid", ana.post(a, `/api/rooms/${code}/actions`));

    // A form on another site can send this, without the cookie: a new key would cost Ana her place.
    for (const [path, body] of [
      ["/api/key", {}],
      ["/api/rooms", { roomName: "Mesa", playerName: "Ana" }],
      [`/api/rooms/${code}/join`, { playerName: "Zeca" }],
    ] as const) {
      for (const type of ["text/plain", "multipart/form-data; boundary=x", "application/x-www-form-urlencoded"]) {
        const forged = await new Phone().post(a, path, body, { "content-type": type });
        assert.deepEqual([forged.status, forged.error, forged.setCookie], [400, "invalid", null]);
      }
    }

    for (const unknown of ["ZZZZZ", "A:B*", "0000"]) {
      await refused(404, "room-not-found", ana.tap(a, unknown));
      await refused(404, "room-not-found", ana.ping(a, unknown));
      await refused(404, "room-not-found", ana.post(a, `/api/rooms/${unknown}/join`, { playerName: "Ana" }));
    }
    const nowhere = await ana.events(a, "ZZZZZ");
    await until("closed", () => nowhere.lasted !== null);
    assert.deepEqual(nowhere.events, [{ name: "closed", data: { error: "room-not-found" } }]);

    assert.equal((await ana.ping(a, code.toLowerCase())).status, 204);
    assert.equal((await ana.tap(b, code.toLowerCase())).view!.code, code);

    const kept = await fetch(`${a.url}/api/keep-alive`);
    assert.deepEqual([kept.status, await kept.json()], [200, { ok: true }]);
    assert.ok(Number(await redis.get(`${prefix}:keep-alive`)) > Date.now() - 5000);
  });

  test("the key can come first, so that asking again for a place gets the same one", async () => {
    const [ana, bia] = [new Phone(), new Phone()];
    const { code } = await ana.create(a);
    const given = await bia.post(a, "/api/key", {});
    assert.equal(given.status, 204);
    assert.match(given.setCookie!, /^perudo-key=[A-Za-z0-9_-]{43}; .*HttpOnly/);
    assert.equal((await bia.post(b, "/api/key", {})).setCookie, null);
    // The first answer is lost: what is left is the key from before.
    const { cookie } = bia;
    const { you } = await bia.join(a, code, "Bia");
    bia.cookie = cookie;
    const again = await bia.join(b, code, "Bia");
    assert.deepEqual([again.you, names(again)], [you, "Ana,Bia"]);
  });

  test("leaving and being removed close the connection, and the place can be taken again", async () => {
    const { ana, bia, caio, code, host } = await three();
    const [biaSees, caioSees] = await Promise.all([bia.events(a, code), caio.events(b, code)]);
    const [, , caioId] = ids(host.view!);
    const left = await bia.act(b, code, { type: "leave" });
    assert.deepEqual([left.status, left.error], [403, "not-in-room"]);
    await ana.act(a, code, { type: "remove", playerId: caioId });
    await until("only Ana", () => names(host.view) === "Ana");
    for (const stream of [biaSees, caioSees]) {
      await until("closed", () => stream.lasted !== null);
      assert.deepEqual(stream.events.at(-1), { name: "closed", data: { error: "not-in-room" } });
    }
    await bia.join(a, code, "Bia");
    // The host leaves, and the next one runs the room.
    const next = await bia.events(b, code);
    await ana.act(a, code, { type: "leave" });
    await until("Bia is the host", () => next.view?.hostId === next.view?.you);
    // An empty room is over.
    await bia.act(a, code, { type: "leave" });
    const late = await caio.post(b, `/api/rooms/${code}/join`, { playerName: "Caio" });
    assert.deepEqual([late.status, late.error], [404, "room-not-found"]);
  });

  test("Redis away and back: a quick answer, no crash, and open connections catch up", async () => {
    const docker = async (...args: string[]) => (await promisify(execFile)("docker", args)).stdout.trim();
    // A Redis of this test's own, never the project's one.
    const name = `perudo-e2e-redis-${randomBytes(4).toString("hex")}`;
    const port = await freePort();
    await docker("run", "-d", "--name", name, "-p", `127.0.0.1:${port}:6379`, "redis:8-alpine", "redis-server", "--appendonly", "yes");
    const link = await proxyTo(port);
    try {
      await until("the own Redis", async () => (await docker("exec", name, "redis-cli", "ping").catch(() => "")) === "PONG", 20000);
      // E reaches Redis through a link that can be cut; F reaches it directly.
      const [e, f] = await Promise.all([
        start({ REDIS_URL: `redis://127.0.0.1:${link.port}` }),
        start({ REDIS_URL: `redis://127.0.0.1:${port}` }),
      ]);
      const [ana, bia] = [new Phone(), new Phone()];
      const { code } = await ana.create(f);
      const table = ids(await bia.join(f, code, "Bia"));
      const turned = table.toReversed();
      const open = await ana.events(e, code);
      await until("connected", () => !!open.view);

      const unavailable = async (server: Server) => {
        for (const request of [() => ana.tap(server, code), () => ana.ping(server, code), () => bia.post(server, `/api/rooms/${code}/join`, { playerName: "Bia" })]) {
          const started = Date.now();
          const answer = await request();
          const took = Date.now() - started;
          assert.ok(took < 7000, `answered after ${took} ms`);
          assert.deepEqual([answer.status, answer.error], [503, "unavailable"]);
        }
      };
      /** A connection opened meanwhile only asks to be tried again. */
      const retried = async (server: Server) => {
        const stream = await ana.events(server, code);
        await until("asked to retry", () => stream.lasted !== null, 8000);
        assert.equal(stream.raw, "retry: 2000\n\n");
      };
      const back = async (server: Server, order: string[]) => {
        await until("Redis back", async () => (await bia.ping(server, code)).status === 204, 10000);
        assert.deepEqual(ids((await ana.reorder(f, code, order)).view!), order);
      };

      // The link of one server falls: what the other one does in between is not lost.
      link.cut();
      await unavailable(e);
      await retried(e);
      assert.equal(names((await ana.reorder(f, code, turned)).view), "Bia,Ana");
      assert.equal(names(open.view), "Ana,Bia");
      link.restore();
      await until("the lost tap", () => names(open.view) === "Bia,Ana", 10000);

      // Redis stops answering without closing anything.
      await docker("pause", name);
      await unavailable(f);
      await docker("unpause", name);
      await back(f, table);
      await until("after the pause", () => names(open.view) === "Ana,Bia", 10000);

      // Redis stops and starts again.
      await docker("stop", name);
      await unavailable(e);
      await unavailable(f);
      await retried(e);
      for (const server of [e, f]) assert.equal(server.next.exitCode, null);
      assert.equal(open.lasted, null, "the open connection stays");
      await docker("start", name);
      await back(f, turned);
      await until("after the restart", () => names(open.view) === "Bia,Ana", 10000);
      e.next.kill();
      f.next.kill();
    } finally {
      link.close();
      await docker("rm", "-f", "-v", name);
    }
  });

  test("no key and no hash of one ever goes out, nor into the logs", () => {
    assert.ok(keys.size > 5 && sent.length > 100);
    const everything = [...sent, ...printed].join("\n");
    assert.doesNotMatch(everything, /keyHash/i);
    for (const key of keys) {
      assert.ok(!everything.includes(key), "a key");
      for (const encoding of ["base64url", "base64", "hex"] as const) {
        assert.ok(!everything.includes(createHash("sha256").update(key).digest(encoding)), "a hash");
      }
    }
  });
});

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

/** A way to a local port that can be cut and restored. */
async function proxyTo(target: number) {
  let open = true;
  const sockets = new Set<Socket>();
  const server = createServer((incoming) => {
    if (!open) return void incoming.destroy();
    const outgoing = connect(target, "127.0.0.1");
    for (const [from, to] of [[incoming, outgoing], [outgoing, incoming]]) {
      sockets.add(from);
      from.pipe(to);
      from.on("error", () => {});
      from.on("close", () => {
        sockets.delete(from);
        to.destroy();
      });
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const cut = () => {
    open = false;
    for (const socket of sockets) socket.destroy();
  };
  return {
    port: (server.address() as AddressInfo).port,
    cut,
    restore: () => {
      open = true;
    },
    close: () => {
      cut();
      server.close();
    },
  };
}
