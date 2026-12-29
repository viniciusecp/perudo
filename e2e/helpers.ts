// Runs the production build and plays it in Chrome (needs Google Chrome installed).

import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { connect, type AddressInfo, type Socket } from "node:net";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import type { RoomView } from "../lib/online/protocol.ts";
import type { TestSettings } from "../lib/online/server/config.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

export type Network = "ok" | "error" | "stuck";

/** The app behind a proxy that can fail like a bad network does. */
export interface TestApp {
  browser: Browser;
  url: string;
  setNetwork: (network: Network) => void;
  /** A server error for one address only; null for none. */
  breakPath: (path: string | null) => void;
  close: () => Promise<void>;
}

export async function startApp(): Promise<TestApp> {
  return serve([await startNext()]);
}

/** A request to /api/, as the proxy saw it. */
export interface ApiRequest {
  /** Who asked, from the `test-phone` cookie (see `newOnlinePhone`). */
  phone: string;
  method: string;
  path: string;
  /** Which of the servers it went to. */
  server: number;
  /** Still going on, as a live connection is. */
  open: boolean;
  /** How many live connections this phone had open when this one started, counting itself. */
  alongside: number;
  /** All the server has answered so far, as text. */
  received: string;
}

/** The online game on two servers over one Redis, as two instances on Vercel. */
export interface OnlineApp extends TestApp {
  /** What was asked of /api/, in order. */
  requests: readonly ApiRequest[];
  /** The live connections of a phone that are still open. */
  streams: (phone: string) => ApiRequest[];
  /** The next tap of this phone reaches the server, and the answer is cut on the way back. */
  loseAnswer: (phone: string) => void;
  /** Holds taps until this many have arrived, then lets them all through at once. */
  holdTaps: (count: number) => void;
  /** Nothing more reaches this phone on the connections it has open: dead, without saying so. */
  mute: (phone: string) => void;
}

interface Times {
  connectionMs: number;
  awayMs: number;
  roomTtlMs?: number;
}

/** Times in milliseconds; see the server's configuration. */
export async function startOnlineApp({ connectionMs, awayMs, roomTtlMs = 120_000 }: Times): Promise<OnlineApp> {
  const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";
  await reach(redisUrl);
  const keyPrefix = `e2e-${randomBytes(6).toString("hex")}`; // runs don't see each other's rooms
  const start = () => startNext({ REDIS_URL: redisUrl }, { keyPrefix, connectionMs, awayMs, roomTtlMs });
  return serve(await Promise.all([start(), start()]));
}

/** Fails early and clearly, instead of every tap failing later. */
function reach(redisUrl: string): Promise<void> {
  const { hostname, port } = new URL(redisUrl);
  return new Promise((resolve, reject) => {
    const socket = connect(Number(port || 6379), hostname);
    const fail = () => reject(new Error(`no Redis at ${hostname}:${port || 6379}: run "npm run redis"`));
    socket.setTimeout(2000, () => {
      socket.destroy();
      fail();
    });
    socket.on("error", fail);
    socket.on("connect", () => {
      socket.end();
      resolve();
    });
  });
}

