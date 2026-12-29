// The phone's side of a room, without React: keeps the live connection (SSE)
// open, swaps it before the server ends it, opens another when it dies, says
// "I'm here" and sends the taps.

import type { ConnectionTimes, PlayerAction, RoomAnswer, RoomError, RoomEvents, RoomView } from "./protocol.ts";

export type ConnectionStatus = "connecting" | "live" | "lost";
export type ClosedReason = RoomEvents["closed"]["error"];

export interface RoomState {
  /** The newest view received; it stays while the connection is lost. */
  view: RoomView | null;
  status: ConnectionStatus;
  /** Why there is nothing to connect to anymore. */
  closed: ClosedReason | null;
}

export interface EventStream {
  addEventListener(type: string, listener: (event: Event) => void): void;
  close(): void;
}

/** What is used from the browser; tests give their own. */
export interface Device {
  openEvents: (url: string) => EventStream;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  document: EventTarget & { readonly visibilityState: string };
  window: EventTarget;
}

const browserDevice = (): Device => ({
  openEvents: (url) => new EventSource(url),
  fetch: (url, init) => fetch(url, init),
  document,
  window,
});

/** Used until the server says its own, in `hello`. */
const DEFAULT_TIMES: ConnectionTimes = { replaceAfterMs: 270_000, pingEveryMs: 15_000, silenceMs: 40_000 };
/** Waits before trying again, longer after each failure in a row. */
const RETRY_MS = [1000, 2000, 4000, 8000];
/** A request with no answer by then is given up on. */
export const POST_TIMEOUT_MS = 8000;

