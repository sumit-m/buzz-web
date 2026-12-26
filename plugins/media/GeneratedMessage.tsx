/**
 * An agent's message carrying generated images or videos with their `.json`
 * sidecars (mage-agent, imagine-agent): each one boxed at up to 512×720,
 * top-aligned beside its info sidebar, and the sidecar's own file card
 * hidden. The message's other attachments stay with the host.
 */
import { nip19 } from "nostr-tools";
import { useEffect, useState } from "react";
import type { TargetOpener } from "../../src/features/conversation/contracts";
import type { Conversation } from "../../src/features/conversation/service";
import type { ChannelMessage } from "../../src/features/relay/contracts";
import type { RelayData } from "../../src/features/relay/service";
import type { RelaySession } from "../../src/features/relay/session";
import { MessageMarkdown } from "../../src/features/messages/MessageMarkdown";
import { useReferenceDirectory } from "../../src/features/messages/ReferenceText";
import { assetIndex, imageEntries, withEntries } from "../composer/handles";
import { useSavedLocation } from "../files/Location";
import { failureText } from "../files/paths";
import { repoValueFor } from "../files/relocate";
import { usePanels } from "../composer/panels";
import { editTargetFor } from "../composer/state";
import { edit, editTarget, regenerate, type Request } from "./actions";
import {
  canRegenerate,
  type ImageSidecar,
  type MediaPair,
  mediaPairs,
  parseImageSidecar,
} from "./sidecar";
import { Sidebar } from "./Sidebar";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
import { useRelay } from "../shared/relay";
import { SaveMenu } from "./SaveMenu";
import { type SaveTarget, saveCopy } from "./save";
import styles from "./Media.module.css";

export const BOX = { width: 512, height: 720 } as const;

const sidecars = new Map<string, Promise<ImageSidecar | null>>();

function readSidecar(url: string): Promise<ImageSidecar | null> {
  let read = sidecars.get(url);
  if (!read) {
    read = fetch(url)
      .then((response) => (response.ok ? response.text() : null))
      .then((text) => (text === null ? null : parseImageSidecar(text)))
      .catch(() => null);
    read.then((sidecar) => sidecar ?? sidecars.delete(url));
    sidecars.set(url, read);
  }
  return read;
}

function useSidecar(source: string | undefined) {
  const [sidecar, setSidecar] = useState<ImageSidecar | null>(null);
  useEffect(() => {
    if (!source) return;
    let live = true;
    void readSidecar(source).then((value) => live && setSidecar(value));
    return () => {
      live = false;
    };
  }, [source]);
  return sidecar;
}

/** The message text without the media links the boxes stand for, and with
 * bare NIP-27 `nostr:npub…` mentions as `@name`, which the host binds to the
 * `p` tag as a mention chip. A `[@name](nostr:npub…)` link (how `buzz
 * messages send --mention` writes it) is the host's own and stays. */
export function bodyText(
  content: string,
  pairs: readonly MediaPair[],
  name: (pubkey: string) => string | undefined = () => undefined,
) {
  const urls = new Set(
    pairs.flatMap((pair) => [pair.media.url, pair.sidecar.url]),
  );
  return content
    .replace(/!?\[[^\]\n]*\]\(<?([^)\s>]+)>?\)/g, (link, url: string) =>
      urls.has(url) ? "" : link,
    )
    .replace(
      /(?<!\]\(<?)nostr:(npub1[02-9ac-hj-np-z]+)/g,
      (mention, npub: string) => {
        try {
          const decoded = nip19.decode(npub);
          if (decoded.type !== "npub") return mention;
          // Without a profile, the short key the host shows for that person.
          return `@${name(decoded.data) ?? decoded.data.slice(0, 10)}`;
        } catch {
          return mention;
        }
      },
    )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** A prompt without the agent mentions it may open with (older sidecars kept
 * them), so a request made again mentions the agent once. */
export function withoutMentions(prompt: string, names: readonly string[]) {
  let text = prompt.trim();
  for (;;) {
    const lower = text.toLowerCase();
    const name = names.find((candidate) => {
      const mention = `@${candidate.toLowerCase()}`;
      return (
        lower.startsWith(mention) &&
        !/[\p{L}\p{N}_.-]/u.test(text[mention.length] ?? "")
      );
    });
    if (!name) return text;
    text = text.slice(name.length + 1).trimStart();
  }
}