/** The proxy in front of the servers, taking turns between them, and the browser. */
async function serve(servers: { next: ChildProcess; port: number }[]): Promise<OnlineApp> {
  let network: Network = "ok";
  let broken: string | null = null;
  /** Left without an answer while the network was stuck. */
  const stuck = new Set<ServerResponse>();
  const sockets = new Set<Socket>();
  const requests: ApiRequest[] = [];
  const mutes = new Map<ApiRequest, () => void>();
  const losing = new Set<string>();
  const held: (() => void)[] = [];
  let holding = 0;
  // Live connections take turns among themselves, so two opened in a row never share a server.
  const turns = { events: 0, other: 0 };
  const streams = (phone: string) => requests.filter((made) => made.open && made.phone === phone && made.path.endsWith("/events"));

  const pass = (request: IncomingMessage, response: ServerResponse) => {
    const { url: path = "/", method = "GET", headers } = request;
    const live = path.endsWith("/events");
    const server = turns[live ? "events" : "other"]++ % servers.length;
    let made: ApiRequest | undefined;
    if (path.startsWith("/api/")) {
      const phone = /(?:^|; )test-phone=([^;]*)/.exec(headers.cookie ?? "")?.[1] ?? "";
      made = { phone, method, path, server, open: true, alongside: live ? streams(phone).length + 1 : 0, received: "" };
      requests.push(made);
    }
    // Uncompressed, so that a test can read what reaches a phone.
    const sent = made ? { ...headers, "accept-encoding": "identity" } : headers;
    const upstream = httpRequest({ port: servers[server].port, path, method, headers: sent }, (answer) => {
      answer.on("data", (chunk) => {
        if (made) made.received += chunk;
      });
      if (made && path.endsWith("/actions") && losing.delete(made.phone)) {
        // The server has done its part; the phone gets the start of an answer and no more.
        answer.resume();
        answer.on("end", () => {
          response.writeHead(200, { "Content-Type": "application/json", "Content-Length": "1000" });
          response.write("{", () => response.destroy());
        });
        return;
      }
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      if (live) response.flushHeaders(); // nothing of the events is held back
      answer.pipe(response);
      if (made && live) {
        mutes.set(made, () => {
          answer.unpipe(response);
          answer.resume();
        });
      }
    });
    upstream.on("error", () => response.destroy());
    response.on("close", () => {
      if (made) made.open = false;
      if (made) mutes.delete(made);
      // The server learns that the phone left.
      if (!response.writableFinished) upstream.destroy();
    });
    request.pipe(upstream);
  };

  const proxy: Server = createServer((request, response) => {
    if (network === "stuck") {
      stuck.add(response);
      return;
    }
    if (network === "error" || request.url === broken) {
      response.writeHead(500, { "Content-Type": "text/html" }).end("server error");
      return;
    }
    if (holding && request.url?.endsWith("/actions")) {
      held.push(() => pass(request, response));
      if (held.length < holding) return;
      holding = 0;
      for (const go of held.splice(0)) go();
      return;
    }
    pass(request, response);
  });
  proxy.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  const browser = await launchBrowser();
  return {
    browser,
    url: `http://localhost:${(proxy.address() as AddressInfo).port}/`,
    setNetwork: (value) => {
      network = value;
      // A network that comes back does not leave the browser's connections hanging.
      if (value === "stuck") return;
      for (const response of stuck) response.destroy();
      stuck.clear();
    },
    breakPath: (path) => {
      broken = path;
    },
    close: async () => {
      await browser.close();
      for (const socket of sockets) socket.destroy();
      proxy.close();
      for (const { next } of servers) next.kill();
    },
    requests,
    streams,
    loseAnswer: (phone) => {
      losing.add(phone);
    },
    holdTaps: (count) => {
      holding = count;
    },
    mute: (phone) => {
      for (const made of streams(phone)) mutes.get(made)?.();
    },
  };
}

/**
 * With `freezesPages`, going back can show a page exactly as it was left,
 * without loading it, as browsers do; Playwright turns that off by default.
 */
export function launchBrowser({ freezesPages = false } = {}): Promise<Browser> {
  return chromium.launch({
    executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
    ignoreDefaultArgs: freezesPages ? ["--disable-back-forward-cache"] : [],
  });
}

