/** A card under a message for a link in its text to an HTML or JSON file on
 * the selected community's server: the eye opens it in the conversation's side tab, as the
 * attachment card does. */
import type { LinkPreviewProps } from "../../src/features/conversation/contracts";
import type { RelayData } from "../../src/features/relay/service";
import { useRelaySession } from "../media/GeneratedMessage";
import { DocumentCard } from "./DocumentCard";
import { communityOrigin } from "../../web/app/community";
import { linkedDocument, viewTarget } from "./document";

export function LinkCard({
  url,
  opener,
  relay,
}: LinkPreviewProps & { relay: RelayData }) {
  const session = useRelaySession(relay);
  const document = linkedDocument(url, communityOrigin());
  if (!document || !opener) return null;
  // The relay's media route needs the signed-in session for private channels.
  const source = session?.media(url) ?? url;
  const target = viewTarget({ source, ...document });
  return (
    <DocumentCard
      testId="viewer-link-card"
      name={document.name}
      detail={document.kind === "html" ? "HTML page" : "JSON file"}
      canPreview={opener.canOpen(target)}
      onPreview={() => opener.open(target)}
    />
  );
}
