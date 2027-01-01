// Where the repositories are whose announcements don't say so. Only its creator
// can sign an announcement again, so one that someone else moved keeps naming
// the channel it came from, and one of a deleted channel names that. The relay
// tells (buzz-relay `bridge/repo_homes.rs`); reads of announcements get the
// right channel here, before the app goes by it.
import type { EventData } from "../../src/features/relay/events";
import { inCommunity } from "./community";

export type RepositoryHome = Readonly<{
  owner: string;
  dtag: string;
  name: string;
  /** Null once its channel was deleted. */
  channel: string | null;
}>;

const KEEP_MS = 30_000;
let known:
  | { of: string; at: number; homes: Promise<readonly RepositoryHome[]> }
  | undefined;

async function read(url: string): Promise<readonly RepositoryHome[]> {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok)
    throw new Error(`Unable to read the repositories (${response.status})`);
  const answer = (await response.json()) as {
    repositories?: readonly RepositoryHome[];
  };
  return answer.repositories ?? [];
}

/** Those the person may read, or move and delete, in the open community. */
export function repositoryHomes() {
  const of = inCommunity("/api/web/repo/homes");
  if (known?.of !== of || Date.now() - known.at > KEEP_MS) {
    const homes = read(of);
    const reading = { of, at: Date.now(), homes };
    known = reading;
    homes.catch(() => {
      if (known === reading) known = undefined;
    });
  }
  return known.homes;
}

/** After moving or deleting one. */
export const forgetRepositoryHomes = () => {
  known = undefined;
};

/** `events` with each repository's announcement naming the channel it is in. */
export async function atHome<Events extends readonly EventData[]>(
  events: Events,
): Promise<Events> {
  if (!events.some(({ kind }) => kind === 30617)) return events;
  const homes = await repositoryHomes().catch(() => []);
  if (!homes.length) return events;
  return events.map((event) => {
    if (event.kind !== 30617) return event;
    const dtag = event.tags.find(([name]) => name === "d")?.[1];
    const home = homes.find(
      ({ owner, dtag: named }) => owner === event.pubkey && named === dtag,
    );
    if (!home?.channel) return event;
    const rest = event.tags.filter(([name]) => name !== "buzz-channel");
    return { ...event, tags: [...rest, ["buzz-channel", home.channel]] };
  }) as unknown as Events;
}
