// Runs the production build and plays it in Chrome (needs Google Chrome installed).

import { spawn, type ChildProcess } from "node:child_process";
import { createServer, request as httpRequest, type Server, type ServerResponse } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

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
  const { next, port } = await startNext();
  let network: Network = "ok";
  let broken: string | null = null;
  /** Left without an answer while the network was stuck. */
  const stuck = new Set<ServerResponse>();
  const sockets = new Set<Socket>();
  const proxy: Server = createServer((request, response) => {
    if (network === "stuck") {
      stuck.add(response);
      return;
    }
    if (network === "error" || request.url === broken) {
      response.writeHead(500, { "Content-Type": "text/html" }).end("server error");
      return;
    }
    const { url: path, method, headers } = request;
    const upstream = httpRequest({ port, path, method, headers }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    });
    upstream.on("error", () => response.destroy());
    request.pipe(upstream);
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
      next.kill();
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

function startNext(): Promise<{ next: ChildProcess; port: number }> {
  const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "0"], { cwd: ROOT });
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

export const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
export const title = (page: Page) => page.getByRole("heading", { level: 1 }).innerText();
export const round = (page: Page) => page.locator(".round").innerText();
/** The dice on the table, as read by a screen reader. */
export const dice = (page: Page) => page.getByRole("list", { name: "Seus dados" }).getByRole("listitem").allInnerTexts();

export async function play(page: Page, app: TestApp) {
  await page.goto(app.url);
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

/** Held for less time than the other hold buttons need. */
export const endRound = (page: Page) => hold(page, /^Terminar rodada/, 1400);

/** Ends the round and starts the next one with one die less, the same, or one more. */
export async function nextRound(page: Page, choice: "Tirar um" | "Manter" | "Pôr um") {
  await endRound(page);
  await button(page, choice).click();
  await shake(page);
}