/** Sends one request, never repeated; null for an answer without content. Throws if no answer comes. */
export async function postRoom(url: string, body?: object, send: Device["fetch"] = browserDevice().fetch): Promise<RoomAnswer | null> {
  const abort = new AbortController();
  const limit = setTimeout(() => abort.abort(), POST_TIMEOUT_MS);
  try {
    const response = await send(url, {
      method: "POST",
      headers: body && { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      signal: abort.signal,
    });
    if (response.status === 204) return null;
    const answer = (await response.json()) as RoomAnswer;
    // Vercel itself may answer in the place of the app, with an `error` of its own.
    if (!("view" in answer) && typeof answer.error !== "string") throw new Error("not an answer");
    return answer;
  } finally {
    clearTimeout(limit);
  }
}

const gone = (error: RoomError): error is ClosedReason => error === "room-not-found" || error === "not-in-room";

interface Connection {
  source: EventStream;
  /** It has brought its first view. */
  live: boolean;
  silence?: ReturnType<typeof setTimeout>;
  replace?: ReturnType<typeof setTimeout>;
}

export class RoomConnection {
  private readonly url: string;
  private readonly onChange: (state: RoomState) => void;
  private readonly device: Device;
  private state: RoomState = { view: null, status: "connecting", closed: null };
  private times = DEFAULT_TIMES;
  /** The connection that counts. */
  private current: Connection | null = null;
  /** Opened to take over from `current`, which stays until this one brings a view. */
  private next: Connection | null = null;
  private retry?: ReturnType<typeof setTimeout>;
  private pinger?: ReturnType<typeof setInterval>;
  private failures = 0;
  /** The page was left, and may be frozen to be shown again. */
  private left = false;
  private stopped = false;
  private readonly unlisten: (() => void)[] = [];

  constructor(code: string, onChange: (state: RoomState) => void, device: Device = browserDevice()) {
    this.url = `/api/rooms/${encodeURIComponent(code)}`;
    this.onChange = onChange;
    this.device = device;
  }

  start(): void {
    this.listen(this.device.document, "visibilitychange", () => {
      if (this.device.document.visibilityState === "visible") this.wake();
      else this.cancelRetry(); // out of sight, it waits for the way back
    });
    this.listen(this.device.window, "pageshow", (event) => {
      if ((event as PageTransitionEvent).persisted) this.wake();
    });
    this.listen(this.device.window, "pagehide", () => this.leave());
    this.listen(this.device.window, "online", () => this.wake());
    this.listen(this.device.window, "offline", () => this.lose());
    this.onChange(this.state);
    void this.ping();
    this.schedulePings();
    this.connect();
  }

  /** Ends everything; nothing is reported after this. */
  close(): void {
    this.stopped = true;
    this.cancelRetry();
    this.disconnect();
    clearInterval(this.pinger);
    for (const remove of this.unlisten.splice(0)) remove();
  }

  /**
   * One tap, one request: repeating it could count it twice. On a failure that
   * leaves in doubt what was done, another connection tells how things are.
   */
  async send(action: PlayerAction): Promise<RoomError | null> {
    if (this.stopped) return this.state.closed ?? "unavailable";
    let answer: RoomAnswer | null = null;
    try {
      answer = await postRoom(`${this.url}/actions`, action, this.device.fetch);
    } catch {
      // No answer: nothing is known.
    }
    if (answer && "view" in answer) {
      this.see(answer.view);
      return null;
    }
    const error = answer?.error ?? "unavailable";
    if (this.stopped) return error;
    if (gone(error)) this.end(error);
    else if (error === "unavailable") this.connect();
    return error;
  }

  private listen(target: EventTarget, type: string, listener: (event: Event) => void): void {
    target.addEventListener(type, listener);
    this.unlisten.push(() => target.removeEventListener(type, listener));
  }

  private update(change: Partial<RoomState>): void {
    if (this.stopped) return;
    const state = { ...this.state, ...change };
    if (state.view === this.state.view && state.status === this.state.status && state.closed === this.state.closed) return;
    this.state = state;
    this.onChange(state);
  }

  /** Answers and events may arrive out of order: only a newer view counts. */
  private see(view: RoomView): void {
    if (!this.state.view || view.version > this.state.view.version) this.update({ view });
  }

  private end(closed: ClosedReason): void {
    this.update({ closed, status: "lost" });
    this.close();
  }

  /** Opens a connection now. A working one stays until the new one brings a view. */
  private connect(): void {
    if (this.stopped || this.left) return;
    this.cancelRetry();
    if (this.next) this.drop(this.next);
    this.next = null;
    if (this.current?.live) {
      this.next = this.open();
    } else {
      if (this.current) this.drop(this.current);
      this.current = this.open();
    }
  }

  private open(): Connection {
    const connection: Connection = { source: this.device.openEvents(`${this.url}/events`), live: false };
    const on = <Name extends keyof RoomEvents>(name: Name, handle: (data: RoomEvents[Name]) => void) =>
      connection.source.addEventListener(name, (event) => {
        // One already closed may still hand over what it had received.
        if (connection !== this.current && connection !== this.next) return;
        this.listenForSilence(connection);
        handle(JSON.parse((event as MessageEvent<string>).data) as RoomEvents[Name]);
      });
    on("hello", (times) => {
      const pingsChanged = times.pingEveryMs !== this.times.pingEveryMs;
      this.times = times;
      this.listenForSilence(connection); // with the server's own limit
      clearTimeout(connection.replace);
      connection.replace = setTimeout(() => this.replace(connection), times.replaceAfterMs);
      if (pingsChanged) this.schedulePings();
    });
    on("room", (view) => {
      this.see(view);
      if (!connection.live) this.takeOver(connection);
    });
    on("alive", () => {});
    on("closed", ({ error }) => this.end(error));
    // Closed here, so that the browser does not reconnect in its own way.
    connection.source.addEventListener("error", () => this.fail(connection));
    this.listenForSilence(connection);
    return connection;
  }

  private drop(connection: Connection): void {
    clearTimeout(connection.silence);
    clearTimeout(connection.replace);
    connection.source.close();
  }

  private disconnect(): void {
    if (this.current) this.drop(this.current);
    if (this.next) this.drop(this.next);
    this.current = null;
    this.next = null;
  }

  private takeOver(connection: Connection): void {
    connection.live = true;
    if (connection === this.next) {
      if (this.current) this.drop(this.current);
      this.current = connection;
      this.next = null;
    }
    this.failures = 0;
    this.cancelRetry();
    const recovered = this.state.status === "lost";
    this.update({ status: "live" });
    // The others may have been told this phone was away: don't wait for the next signal.
    if (recovered) void this.ping();
  }

  /** Time to swap, before the server ends the connection. Out of sight, the way back does it. */
  private replace(connection: Connection): void {
    if (connection !== this.current || this.next || this.device.document.visibilityState !== "visible") return;
    this.next = this.open();
  }

  private fail(connection: Connection): void {
    if (connection === this.next) {
      this.drop(connection);
      this.next = null;
      this.retryLater(); // the old one goes on meanwhile
    } else if (connection === this.current) {
      this.drop(connection);
      this.current = this.next;
      this.next = null;
      if (this.current) return this.update({ status: "connecting" }); // another is already on its way
      this.update({ status: "lost" });
      this.retryLater();
    }
  }

  private listenForSilence(connection: Connection): void {
    clearTimeout(connection.silence);
    connection.silence = setTimeout(() => this.silent(connection), this.times.silenceMs);
  }

  /** A connection can die without saying so. */
  private silent(connection: Connection): void {
    if (connection === this.next) return this.fail(connection);
    if (connection !== this.current) return;
    this.drop(connection);
    this.current = this.next;
    this.next = null;
    this.update({ status: "lost" });
    if (!this.current && this.device.document.visibilityState === "visible") this.connect();
  }

  private retryLater(): void {
    if (this.retry !== undefined || this.left || this.device.document.visibilityState !== "visible") return;
    const wait = RETRY_MS[Math.min(this.failures, RETRY_MS.length - 1)];
    this.failures += 1;
    this.retry = setTimeout(() => {
      this.retry = undefined;
      this.connect();
    }, wait);
  }

  private cancelRetry(): void {
    clearTimeout(this.retry);
    this.retry = undefined;
  }

  /** Back to the screen or to the network: what is open may be dead without saying so. */
  private wake(): void {
    this.left = false;
    this.failures = 0;
    void this.ping();
    this.schedulePings();
    this.connect();
  }

  private lose(): void {
    this.cancelRetry();
    this.disconnect();
    this.update({ status: "lost" });
    this.retryLater();
  }

  /** No connection is left behind by a page that is gone. */
  private leave(): void {
    this.left = true;
    this.cancelRetry();
    clearInterval(this.pinger);
    this.disconnect();
    this.update({ status: "connecting" });
  }

  private schedulePings(): void {
    clearInterval(this.pinger);
    this.pinger = setInterval(() => void this.ping(), this.times.pingEveryMs);
  }

  private async ping(): Promise<void> {
    try {
      const answer = await postRoom(`${this.url}/ping`, undefined, this.device.fetch);
      if (answer && "error" in answer && gone(answer.error) && !this.stopped) this.end(answer.error);
    } catch {
      // The next one may get through.
    }
  }
}