export function startNext(env: Record<string, string> = {}, settings: TestSettings = {}): Promise<{ next: ChildProcess; port: number }> {
  // Runs in the server's process before Next does.
  const set = `globalThis.perudoTestSettings = ${JSON.stringify(settings)}`;
  const next = spawn(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(set)}`, "node_modules/next/dist/bin/next", "start", "-p", "0"], {
    cwd: ROOT,
    env: { ...process.env, ...env },
  });
  return new Promise((resolve, reject) => {
    let output = "";
    let port = 0;
    const read = (chunk: Buffer) => {
      output += chunk;
      port ||= Number(/localhost:(\d+)/.exec(output)?.[1] ?? 0);
      if (port && output.includes("Ready")) resolve({ next, port });
    };
    next.stdout.on("data", read);
    next.stderr.on("data", read);
    next.on("exit", () => reject(new Error(`next start stopped:\n${output}`)));
  });
}

/** A phone; without `animated` the dice land at once, which keeps the tests fast. `offline` turns the service worker on. */
export function newPhone(app: TestApp, { width = 390, height = 844, animated = false, offline = false } = {}): Promise<BrowserContext> {
  return app.browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: offline ? "allow" : "block",
    reducedMotion: animated ? "no-preference" : "reduce",
  });
}

/** A phone the proxy can tell apart by name. */
export async function newOnlinePhone(app: OnlineApp, name: string, options?: Parameters<typeof newPhone>[1]): Promise<BrowserContext> {
  const context = await newPhone(app, options);
  await context.addCookies([{ name: "test-phone", value: name, url: app.url }]);
  return context;
}

export const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
export const title = (page: Page) => page.getByRole("heading", { level: 1 }).innerText();
export const round = (page: Page) => page.locator(".round").innerText();
/** The dice on the table, as read by a screen reader. */
export const dice = (page: Page) => page.getByRole("list", { name: "Seus dados" }).getByRole("listitem").allInnerTexts();

export async function until(condition: () => boolean, what: string, timeout = 10_000) {
  const limit = Date.now() + timeout;
  while (!condition()) {
    if (Date.now() > limit) assert.fail(`still not: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

export const inRoom = (page: Page, name = "Sexta") => page.getByRole("heading", { name }).waitFor();
export const codeShown = (page: Page) => page.locator(".room-code strong").innerText();

/** Creates a room from the entry screen. */
export async function createRoom(page: Page, url: string, playerName = "Ana", roomName = "Sexta") {
  await page.goto(`${url}online`);
  await button(page, "Criar uma sala").click();
  await page.getByLabel("Nome da sala").fill(roomName);
  await page.getByLabel("Seu nome").fill(playerName);
  await button(page, "Criar sala").click();
  await inRoom(page, roomName);
  return codeShown(page);
}

/** Through the link with the code, as sent by a friend. */
export async function joinRoom(page: Page, url: string, code: string, playerName = "Bia") {
  await page.goto(`${url}online?codigo=${code}`);
  await page.getByLabel("Seu nome").fill(playerName);
  await button(page, "Entrar na sala").click();
  await inRoom(page);
}

export async function play(page: Page, app: TestApp) {
  await page.goto(app.url);
  await button(page, "Jogar offline").click();
  await button(page, /^Jogar com/).click();
  await button(page, "Chacoalhar").waitFor(); // on the game's own page, with the game started
}

export async function shake(page: Page) {
  await button(page, /^Chacoalhar/).click();
  await button(page, "Tampar").waitFor();
}

export async function hold(page: Page, name: string | RegExp, ms = 2200) {
  await button(page, name).hover();
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

/** Presses a button, slides off it and lets go only after `ms`, with a finger or a mouse. */
export async function holdAway(page: Page, name: string | RegExp, pointer: "finger" | "mouse", ms: number) {
  const box = await button(page, name).boundingBox();
  assert.ok(box);
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const away = { x: start.x, y: box.y - 80 };
  if (pointer === "mouse") {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(away.x, away.y, { steps: 5 });
    await page.waitForTimeout(ms);
    await page.mouse.up();
    return;
  }
  const finger = await page.context().newCDPSession(page);
  await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
  await finger.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [away] });
  await page.waitForTimeout(ms);
  await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await finger.detach();
}

/** Held for less time than the other hold buttons need. */
export const endRound = (page: Page) => hold(page, /^Terminar rodada/, 1400);

/** Ends the round and starts the next one with one die less, the same, or one more. */
export async function nextRound(page: Page, choice: "Tirar um" | "Manter" | "Pôr um") {
  await endRound(page);
  await button(page, choice).click();
  await shake(page);
}

// ---- A match of the online game ----

export interface Match {
  /** In seating order; the first is the host. */
  pages: Page[];
  contexts: BrowserContext[];
  /** The names the proxy knows the phones by. */
  ids: string[];
  code: string;
  /** Counts an error in this page as a failure of the test. */
  watch: (page: Page) => void;
}

let matches = 0;

