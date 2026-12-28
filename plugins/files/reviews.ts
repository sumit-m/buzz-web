/** What a repository's reviews and tasks say of themselves, and the messages
 * that announce a review. */
import type { EventData } from "../../src/features/relay/events";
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

type ReviewPlace = Readonly<{ owner: string; dtag: string; id: string }>;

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
/** The link a message is about when it says nothing else: alone, or of a
 * review it announces. */
export const onlyLink = (content: string) => ABOUT.exec(content.trim())?.[1];
