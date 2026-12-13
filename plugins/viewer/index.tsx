/** HTML and JSON attachments opened in a side tab of the conversation: HTML
 * running only its own inline scripts, with no network; JSON highlighted. The browser
 * counterpart of 0.X's in-app HTML viewer docked in the channel panel. */
import type { AttachmentRendererProps } from "../../src/features/conversation/contracts";
import { formatFileSize } from "../../src/features/messages/FileAttachment";
import type { RelayData } from "../../src/features/relay/service";
import type { PluginModule } from "../../src/plugins/api";
import { communityOrigin, followCommunities } from "../../web/app/community";
import { useRelaySession } from "../media/GeneratedMessage";
import { DocumentCard } from "./DocumentCard";
import {
  documentKind,
  linkedDocument,
  parseViewTarget,
  viewTarget,
} from "./document";
import { DocumentFromUrl } from "./DocumentView";
import { LinkCard } from "./LinkCard";
import styles from "./Viewer.module.css";

function Attachment(props: AttachmentRendererProps) {
  const { attachment, source } = props;
  const kind = documentKind(attachment.name, attachment.mime);
  if (!kind) return null;
  const name = attachment.name ?? (kind === "html" ? "Page" : "JSON");
  const target = viewTarget({ source, name, kind });
  return (
    <DocumentCard
      testId="viewer-attachment-card"
      name={name}
      detail={
        attachment.size !== undefined
          ? formatFileSize(attachment.size)
          : undefined
      }
      canPreview={!!source}
      onPreview={() => props.open(target)}
    />
  );
}

/** A link to this server's HTML or JSON file, opened in the side tab: the
 * file itself needs the signed-in session, so a browser tab can't open it. */
function LinkedDocument({ url, relay }: { url: string; relay: RelayData }) {
  const session = useRelaySession(relay);
  const document = linkedDocument(url, communityOrigin());
  if (!document) return null;
  return (
    <div className={styles.panel} data-testid="viewer-panel">
      <p className="text-heading">{document.name}</p>
      <DocumentFromUrl
        kind={document.kind}
        name={document.name}
        source={session?.media(url) ?? url}
      />
    </div>
  );
}

export const inject = ["conversation", "panels", "relay", "communityReader"];
export const apply: PluginModule["apply"] = (ctx) => {
  followCommunities(ctx.communityReader);
  ctx.conversation.registerAttachment({
    id: "document",
    title: "HTML and JSON files",
    matches: (attachment) =>
      attachment.kind === "file" &&
      documentKind(attachment.name, attachment.mime) !== null,
    component: Attachment,
  });
  const { relay } = ctx;
  ctx.conversation.registerLinkPreview({
    id: "document-link",
    title: "HTML and JSON links",
    // Ahead of the host's web card for this server's own files.
    order: -1,
    matches: (url) => linkedDocument(url, communityOrigin()) !== null,
    component: (props) => <LinkCard {...props} relay={relay} />,
  });
  ctx.panels.register({
    id: "document",
    title: "Document",
    channelPlacement: "tab",
    keepOpen: true,
    matches: (target) =>
      parseViewTarget(target, location.origin) !== null ||
      linkedDocument(target, communityOrigin()) !== null,
    component: ({ target }) => {
      const view = parseViewTarget(target, location.origin);
      if (!view) return <LinkedDocument url={target} relay={relay} />;
      return (
        <div className={styles.panel} data-testid="viewer-panel">
          <p className="text-heading">{view.name}</p>
          <DocumentFromUrl
            kind={view.kind}
            name={view.name}
            source={view.source}
          />
        </div>
      );
    },
  });
};