/** A match just started, with a phone for each name; fails on any error in their pages. */
export async function startMatch(
  app: OnlineApp,
  names: string[],
  run: (match: Match) => Promise<void>,
  { animated = false, prepare }: { animated?: boolean; prepare?: (context: BrowserContext, index: number) => Promise<void> } = {},
) {
  matches += 1;
  const ids = names.map((name) => `${name}-${matches}`);
  const contexts = await Promise.all(ids.map((id) => newOnlinePhone(app, id, { animated })));
  const errors: string[] = [];
  const watch = (page: Page) => {
    page.on("pageerror", (error) => errors.push(error.message));
  };
  try {
    if (prepare) for (const [i, context] of contexts.entries()) await prepare(context, i);
    const pages = await Promise.all(contexts.map((context) => context.newPage()));
    pages.forEach(watch);
    const code = await createRoom(pages[0], app.url, names[0]);
    for (let i = 1; i < names.length; i++) await joinRoom(pages[i], app.url, code, names[i]);
    await button(pages[0], `Começar com ${names.length} jogadores`).click();
    for (const page of pages) await heading(page, "Cinco dados");
    await run({ pages, contexts, ids, code, watch });
    assert.deepEqual(errors, []);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
}

export const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name, exact: true }).waitFor();
/** A line on screen, and not the one that only screen readers are told. */
export const line = (page: Page, text: string) =>
  page.getByText(text, { exact: true }).and(page.locator(":not([aria-live].visually-hidden)"));
export const alerts = (page: Page) => page.getByRole("alert").filter({ hasText: /./ }).count();
export const actionsOf = (app: OnlineApp, phone: string) =>
  app.requests.filter((made) => made.phone === phone && made.path.endsWith("/actions"));
export const challengeButton = (page: Page) => button(page, /^Duvidar/);
export const challengeReady = (page: Page) => challengeButton(page).and(page.locator(":enabled")).waitFor();

export async function challenge(page: Page) {
  await challengeReady(page);
  await hold(page, /^Duvidar/, 1600);
}

/** The host writes the bid down, or corrects it. */
export async function writeBid(host: Page, count: number, face: number, confirm = "Confirmar aposta") {
  const written = async () => Number(await host.locator(".bid-count output").innerText());
  for (let at = await written(); at !== count; at += Math.sign(count - at)) {
    await button(host, at < count ? "Um dado a mais" : "Um dado a menos").click();
  }
  await button(host, `Número ${face}`).click();
  await button(host, confirm).click();
}

export const reveal = (page: Page) => button(page, "Revelar meus dados").click();

/** Waits out the moment in which a button that moves on, just appeared, takes no tap. */
export async function settled(page: Page, name: string | RegExp) {
  await button(page, name).waitFor();
  await page.waitForTimeout(600);
}

export async function moveOn(page: Page, name: string | RegExp) {
  await settled(page, name);
  await button(page, name).click();
}

/** From the result: the tap on "Chacoalhar" shakes for the next round. */
export async function shakeOn(page: Page) {
  await moveOn(page, /^Chacoalhar/);
  await button(page, "Tampar").waitFor();
}

/** Where screen readers are told what changed. */
export const announcer = "p.visually-hidden[aria-live]";
export const announced = (page: Page, text: string) =>
  page.locator(announcer).filter({ hasText: text }).waitFor({ state: "attached" });

// ---- What reaches the phones ----

interface Received {
  events: string[];
  views: RoomView[];
}

/** Everything the server sent to a phone, leaving nothing unread. */
export function received(app: OnlineApp, phone: string): Received {
  const events: string[] = [];
  const views: RoomView[] = [];
  for (const { phone: to, path, received: text } of app.requests) {
    if (to !== phone) continue;
    if (path.endsWith("/events")) {
      // What follows the last blank line is an event cut short, which the phone ignores too.
      for (const block of text.split("\n\n").slice(0, -1)) {
        if (/^retry: \d+$/.test(block)) continue;
        const parts = /^event: (\w+)\ndata: (.*)$/.exec(block);
        assert.ok(parts, `an event: ${block}`);
        events.push(parts[1]);
        if (parts[1] === "room") views.push(JSON.parse(parts[2]));
        else if (parts[1] === "closed") assert.deepEqual(Object.keys(JSON.parse(parts[2])), ["error"]);
        else if (parts[1] === "alive") assert.equal(parts[2], "{}");
        else assert.deepEqual(Object.keys(JSON.parse(parts[2])), ["replaceAfterMs", "pingEveryMs", "silenceMs"]);
      }
    } else if (text) {
      const answer = JSON.parse(text);
      assert.deepEqual(Object.keys(answer), ["view" in answer ? "view" : "error"], `an answer of ${path}`);
      if (answer.view) views.push(answer.view);
    }
  }
  return { events, views };
}

