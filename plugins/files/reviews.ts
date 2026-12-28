/** Reviews by their link: which one a link or a message is about, and its
 * title and state, read once for all the cards that show it. */
import { useEffect, useSyncExternalStore } from "react";
import { parseBuzzLink } from "../../src/features/navigation/buzz-links";
import type { EventData } from "../../src/features/relay/events";
import type { RelaySession } from "../../src/features/relay/session";
import { value } from "../../src/features/repos/destinations";
import { entityHref } from "../../src/features/repos/routes";

export type State = "open" | "done" | "closed" | "draft";
export const STATUS_KINDS = [1630, 1631, 1632, 1633];
export const STATE_OF: Record<number, State> = {
  1630: "open",
  1631: "done",
  1632: "closed",
  1633: "draft",
};

export const subject = (item: EventData) =>
  value(item, "subject") ?? item.content.split("\n")[0] ?? "";

export const maintainersOf = (repository: EventData) =>
  repository.tags
    .filter(([name]) => name === "maintainers")
    .flatMap(([, ...pubkeys]) => pubkeys);

/** Each item's newest status, by the item's id, from those allowed to set
 * it: its author and `setters`. */
export function newestStatuses(
  events: readonly EventData[],
  items: readonly EventData[],
  setters: readonly string[],
): ReadonlyMap<string, EventData> {
  const byId = new Map(items.map((item) => [item.id, item]));
  const newest = new Map<string, EventData>();
  for (const event of events) {
    const root = event.tags.find(
      ([name, , , marker]) => name === "e" && marker === "root",
    )?.[1];
    const item = root ? byId.get(root) : undefined;
    if (!item || ![item.pubkey, ...setters].includes(event.pubkey)) continue;
    const seen = newest.get(item.id);
    if (!seen || event.created_at >= seen.created_at)
      newest.set(item.id, event);
  }
  return newest;
}

export type ReviewPlace = Readonly<{ owner: string; dtag: string; id: string }>;

export function reviewIn(url: string): ReviewPlace | undefined {
  const link = parseBuzzLink(url);
  if (link?.format !== "entity" || link.route.type !== "pr") return undefined;
  const { owner, dtag, id } = link.route;
  return { owner, dtag, id };
}

/** Reads well where the card isn't drawn, too. */
export const mergedMessage = (
  title: string,
  branch: string,
  place: ReviewPlace,
) =>
  `Merged "${title}" into ${branch}\n${entityHref({ type: "pr", ...place })}`;

export const openedMessage = (title: string, place: ReviewPlace) =>
  `Opened "${title}" for review\n${entityHref({ type: "pr", ...place })}`;

const ABOUT = /^(?:(?:Merged ".*" into \S+|Opened ".*" for review)\n)?(\S+)$/;
/** The review a message is about when it says nothing else: that it was
 * opened or merged, or its link alone. */
export function announcedReview(content: string): ReviewPlace | undefined {
  const url = ABOUT.exec(content.trim())?.[1];
  return url ? reviewIn(url) : undefined;
}

export type Review = Readonly<{
  title: string;
  author: string;
  repository: string;
  state: State;
  source?: string;
  target?: string;
}>;
/** `null`: deleted, or out of the viewer's reach. */
type Known = Readonly<{ review: Review | null; at: number }>;

const now = () => Date.now() / 1000;
const TOGETHER_MS = 30;
const FRESH_SECONDS = 10;

function createReviews(session: RelaySession) {
  const known = new Map<string, Known>();
  const wanted = new Map<string, ReviewPlace>();
  const listeners = new Set<() => void>();
  let waiting = false;

  const read = async () => {
    waiting = false;
    const places = [...wanted.values()];
    wanted.clear();
    const at = now();
    const ids = places.map(({ id }) => id);
    const names = [...new Set(places.map(({ dtag }) => dtag))];
    const owners = [...new Set(places.map(({ owner }) => owner))];
    const events =
      (await session.snapshotRead?.(
        [
          { kinds: [1618], ids, limit: ids.length },
          { kinds: STATUS_KINDS, "#e": ids, limit: 500 },
          { kinds: [30617], authors: owners, "#d": names, limit: 200 },
          { kinds: [30618], "#d": names, limit: 200 },
        ],
        { signal: AbortSignal.timeout(15_000) },
      )) ?? [];
    for (const place of places)
      known.set(place.id, { review: reviewFrom(events, place), at });
    for (const listener of [...listeners]) listener();
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get: (id: string) => known.get(id),
    /** Reads the review with others asked for now, unless it was read a
     * moment ago and after `since` (in seconds). */
    want(place: ReviewPlace, since = 0) {
      const { at = 0 } = known.get(place.id) ?? {};
      if (at > Math.max(now() - FRESH_SECONDS, since)) return;
      wanted.set(place.id, place);
      if (waiting) return;
      waiting = true;
      setTimeout(() => void read().catch(() => {}), TOGETHER_MS);
    },
  };
}

function reviewFrom(
  events: readonly EventData[],
  { owner, dtag, id }: ReviewPlace,
): Review | null {
  const item = events.find((event) => event.id === id);
  const repository = events.find(
    (event) =>
      event.kind === 30617 &&
      event.pubkey === owner &&
      value(event, "d") === dtag,
  );
  if (!item || !repository || value(item, "a") !== `30617:${owner}:${dtag}`)
    return null;
  const status = newestStatuses(
    events,
    [item],
    [owner, ...maintainersOf(repository)],
  ).get(id);
  const refs = events.find(
    (event) => event.kind === 30618 && value(event, "d") === dtag,
  );
  const target = (refs && value(refs, "HEAD"))?.replace("ref: refs/heads/", "");
  const source = value(item, "branch-name");
  return {
    title: subject(item),
    author: item.pubkey,
    repository: value(repository, "name") || dtag,
    state: (status && STATE_OF[status.kind]) ?? "open",
    ...(source ? { source } : {}),
    ...(target ? { target } : {}),
  };
}

const stores = new WeakMap<RelaySession, ReturnType<typeof createReviews>>();
export function reviewsOf(session: RelaySession) {
  const store = stores.get(session) ?? createReviews(session);
  stores.set(session, store);
  return store;
}

const nothing = () => () => {};
/** The review at `place`: undefined until it is read, null when it can't be. */
export function useReview(
  session: RelaySession | undefined,
  { owner, dtag, id }: ReviewPlace,
  /** When the message about it was written, in seconds. */
  since?: number,
): Review | null | undefined {
  const reviews = session && reviewsOf(session);
  const read = () => reviews?.get(id);
  const known = useSyncExternalStore(reviews?.subscribe ?? nothing, read, read);
  useEffect(() => {
    if (!reviews) return;
    const ask = () => {
      if (document.visibilityState === "visible")
        reviews.want({ owner, dtag, id }, since);
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => document.removeEventListener("visibilitychange", ask);
  }, [reviews, owner, dtag, id, since]);
  return known?.review;
}
