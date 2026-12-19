// Link previews travel with the message: the sender's client reads a linked
// page once (through the folder server) and attaches what the card shows as a
// `link-preview` snapshot tag, its picture uploaded as relay media. Readers
// draw the card from the tag and fetch nothing. The relay checks the tags
// (buzz-relay `validate_link_preview_tags`) and refuses the whole message for
// a bad one, so `snapshotTags` builds only what it accepts:
//   ["link-preview", "snapshot", "1", url, title, site, description,
//    image url, image sha256, icon url, icon sha256]
// with an HTTPS URL written in the message, at most 8, text within its byte
// limits and free of control characters, and media on the relay's own
// `/media/<sha256>.<ext>`.
import { previewCards } from "../../src/features/messages/preview-links";

export type Media = Readonly<{ url: string; sha256: string }>;
export type Snapshot = Readonly<{
  url: string;
  title: string;
  site: string;
  description: string;
  image?: Media;
}>;

const MAX_SNAPSHOTS = 8;
/** The host previews a message's first five links. */
const MAX_CARDS = 5;
const MAX_TITLE = 300;
const MAX_SITE = 100;
const MAX_DESCRIPTION = 1000;
const KEEP_READY = 100;
const KEEP_RECEIVED = 2000;
const MEDIA_EXTENSIONS = ["jpg", "png", "gif", "webp"];

const encoder = new TextEncoder();

/** `value` without control characters (a description keeps its line breaks)
 * and cut to `maxBytes` of UTF-8 on a character boundary. */
export function clip(value: string, maxBytes: number, newlines = false) {
  const clean = value.replace(newlines ? /[^\P{Cc}\n]/gu : /\p{Cc}/gu, " ");
  if (encoder.encode(clean).length <= maxBytes) return clean;
  let out = "";
  let size = 0;
  for (const character of clean) {
    const width = encoder.encode(character).length;
    if (size + width > maxBytes - 3) break;
    out += character;
    size += width;
  }
  return `${out}…`;
}

/** Whether `url` names an image the relay at `origin` stores. */
export function isRelayImage(media: Media, origin: string) {
  let url: URL;
  try {
    url = new URL(media.url);
  } catch {
    return false;
  }
  const match = url.pathname.match(/^\/media\/([0-9a-f]{64})\.([a-z0-9]+)$/);
  return (
    url.origin === new URL(origin).origin &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    match?.[1] === media.sha256 &&
    MEDIA_EXTENSIONS.includes(match[2] ?? "")
  );
}

/** The URL a snapshot names for `url`: as `content` writes it (the host
 * adds a slash to a bare domain) and without its fragment, which the relay
 * refuses. */
export function canonical(url: string, content: string) {
  const bare = url.split("#", 1)[0] ?? "";
  const written = [bare, bare.replace(/\/$/, "")].find((form) =>
    content.includes(form),
  );
  try {
    const parsed = new URL(written ?? "");
    return parsed.protocol === "https:" && !parsed.username && !parsed.password
      ? written
      : undefined;
  } catch {
    return undefined;
  }
}

/** `url` as readers match it against a snapshot's. */
const matchable = (url: string) => {
  try {
    return new URL(url.split("#", 1)[0] ?? "").href;
  } catch {
    return url;
  }
};

const ready = new Map<string, Snapshot>();

/** A link's snapshot, ready to go with the next message that previews it. */
export function keepReady(snapshot: Snapshot) {
  ready.delete(snapshot.url);
  ready.set(snapshot.url, snapshot);
  for (const key of ready.keys()) {
    if (ready.size <= KEEP_READY) break;
    ready.delete(key);
  }
}

export const readySnapshot = (url: string) => ready.get(url);

/** The snapshot tags for the links `content` previews, for those whose
 * snapshot is ready; none for a link written `<url>` or in code. */
export function snapshotTags(content: string, origin: string): string[][] {
  if (!ready.size) return [];
  const seen = new Set<string>();
  const tags: string[][] = [];
  for (const { url } of previewCards(content, [], origin).slice(0, MAX_CARDS)) {
    const snapshot = ready.get(url);
    const named = canonical(url, content);
    if (!snapshot || !named || seen.has(named)) continue;
    seen.add(named);
    const image =
      snapshot.image && isRelayImage(snapshot.image, origin)
        ? snapshot.image
        : undefined;
    tags.push([
      "link-preview",
      "snapshot",
      "1",
      named,
      clip(snapshot.title, MAX_TITLE),
      clip(snapshot.site, MAX_SITE),
      clip(snapshot.description, MAX_DESCRIPTION, true),
      image?.url ?? "",
      image?.sha256 ?? "",
      "",
      "",
    ]);
    if (tags.length === MAX_SNAPSHOTS) break;
  }
  return tags;
}

/** The snapshots an event's tags carry, as the relay accepted them. */
export function readSnapshots(
  tags: readonly (readonly string[])[],
): Snapshot[] {
  if (tags.some((tag) => tag[0] === "link-preview" && tag[1] === "none"))
    return [];
  return tags.flatMap((tag) =>
    tag[0] === "link-preview" &&
    tag[1] === "snapshot" &&
    tag[2] === "1" &&
    tag.length === 11
      ? [
          {
            url: tag[3] ?? "",
            title: tag[4] ?? "",
            site: tag[5] ?? "",
            description: tag[6] ?? "",
            ...(tag[7] && tag[8]
              ? { image: { url: tag[7], sha256: tag[8] } }
              : {}),
          },
        ]
      : [],
  );
}

const received = new Map<string, readonly Snapshot[]>();
/** Links some message carries a snapshot with a picture for. */
const pictured = new Set<string>();
const listeners = new Set<() => void>();

/** Notes the snapshots a message event carries, by its id, as the app
 * folds it into a row (web/app/fold-hooks.ts). */
export function noteSnapshots(
  event: Readonly<{
    id?: string;
    kind: number;
    tags: readonly (readonly string[])[];
  }>,
) {
  if (event.kind !== 9 || !event.id || received.has(event.id)) return;
  const snapshots = readSnapshots(event.tags);
  if (!snapshots.length) return;
  received.set(event.id, snapshots);
  for (const { url, image } of snapshots)
    if (image) pictured.add(matchable(url));
  for (const key of received.keys()) {
    if (received.size <= KEEP_RECEIVED) break;
    received.delete(key);
  }
  for (const listener of listeners) listener();
}

export const receivedSnapshot = (messageId: string, url: string) =>
  received
    .get(messageId)
    ?.find((snapshot) => matchable(snapshot.url) === matchable(url));

/** Whether `url`'s card has a picture to draw large: one some message
 * carries, or the composer's ready snapshot. */
export const hasPicture = (url: string) =>
  pictured.has(matchable(url)) || !!ready.get(url)?.image;

export function onReceived(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Forgets the snapshots waiting to be sent, when the plugin turns off. */
export function forgetReady() {
  ready.clear();
}