/** Fits `size` inside the box without enlarging it. */
function fitted(
  dimensions: ChannelMessage["attachments"][number]["dimensions"],
) {
  if (!dimensions) return undefined;
  const scale = Math.min(
    BOX.width / dimensions.width,
    BOX.height / dimensions.height,
    1,
  );
  // Not a height, which would stay when a narrow pane takes some of the width.
  return {
    width: Math.round(dimensions.width * scale),
    aspectRatio: `${dimensions.width} / ${dimensions.height}`,
  };
}

/** The agents' names (a mention, never an asset) and the panel that made
 * `sidecar`, with the request Edit and Regenerate make again. */
export function useRequest(
  session: RelaySession,
  sidecar: ImageSidecar,
  author: string | undefined,
) {
  const { panels } = usePanels(session);
  const profiles = session.profiles.snapshot();
  const agents = [...panels.values()].flatMap((panel) => {
    const name = profiles.get(panel.pubkey)?.name;
    return name ? [panel.label, name] : [panel.label];
  });
  const request = ((): Request | null => {
    if (!sidecar.prompt || !canRegenerate(sidecar.origin)) return null;
    const panel = editTargetFor(
      [...panels.values()],
      author ?? null,
      sidecar.values,
    );
    if (!panel) return null;
    const name = profiles.get(panel.pubkey)?.name ?? panel.label;
    return {
      panel,
      name,
      sidecar,
      prompt: withoutMentions(sidecar.prompt, agents),
    };
  })();
  return { panels, agents, request };
}

