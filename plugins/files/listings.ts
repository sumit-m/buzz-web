/** Listings read for the cards on screen, shared for a moment: messages often
 * link to several things in one place. */
import type { RelaySession } from "../../src/features/relay/session";
import { readRepository } from "../shared/file-server/client";
import { listItems } from "../shared/file-server/folders";

const KEEP_MS = 30_000;
const reads = new Map<string, Promise<unknown>>();
function shared<T>(key: string, read: () => Promise<T>): Promise<T> {
  const known = reads.get(key) as Promise<T> | undefined;
  if (known) return known;
  const made = read();
  reads.set(key, made);
  setTimeout(() => reads.delete(key), KEEP_MS);
  made.catch(() => reads.delete(key));
  return made;
}

const AT_ONCE = 2;
let running = 0;
const queue: (() => void)[] = [];
/** Runs `read` once fewer than two others are: the browser's worker refuses a
 * third repository read at a time. */
export async function inTurn<T>(read: () => Promise<T>): Promise<T> {
  if (running < AT_ONCE) running++;
  else await new Promise<void>((resolve) => queue.push(resolve));
  try {
    return await read();
  } finally {
    const next = queue.shift();
    if (next) next();
    else running--;
  }
}

export const sharedItems = (
  { scope }: RelaySession,
  folder: string,
  dir: string,
) => shared(JSON.stringify([scope, folder, dir]), () => listItems(folder, dir));

export const sharedSnapshot = (
  session: RelaySession,
  { owner, dtag, ref }: { owner: string; dtag: string; ref?: string },
) =>
  shared(JSON.stringify([session.scope, owner, dtag, ref]), () =>
    readRepository(session, { owner, dtag }, new AbortController().signal, ref),
  );
