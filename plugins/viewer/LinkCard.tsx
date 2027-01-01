/** A card under a message for a link in its text to a file the viewer opens, on
 * the selected community's server: the eye opens it in the conversation's side tab, as the
 * attachment card does. */
import { useEffect, useState } from "react";
import type { LinkPreviewProps } from "../../src/features/conversation/contracts";
import { formatFileSize } from "../../src/features/messages/FileAttachment";
import type { RelayData } from "../../src/features/relay/service";
import { useRelaySession } from "../shared/relay";
import { DocumentCard } from "../shared/documents/DocumentCard";
import { communityOrigin } from "../../web/app/community";
import { linkedDocument, viewTarget } from "../shared/documents/document";
import { linkName } from "./link-names";
import { useIsShown } from "../shared/documents/shown";

/** The file's size, from its first byte's answer: the media route reads files
 * and has no way to only ask. */
function useSize(source: string) {
  const [size, setSize] = useState<number>();
  useEffect(() => {
    const controller = new AbortController();
    setSize(undefined);
    fetch(source, {
      headers: { range: "bytes=0-0" },
      signal: controller.signal,
    }).then(
      (response) => {
        const total = Number(
          response.headers.get("content-range")?.split("/")[1],
        );
        if (response.status === 206 && total > 0) setSize(total);
        void response.body?.cancel();
      },
      () => {},
    );
    return () => controller.abort();
  }, [source]);
  return size;
}

function Card({
  document,
  opener,
  source,
}: {
  document: NonNullable<ReturnType<typeof linkedDocument>>;
  opener: NonNullable<LinkPreviewProps["opener"]>;
  source: string;
}) {
  const target = viewTarget({ source, ...document });
  const size = useSize(source);
  return (
    <DocumentCard
      testId="viewer-link-card"
      name={document.name}
      detail={size === undefined ? "Uploaded file" : formatFileSize(size)}
      picture={{ key: source, url: source }}
      shown={useIsShown(target)}
      onPreview={opener.canOpen(target) ? () => opener.open(target) : undefined}
    />
  );
}

export function LinkCard({
  url,
  opener,
  relay,
}: LinkPreviewProps & { relay: RelayData }) {
  const session = useRelaySession(relay);
  const document = linkedDocument(url, communityOrigin(), linkName(url));
  if (!document || !opener) return null;
  return (
    <Card
      document={document}
      opener={opener}
      // The relay's media route needs the signed-in session for private channels.
      source={session?.media(url) ?? url}
    />
  );
}