function Info({
  conversation,
  message,
  pair,
  session,
  sidecar,
  viewer,
}: {
  conversation: Conversation;
  message: ChannelMessage;
  pair: MediaPair;
  session: RelaySession;
  sidecar: ImageSidecar;
  viewer: string | undefined;
}) {
  const media = (url: string) =>
    session.media(url, undefined, message.channelId);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const { panels, agents, request } = useRequest(
    session,
    sidecar,
    message.authorId,
  );
  const savedLocation = useSavedLocation({
    channelId: message.channelId,
    imageName: pair.media.name ?? "",
    session,
    sidecar,
  });
  /** Where it's saved, as the composer's repo value; a first lookup reads
   * each candidate repository, so it gets a moment, and a slower one leaves
   * the request unsaved. */
  const saved = () =>
    Promise.race([
      savedLocation().catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
    ]).then((location) => (location ? repoValueFor(location) : null));
  const index = withEntries(
    assetIndex([...panels.values()].map((panel) => panel.composer)),
    imageEntries(
      (sidecar.origin?.sources ?? []).map((item) => media(item.url) ?? ""),
      "source",
    ),
  );
  const shown = media(pair.media.url);
  const download = shown
    ? {
        url: shown,
        name:
          pair.media.name ||
          (pair.media.url.split(/[?#]/)[0]?.split("/").pop() ?? "media"),
      }
    : undefined;
  const [saving, setSaving] = useState(false);
  const notify = useToastNotification();
  const sidecarUrl = media(pair.sidecar.url);
  const saveTo = (target: SaveTarget, place: string) => {
    if (!download || !sidecarUrl) return;
    setSaving(true);
    const read = (url: string) =>
      fetch(url).then((response) => {
        if (!response.ok) throw new Error("The file couldn't be loaded");
        return response.blob();
      });
    Promise.all([read(download.url), read(sidecarUrl)])
      .then(([file, details]) =>
        saveCopy(target, {
          name: download.name,
          media: file,
          sidecar: details,
          author:
            (viewer && session.profiles.snapshot().get(viewer)?.name) || "Buzz",
          message: sidecar.prompt?.replace(/\s+/g, " ").trim().slice(0, 200),
        }),
      )
      // The picker closed on the choice, so a toast reports the outcome.
      .then((saved) =>
        saved
          ? notify(`Saved to ${place}`, "success")
          : notify(`This file is already in ${place}`, "info"),
      )
      .catch((error: unknown) =>
        notify(`Couldn't save: ${failureText(error)}`, "error"),
      )
      .finally(() => setSaving(false));
  };
  const save = download ? (
    <SaveMenu
      busy={saving}
      channelId={message.channelId}
      onPick={saveTo}
      session={session}
    />
  ) : undefined;
  const actions = request
    ? {
        save,
        download,
        busy,
        notice,
        edit: () => {
          const key = editTarget(message.channelId, message.threadRootId);
          if (!key) {
            setNotice("Open this conversation's message box first, then edit");
            return;
          }
          setNotice(edit(key, request, saved()));
        },
        regenerate: () => {
          setBusy(true);
          setNotice(null);
          saved()
            .then((repo) =>
              regenerate(
                (relay, outgoing) => conversation.publish(relay, outgoing),
                session,
                message.channelId,
                request,
                repo,
              ),
            )
            .then(() => setNotice(`Regenerating with ${request.name}`))
            .catch((error: unknown) =>
              setNotice(
                `Couldn't regenerate: ${error instanceof Error ? error.message : String(error)}`,
              ),
            )
            .finally(() => setBusy(false));
        },
      }
    : { save, download, busy, notice };
  return (
    <Sidebar
      actions={actions}
      agents={agents}
      index={index}
      media={media}
      sidecar={sidecar}
    />
  );
}

function Generated({
  conversation,
  message,
  pair,
  session,
  viewer,
}: {
  conversation: Conversation;
  message: ChannelMessage;
  pair: MediaPair;
  session: RelaySession;
  viewer: string | undefined;
}) {
  const media = (url: string) =>
    session.media(url, undefined, message.channelId);
  const source = media(pair.media.url);
  const sidecar = useSidecar(media(pair.sidecar.url));
  const [viewing, setViewing] = useState(false);
  const size = fitted(pair.media.dimensions);
  const ImageViewer = conversation.ui.ImageViewer;

  return (
    <div className={styles.pair} data-testid="generated-media">
      <div className={styles.box}>
        {pair.media.kind === "video" ? (
          // biome-ignore lint/a11y/useMediaCaption: generated videos carry no captions
          <video
            className={styles.media}
            controls
            playsInline
            poster={
              pair.media.previewUrl ? media(pair.media.previewUrl) : undefined
            }
            preload="metadata"
            src={source}
            style={size}
          />
        ) : (
          <button
            aria-label="Open image"
            className={styles.open}
            onClick={() => setViewing(true)}
            type="button"
          >
            <img
              alt={sidecar?.prompt ?? pair.media.name ?? "Generated image"}
              className={styles.media}
              src={source}
              style={size}
            />
          </button>
        )}
      </div>
      {sidecar ? (
        <Info
          conversation={conversation}
          message={message}
          pair={pair}
          session={session}
          sidecar={sidecar}
          viewer={viewer}
        />
      ) : null}
      {viewing ? (
        <ImageViewer
          name={pair.media.name}
          onClose={() => setViewing(false)}
          src={pair.media.url}
        />
      ) : null}
    </div>
  );
}

export function GeneratedMessage({
  conversation,
  message,
  relay,
  canOpen,
  open,
}: TargetOpener & {
  conversation: Conversation;
  message: ChannelMessage;
  relay: RelayData;
}) {
  const { session, viewer } = useRelay(relay);
  const pairs = mediaPairs(message.attachments);
  const profiles = session?.profiles.snapshot();
  const text = bodyText(
    message.content,
    pairs,
    (pubkey) => profiles?.get(pubkey)?.name,
  );
  // The host's message text, so the requester's `@name` (with its `p` tag)
  // is a mention chip as in any other message.
  const directory = useReferenceDirectory(session ?? undefined);
  return (
    <div className={styles.message}>
      {text ? (
        <MessageMarkdown
          canOpenLink={canOpen}
          directory={directory}
          media={(url) => session?.media(url, undefined, message.channelId)}
          onOpenLink={open}
          // The text is already without its media links (bodyText), so no
          // attachment seams: a seam would read as an edit and unbind the name.
          row={{ ...message, content: text, attachmentSeams: [] }}
          session={session ?? undefined}
        />
      ) : null}
      {session
        ? pairs.map((pair) => (
            <Generated
              conversation={conversation}
              key={pair.media.url}
              message={message}
              pair={pair}
              session={session}
              viewer={viewer}
            />
          ))
        : null}
    </div>
  );
}
