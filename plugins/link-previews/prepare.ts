// Readies a link's snapshot while it is in the composer: the page read, then
// its picture uploaded as relay media. The work outlives the draft's card, so
// a message held for its cards (see `holdForCards`) still gets them after the
// composer clears.
import type { Loader } from "../../src/bundled/link-previews/loader";
import type { RelaySession } from "../../src/features/relay/session";
import { previewCards } from "../../src/features/messages/preview-links";
import type { OutgoingMessage } from "../../src/features/messages/outgoing-message";
import { readPicture } from "./host";
import { claimsLink } from "./links";
import { relayPicture } from "./picture";
import { keepReady, readySnapshot, type Snapshot } from "./snapshots";

type Upload = NonNullable<
  NonNullable<RelaySession["attachments"]>["uploadForNewChat"]
>;

const running = new Map<string, Promise<void>>();

/** Starts readying `url`'s snapshot, once while it runs. */
export function prepare(
  url: string,
  loader: Loader,
  upload: Upload | undefined,
) {
  if (readySnapshot(url)?.image || running.has(url)) return;
  const page = loader.page(url);
  const job = (async () => {
    const found = await page.value;
    if (!found) return;
    const text = {
      url,
      title: found.title,
      site: found.siteName ?? "",
      description: found.description ?? "",
    };
    // Ready without its picture at once, for a message sent straight away.
    keepReady(text);
    if (!found.image || !upload) return;
    const picture = await readPicture(found.image).catch(() => null);
    const file = picture && (await relayPicture(picture));
    if (!file) return;
    const uploaded = await upload(file, new AbortController().signal).catch(
      (error: unknown) => {
        console.warn("Link preview image upload failed", error);
        return undefined;
      },
    );
    if (uploaded) {
      const image: Snapshot["image"] = {
        url: uploaded.url,
        sha256: uploaded.sha256,
      };
      keepReady({ ...text, image });
    }
  })()
    .catch(() => {})
    .finally(() => {
      page.release();
      running.delete(url);
    });
  running.set(url, job);
}

/** How long a message waits for its cards before it goes without them. */
export const HOLD_MS = 3000;

const queues = new Map<string, Promise<void>>();

/** Holds `message` while a link's card it previews is still being readied,
 * then publishes it, at most `HOLD_MS` later, with whatever is ready. Later
 * messages in the channel queue behind it, so none overtakes another. False
 * when there is nothing to wait for. */
export function holdForCards(
  message: OutgoingMessage,
  origin: string,
  start: (url: string) => void,
  publish: (message: OutgoingMessage) => Promise<unknown>,
) {
  const waits = previewCards(message.text, [], origin)
    .filter(({ url }) => claimsLink(url))
    .flatMap(({ url }) => {
      start(url);
      return running.get(url) ?? [];
    });
  const queued = queues.get(message.channelId);
  if (!waits.length && !queued) return false;
  const run = (queued ?? Promise.resolve())
    .then(() =>
      Promise.race([
        Promise.allSettled(waits),
        new Promise((done) => setTimeout(done, HOLD_MS)),
      ]),
    )
    .then(() => publish(message))
    .then(
      () => {},
      (error: unknown) => console.warn("A held message failed to send", error),
    );
  queues.set(message.channelId, run);
  void run.finally(() => {
    if (queues.get(message.channelId) === run) queues.delete(message.channelId);
  });
  return true;
}
