// Whether the viewer owns the selected community, and why the Dashboard icon
// shows a dot: asked every 5 minutes, and at once after the Dashboard changes
// something (`refreshAttention`).
import { DashboardError, readAttention } from "./client";

const EVERY_MS = 5 * 60_000;

export type Attention = Readonly<{
  /** Undefined until the server answers. */
  owner: boolean | undefined;
  reasons: readonly string[];
}>;

const UNKNOWN: Attention = { owner: undefined, reasons: [] };
const states = new Map<string, Attention>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let watched: string | undefined;

function set(community: string, next: Attention) {
  states.set(community, next);
  for (const listener of listeners) listener();
}

async function ask(community: string) {
  try {
    set(community, { owner: true, reasons: await readAttention(community) });
  } catch (error) {
    // 503: the owner passed, but the server's metrics are stale.
    if (error instanceof DashboardError && error.status === 503)
      set(community, {
        owner: true,
        reasons: ["the server's metrics are out of date"],
      });
    else if (error instanceof DashboardError)
      set(community, { owner: false, reasons: [] });
    // A network failure keeps what was known.
  }
}

/** Starts asking about `community` (the selected one). */
export function watchAttention(community: string) {
  if (watched === community && timer) return;
  watched = community;
  if (timer) clearInterval(timer);
  void ask(community);
  timer = setInterval(() => void ask(community), EVERY_MS);
}

export function refreshAttention() {
  if (watched) void ask(watched);
}

export function attentionOf(community: string): Attention {
  return states.get(community) ?? UNKNOWN;
}

export function subscribeAttention(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