const fields = (value: object, names: string) => assert.deepEqual(Object.keys(value).sort(), names.split(" ").sort());

/**
 * No phone was sent what its player may not know: someone's dice before they are
 * shown, or how many they are, and, unless the player is the host, who has not
 * shaken or lost the connection. A new field fails too, until it is checked here.
 * `hosts` are the phones that were the host, once per time each became
 * one: no other is ever told it is the host, and whoever stops being it stays so.
 */
export function assertNoSecrets(app: OnlineApp, ids: string[], hosts: string[] = [ids[0]]) {
  const phones = ids.map((id) => received(app, id));
  /** Each roll, as only its owner is told. */
  const rolls = phones.flatMap(({ views }) => {
    assert.ok(views.length > 0, "something was received");
    return views.flatMap((view) => (view.roll ? [{ owner: view.you, spins: JSON.stringify(view.roll.spins) }] : []));
  });
  assert.ok(rolls.length > 0, "a roll to look for");

  const playerIds = phones.map(({ views }) => views[0].you);
  const hostIds = hosts.map((host) => playerIds[ids.indexOf(host)]);
  for (const [i, { views }] of phones.entries()) {
    let was = false;
    let times = 0;
    for (const view of [...views].sort((a, b) => a.version - b.version)) {
      assert.equal(view.you, playerIds[i]);
      assert.ok(hostIds.includes(view.hostId), "a host nobody expected");
      const is = view.you === view.hostId;
      if (is && !was) times += 1;
      was = is;
    }
    assert.equal(times, hosts.filter((host) => host === ids[i]).length, `how often ${ids[i]} was told it is the host`);
  }

  for (const { views } of phones) {
    for (const view of views) {
      const { you, challenge, winner, phase } = view;
      fields(view, "version code name you hostId phase players round palifico diceCount roll sittingOut everyoneShook waiting challenge canCorrect winner");
      if (you !== view.hostId) assert.equal(view.canCorrect, false);
      for (const player of view.players) {
        if (you !== view.hostId) fields(player, "id name");
        else fields(player, phase === "lobby" ? "id name away" : "id name away state");
      }
      if (view.roll) fields(view.roll, "faces spins");

      const shown = new Set<string>();
      if (challenge) {
        fields(challenge, "by against bid largestBid hands turn total loser");
        if (phase !== "result") assert.equal(challenge.loser, null, "who loses, before the result");
        fields(challenge.by, "id name");
        fields(challenge.against, "id name");
        if (challenge.bid) fields(challenge.bid, "count face");
        const turn = challenge.hands.findIndex((hand) => hand.id === challenge.turn);
        if (phase === "bid") assert.deepEqual(challenge.hands, []);
        for (const [i, hand] of challenge.hands.entries()) {
          fields(hand, "id name faces skipped");
          if (phase === "reveal" && i >= turn) assert.equal(hand.faces, null, "dice before their turn");
          if (hand.faces) shown.add(hand.id);
        }
      }
      if (winner) {
        fields(winner, "id name diceCount roll");
        if (winner.id !== you && !shown.has(winner.id)) {
          assert.deepEqual([winner.diceCount, winner.roll], [null, null], "the dice of who won without showing them");
        }
      }
      const text = JSON.stringify(view);
      for (const roll of rolls) {
        if (roll.owner === you || (winner?.id === roll.owner && winner.roll)) continue;
        assert.ok(!text.includes(roll.spins), "the roll of someone else");
      }
    }
  }
}
