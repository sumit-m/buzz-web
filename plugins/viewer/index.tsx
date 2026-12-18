/** Attachments opened in a side tab of the conversation, shown as Files
 * shows them: HTML running only its own inline scripts, with no network;
 * JSON and code highlighted; Markdown, CSV and SVG rendered; PDF in the
 * browser's viewer. The browser counterpart of 0.X's in-app HTML viewer
 * docked in the channel panel. */
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import type { AttachmentRendererProps } from "../../src/features/conversation/contracts";
import { usePanelTabTitle } from "../../src/features/panels/PanelWorkspace";
import { FileTextIcon } from "../../src/shared/design-system/icons";
import { formatFileSize } from "../../src/features/messages/FileAttachment";
import type { RelayData } from "../../src/features/relay/service";
import type { PluginModule } from "../../src/plugins/api";
import { communityOrigin, followCommunities } from "../../web/app/community";
import { useRelaySession } from "../shared/relay";
import { DocumentCard } from "./DocumentCard";
import {
  linkedDocument,
  parseViewTarget,
  viewKind,
  viewTarget,
} from "./document";
import { DocumentFromUrl, ToolbarSlot } from "./DocumentView";
import { LinkCard } from "./LinkCard";
import styles from "./Viewer.module.css";

function Attachment(props: AttachmentRendererProps) {
  const { attachment, source } = props;
  const kind = viewKind(attachment.name, attachment.mime);
  if (!kind) return null;
  const name = attachment.name ?? "File";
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

/** The header of the pane showing `panel`'s tab, while that tab is the
 * selected one; null otherwise, or outside a tabbed pane. */
function useSelectedTabHeader(panel: HTMLElement | null) {
  const [header, setHeader] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const tabId = panel
      ?.closest('[role="tabpanel"]')
      ?.getAttribute("aria-labelledby");
    const tab = tabId ? document.getElementById(tabId) : null;
    const owner = tab?.closest<HTMLElement>("header");
    if (!tab || !owner) return;
    const update = () =>
      setHeader(tab.getAttribute("aria-selected") === "true" ? owner : null);
    update();
    const observer = new MutationObserver(update);
    observer.observe(tab, { attributeFilter: ["aria-selected"] });
    return () => {
      observer.disconnect();
      setHeader(null);
    };
  }, [panel]);
  return header;
}

const TAB_ICON = <FileTextIcon size="1rem" aria-hidden="true" />;

/** The side tab: the file's name is the tab's title and its toolbar sits at
 * the end of the tab row, so the file starts right under the tabs, edge to
 * edge. */
function DocumentPanel({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  usePanelTabTitle(name, TAB_ICON);
  const ref = useRef<HTMLDivElement>(null);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setPanel(ref.current), []);
  const header = useSelectedTabHeader(panel);
  return (
    <div className={styles.panel} data-testid="viewer-panel" ref={ref}>
      <ToolbarSlot value={header}>{children}</ToolbarSlot>
    </div>
  );
}

/** A link to a file on this server, opened in the side tab: the
 * file itself needs the signed-in session, so a browser tab can't open it. */
function LinkedDocument({ url, relay }: { url: string; relay: RelayData }) {
  const session = useRelaySession(relay);
  const document = linkedDocument(url, communityOrigin());
  if (!document) return null;
  return (
    <DocumentPanel name={document.name}>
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
        <DocumentPanel name={view.name}>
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
