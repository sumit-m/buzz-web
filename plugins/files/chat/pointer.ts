/**
 * Where a repository's or Folder's chat is: the channel it runs in and the
 * question that opened it. A pointer, not content, kept in `localStorage` per
 * community, member and subject as 0.X kept its own, so the chat continues across
 * navigation and restarts until it is cleared.
 */
export type ChatPointer = Readonly<{ channelId: string; openerId: string }>;

const PREFIX = "buzz-web.files.repoChat";
const EVENT_ID = /^[0-9a-f]{64}$/;

export const pointerKey = (
  community: string,
  viewer: string,
  subject: string,
) => `${PREFIX}:${community}:${viewer}:${subject}`;

export function parsePointer(raw: string | null): ChatPointer | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<ChatPointer> | null;
    return value &&
      typeof value.channelId === "string" &&
      value.channelId.length > 0 &&
      typeof value.openerId === "string" &&
      EVENT_ID.test(value.openerId)
      ? { channelId: value.channelId, openerId: value.openerId }
      : null;
  } catch {
    return null;
  }
}

/** A chat started before its subject moved channel isn't this channel's. */
export const restorable = (
  pointer: ChatPointer | null,
  boundChannel: string | null,
) => (pointer && pointer.channelId === boundChannel ? pointer : null);

export function readPointer(key: string) {
  try {
    return parsePointer(localStorage.getItem(key));
  } catch {
    return null;
  }
}

export function writePointer(key: string, pointer: ChatPointer | null) {
  try {
    if (pointer) localStorage.setItem(key, JSON.stringify(pointer));
    else localStorage.removeItem(key);
  } catch {
    // The chat still works for this visit.
  }
}
