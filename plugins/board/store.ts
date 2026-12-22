/** The viewer's board in memory, read from the board service through the web
 * worker (`web/broker/board.ts`): all of it at once, again when it changed.
 * Nothing of it is kept in the browser. */
import { useSyncExternalStore } from "react";
import { showHostToast } from "../../src/shared/design-system/ui/Toast";
import { communityOrigin } from "../../web/app/community";
import {
  callServer,
  messageOf,
  ServerError,
  serverRoute,
} from "../shared/server-call";
import type { Board } from "./model";

const ROUTES = "/api/web/board/";
/** How often the board is asked about while a page of it shows, while only
 * its card does, and while this server has no board service. */
const PAGE_MS = 4_000;
const CARD_MS = 20_000;
const ABSENT_MS = 60_000;
/** Reads in a row that may fail before the board counts as out of reach. */
const PATIENCE = 2;

const EMPTY: Board = {
  projects: [],
  lanes: [],
  labels: [],
  modules: [],
  tasks: [],
  links: [],
  blocked: [],
  reasons: {},
};

export type BoardState = Readonly<{
  /** `absent` until the service answers, and again once it stops. */
  status: "absent" | "ready";
  board: Board;
}>;

type Change = (board: Board) => Board;

let state: BoardState = { status: "absent", board: EMPTY };
/** The last answer, and the changes shown before the service confirms them. */
let answered = EMPTY;
let version = "";
let pending: Change[] = [];
let failures = 0;

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const snapshot = () => state;
export const boardState = { subscribe, snapshot };
export const useBoard = () => useSyncExternalStore(subscribe, snapshot);

function show(status: BoardState["status"]) {
  const board = pending.reduce((shown, change) => change(shown), answered);
  if (status === state.status && board === state.board) return;
  state = { status, board };
  for (const listener of [...listeners]) listener();
}

/** Whose board it is; another account or community starts afresh. */
let identity: string | undefined;
let pages = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let controller = new AbortController();

function forget() {
  controller.abort();
  controller = new AbortController();
  clearTimeout(timer);
  answered = EMPTY;
  version = "";
  pending = [];
  failures = 0;
  reading = undefined;
  again = undefined;
  show("absent");
}

/** Whether `next` is another identity than the one before. */
export function followIdentity(next: string | undefined): boolean {
  if (next === identity) return false;
  forget();
  identity = next;
  if (next) void refresh();
  return true;
}

function schedule() {
  clearTimeout(timer);
  if (!identity || document.hidden) return;
  const wait =
    pages > 0 ? PAGE_MS : state.status === "absent" ? ABSENT_MS : CARD_MS;
  timer = setTimeout(() => void refresh(), wait);
}

async function read(signal: AbortSignal) {
  try {
    const answer = await callServer<Board & { version: string }>(
      serverRoute(
        ROUTES,
        communityOrigin(),
        "state",
        version ? { since: version } : {},
      ),
      signal,
    );
    if (signal.aborted || !answer) return;
    failures = 0;
    if (!("unchanged" in answer)) {
      version = answer.version;
      answered = answer;
    }
    show("ready");
  } catch {
    if (signal.aborted) return;
    failures += 1;
    if (failures >= PATIENCE) show("absent");
  }
}

let reading: Promise<void> | undefined;
let again: Promise<void> | undefined;
/** Reads the board, once more after a read already going: that one may have
 * been answered before what the caller waits for. */
export function refresh(): Promise<void> {
  if (!identity) return Promise.resolve();
  const { signal } = controller;
  const start = () => {
    const run = read(signal).finally(() => {
      if (signal.aborted) return;
      reading = undefined;
      schedule();
    });
    reading = run;
    return run;
  };
  if (!reading) return start();
  again ??= reading.then(() => {
    if (signal.aborted) return;
    again = undefined;
    return start();
  });
  return again;
}

export function watchVisibility() {
  const changed = () => {
    if (document.hidden) clearTimeout(timer);
    else void refresh();
  };
  document.addEventListener("visibilitychange", changed);
  return () => document.removeEventListener("visibilitychange", changed);
}

/** A page of the board is open until the returned function is called. */
export function openPage() {
  pages += 1;
  void refresh();
  return () => {
    pages -= 1;
  };
}

/** A read of the service's own, such as a task's history. */
export async function ask<T>(
  method: string,
  args: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const answer = await callServer<{ ok: T }>(
    serverRoute(ROUTES, communityOrigin(), "call"),
    signal,
    { method, args },
  );
  if (!answer) throw new ServerError("The board did not answer", 502);
  return answer.ok;
}

/** Changes the board. `shown` is what it will look like, drawn at once and
 * dropped again if the service refuses. */
export async function change<T>(
  method: string,
  args: unknown,
  shown?: Change,
): Promise<T> {
  const { signal } = controller;
  if (shown) {
    pending = [...pending, shown];
    show(state.status);
  }
  try {
    return await ask<T>(method, args, signal);
  } finally {
    await refresh();
    if (shown && !signal.aborted) {
      pending = pending.filter((other) => other !== shown);
      show(state.status);
    }
  }
}

/** `change` for a control with no place of its own to say it failed. */
export async function attempt<T>(
  method: string,
  args: unknown,
  shown?: Change,
): Promise<T | undefined> {
  try {
    return await change<T>(method, args, shown);
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError"))
      showHostToast(messageOf(error), "error");
    return undefined;
  }
}
