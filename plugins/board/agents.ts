/** What the agents that hold tasks are doing, as far as this page can hear:
 * their presence, and the typing they send while a turn of theirs runs. The
 * board keeps who holds a task and where it was asked; a turn that stopped
 * tells nobody, so it is worked out here from the silence. */
import { useSyncExternalStore } from "react";
import type { RelayData } from "../../src/features/relay/service";
import type { RelaySession } from "../../src/features/relay/session";
import { type Agents, NO_AGENTS, type Task, type Work, holds } from "./model";
import { boardState } from "./store";

/** No typing for this long means that no turn runs. */
const SILENCE_MS = 15_000;
/** How long an agent has to start on what Resume asks. */
const RESUME_MS = 30_000;

type Held = Readonly<{ task: Task; work: Work }>;

let agents: Agents = NO_AGENTS;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const snapshot = () => agents;
export const agentsState = { subscribe, snapshot };
export const useAgents = () => useSyncExternalStore(subscribe, snapshot);

let session: RelaySession | undefined;
/** Since when this page listens; what came before it says nothing. While it
 * connects again it hears nothing, and shows what it knew. */
let since = 0;
let listening = false;
/** When each agent last typed in a conversation. */
const typed = new Map<string, number>();
/** Who typed when last asked, and where. */
let typing: ReadonlySet<string> = new Set();
/** Until when a task just resumed is left alone. */
const resumed = new Map<string, number>();
/** Each agent's presence when it was last known: a page behind another window
 * stops hearing it, and takes a while to hear it again. */
const present = new Map<string, "online" | "away" | "offline">();
/** Tasks found interrupted, and when. */
const found = new Map<string, number>();
let timer: ReturnType<typeof setTimeout> | undefined;
let watched = "";
let unwatch: (() => void)[] = [];

const place = (channel: string, agent: string) => `${channel} ${agent}`;

function heldTasks(): Held[] {
  const { tasks, work } = boardState.snapshot().board;
  return tasks.flatMap((task) => {
    const doing = work[task.id];
    return doing && holds(task) ? [{ task, work: doing }] : [];
  });
}

/** Until when the agent may still be at it: past, once it was silent. */
function quietAt({ task, work }: Held, now: number): number {
  const before = found.get(task.id);
  const heard = Math.max(
    typed.get(place(work.channel, work.agent)) ?? 0,
    Math.min(work.at, now),
  );
  // Listening afresh is no reason to doubt what was found before.
  const silent =
    before !== undefined && heard <= before
      ? before
      : Math.max(heard, since) + SILENCE_MS;
  return Math.max(silent, resumed.get(task.id) ?? 0);
}

function update() {
  clearTimeout(timer);
  if (!session || !listening) return;
  const now = Date.now();
  const heard = new Set(
    session.typing
      .snapshot()
      .map((entry) => place(entry.channelId, entry.pubkey)),
  );
  // Those who just fell silent were heard until now.
  for (const who of [...typing, ...heard]) typed.set(who, now);
  typing = heard;
  const stopped: Record<string, "interrupted" | "offline"> = {};
  let next = Number.POSITIVE_INFINITY;
  const held = heldTasks();
  for (const { task, work } of held) {
    const heardNow = session.presence.status(work.agent);
    if (heardNow !== "unknown") present.set(work.agent, heardNow);
    const presence = present.get(work.agent);
    if (presence === "offline") stopped[task.id] = "offline";
    if (presence === "offline" || !presence) continue;
    // It waits for its owner or a helper, so it has no turn to run.
    if (task.agent_session === "blocked" || work.helper) continue;
    const quiet = quietAt({ task, work }, now);
    if (quiet > now) {
      found.delete(task.id);
      next = Math.min(next, quiet);
      continue;
    }
    resumed.delete(task.id);
    if (!found.has(task.id)) found.set(task.id, now);
    stopped[task.id] = "interrupted";
  }
  const names: Record<string, string> = {};
  const profiles = session.profiles.snapshot();
  for (const { agent } of Object.values(boardState.snapshot().board.work)) {
    const name = profiles.get(agent)?.name;
    if (name) names[agent] = name;
  }
  if (Number.isFinite(next))
    timer = setTimeout(update, Math.max(500, next - now));
  if (JSON.stringify(agents) === JSON.stringify({ names, stopped })) return;
  agents = { names, stopped };
  for (const listener of [...listeners]) listener();
}

/** Listens for the agents on the board, and only for them. */
function watch() {
  const { work } = boardState.snapshot().board;
  const known = [...new Set(Object.values(work).map(({ agent }) => agent))];
  const holding = [...new Set(heldTasks().map((held) => held.work.agent))];
  const wanted = `${known.sort()}/${holding.sort()}`;
  if (session && wanted !== watched) {
    watched = wanted;
    for (const stop of unwatch) stop();
    unwatch = [
      ...holding.map((agent) => session?.presence.subscribe(agent, update)),
      holding.length ? session.typing.subscribe(update) : undefined,
      known.length ? session.profiles.subscribe(update, known) : undefined,
    ].filter((stop) => stop !== undefined);
    if (known.length) void session.profiles.ensure(known).catch(() => {});
  }
  update();
}

function listenTo(next: RelaySession | undefined) {
  if (next === session) return;
  for (const stop of unwatch) stop();
  unwatch = [];
  watched = "";
  session = next;
  since = Date.now();
  present.clear();
  typed.clear();
  typing = new Set();
  watch();
}

export function followAgents(relay: RelayData): () => void {
  const follow = () => {
    const now = relay.snapshot();
    const ready = now.status === "ready";
    if (ready && !listening) since = Date.now();
    listening = ready;
    if (ready) listenTo(now.session);
  };
  // A hidden page's timers and presence sleep.
  const shown = () => {
    if (document.hidden) return;
    since = Date.now();
    update();
  };
  follow();
  const stops = [relay.subscribe(follow), boardState.subscribe(watch)];
  document.addEventListener("visibilitychange", shown);
  return () => {
    for (const stop of stops) stop();
    document.removeEventListener("visibilitychange", shown);
    listenTo(undefined);
    clearTimeout(timer);
    found.clear();
    resumed.clear();
    agents = NO_AGENTS;
  };
}

/** Asks the agent, as the viewer and where it was first asked, to go on.
 * That message also lets it use the board again. */
export function resume(task: Task, work: Work, identifier: string) {
  if (!session) throw new Error("Buzz is not connected.");
  const { messages, channels } = session;
  const name = agents.names[work.agent] ?? task.agent;
  const text = `@${name} please continue with ${identifier}: ${task.title}`;
  const kind = channels
    .list()
    .channels.find(({ id }) => id === work.channel)?.channelType;
  if (kind === "dm" || kind === "solo")
    messages.send(work.channel, text, [work.agent]);
  else
    messages.reply(work.channel, work.thread ?? work.message, text, [
      work.agent,
    ]);
  resumed.set(task.id, Date.now() + RESUME_MS);
  update();
}
