/** Attachments opened in a side tab of the conversation, shown as Files
 * shows them: HTML running only its own inline scripts, with no network;
 * JSON and code highlighted; Markdown, CSV and SVG rendered; PDF in the
 * browser's viewer; pictures and videos whole. The browser counterpart of 0.X's in-app HTML viewer
 * docked in the channel panel. */
import type { AttachmentRendererProps } from "../../src/features/conversation/contracts";
import { formatFileSize } from "../../src/features/messages/FileAttachment";
import type { RelayData } from "../../src/features/relay/service";
import type { PluginModule } from "../../src/plugins/api";
import { communityOrigin, followCommunities } from "../../web/app/community";
import { useRelaySession } from "../shared/relay";
import { DocumentCard } from "../shared/documents/DocumentCard";
import {
  linkedDocument,
  parseViewTarget,
  viewKind,
  viewTarget,
} from "../shared/documents/document";
import { DocumentPanel } from "../shared/documents/DocumentPanel";
import { DocumentFromUrl } from "../shared/documents/DocumentView";
import { LinkCard } from "./LinkCard";
import { linkName } from "./link-names";
import { useIsShown } from "../shared/documents/shown";

function Attachment(props: AttachmentRendererProps) {
  const { attachment, source } = props;
  const kind = viewKind(attachment.name, attachment.mime);
  const name = attachment.name ?? "File";
  const target = kind ? viewTarget({ source, name, kind }) : "";
  const shown = useIsShown(target);
  if (!kind) return null;
  return (
    <DocumentCard
      testId="viewer-attachment-card"
      name={name}
      detail={
        attachment.size !== undefined
          ? formatFileSize(attachment.size)
          : undefined
      }
      picture={source ? { key: source, url: source } : undefined}
      shown={shown}
      onPreview={source ? () => props.open(target) : undefined}
    />
  );
}

/** A link to a file on this server, opened in the side tab: the
 * file itself needs the signed-in session, so a browser tab can't open it. */
function LinkedDocument({ url, relay }: { url: string; relay: RelayData }) {
  const session = useRelaySession(relay);
  const document = linkedDocument(url, communityOrigin(), linkName(url));
  if (!document) return null;
  return (
    <DocumentPanel name={document.name} target={url}>
      <DocumentFromUrl
        kind={document.kind}
        name={document.name}
        source={session?.media(url) ?? url}
      />
    </DocumentPanel>
  );
}

export const inject = ["conversation", "panels", "relay", "communityReader"];
export const apply: PluginModule["apply"] = (ctx) => {
  followCommunities(ctx.communityReader);
  ctx.conversation.registerAttachment({
    id: "document",
    title: "Files the viewer opens",
    matches: (attachment) =>
      attachment.kind === "file" &&
      viewKind(attachment.name, attachment.mime) !== null,
    component: Attachment,
  });
  const { relay } = ctx;
  ctx.conversation.registerLinkPreview({
    id: "document-link",
    title: "Links to files the viewer opens",
    // Ahead of the host's web card for this server's own files.
    order: -1,
    matches: (url) =>
      linkedDocument(url, communityOrigin(), linkName(url)) !== null,
    component: (props) => <LinkCard {...props} relay={relay} />,
  });
  ctx.panels.register({
    id: "document",
    title: "Document",
    channelPlacement: "tab",
    keepOpen: true,
    matches: (target) =>
      parseViewTarget(target, location.origin) !== null ||
      linkedDocument(target, communityOrigin(), linkName(target)) !== null,
    component: ({ target }) => {
      const view = parseViewTarget(target, location.origin);
      if (!view) return <LinkedDocument url={target} relay={relay} />;
      return (
        <DocumentPanel name={view.name} target={target}>
          <DocumentFromUrl
            kind={view.kind}
            name={view.name}
            source={view.source}
          />
        </DocumentPanel>
      );
    },
  });
};
