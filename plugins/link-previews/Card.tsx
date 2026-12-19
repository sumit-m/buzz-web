import { useEffect, useMemo, useSyncExternalStore } from "react";
import type {
  DraftLinkPreviewProps,
  LinkPreviewProps,
} from "../../src/features/conversation/contracts";
import type { RelayData } from "../../src/features/relay/service";
import { LinkPreview } from "../../src/bundled/link-previews/LinkPreview";
import type { Loader } from "../../src/bundled/link-previews/loader";
import { useRelaySession } from "../shared/relay";
import { LargeCard } from "./LargeCard";
import { prepare } from "./prepare";
import {
  onReceived,
  readySnapshot,
  receivedSnapshot,
  type Snapshot,
} from "./snapshots";

/** The card while the link is in the composer: upstream's, read live. */
export function DraftCard({
  loader,
  relay,
  ...props
}: DraftLinkPreviewProps & { loader: Loader; relay: RelayData }) {
  const session = useRelaySession(relay);
  const upload = session?.attachments?.uploadForNewChat;
  useEffect(
    () => prepare(props.url, loader, upload),
    [props.url, loader, upload],
  );
  const ready = props.size === "large" ? readySnapshot(props.url) : undefined;
  if (ready)
    return (
      <LargeCard
        {...props}
        messageId=""
        snapshot={ready}
        image={ready.image && session?.media(ready.image.url)}
      />
    );
  return <LinkPreview {...props} loader={loader} />;
}

/** A loader that answers with one snapshot, for upstream's card. */
function snapshotLoader(snapshot: Snapshot, image: string | undefined): Loader {
  const page = {
    url: snapshot.url,
    title: snapshot.title,
    ...(snapshot.description ? { description: snapshot.description } : {}),
    ...(snapshot.site ? { siteName: snapshot.site } : {}),
    ...(image ? { image } : {}),
  };
  const none = () => {};
  return {
    available: true,
    peek: () => page,
    peekImage: (src: string) => src,
    page: () => ({ value: Promise.resolve(page), release: none }),
    image: (src: string) => ({ src: Promise.resolve(src), release: none }),
    stop: none,
  } as unknown as Loader;
}

/** The card under a sent message, drawn from the snapshot it carries; none
 * for a message without one. */
export function SentCard({
  relay,
  ...props
}: LinkPreviewProps & { relay: RelayData }) {
  const { messageId, url } = props;
  const snapshot = useSyncExternalStore(onReceived, () =>
    receivedSnapshot(messageId, url),
  );
  const session = useRelaySession(relay);
  const large = props.size === "large";
  const image =
    snapshot?.image &&
    session?.media(snapshot.image.url, large ? undefined : "small");
  const loader = useMemo(
    () => snapshot && snapshotLoader(snapshot, image),
    [snapshot, image],
  );
  if (!snapshot || !loader) return null;
  if (large) return <LargeCard {...props} snapshot={snapshot} image={image} />;
  return <LinkPreview {...props} loader={loader} />;
}
