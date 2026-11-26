/** HTML and JSON attachments opened in a side tab of the conversation: HTML
 * rendered without scripts or network, JSON highlighted. The browser
 * counterpart of 0.X's in-app HTML viewer docked in the channel panel. */
import type { AttachmentRendererProps } from "../../src/features/conversation/contracts";
import type { PluginModule } from "../../src/plugins/api";
import { documentKind, parseViewTarget, viewTarget } from "./document";
import { DocumentFromUrl } from "./DocumentView";
import styles from "./Viewer.module.css";

function Attachment(props: AttachmentRendererProps) {
  const { attachment, FileCard, source } = props;
  const kind = documentKind(attachment.name, attachment.mime);
  if (!FileCard || !kind) return null;
  const target = viewTarget({
    source,
    name: attachment.name ?? (kind === "html" ? "Page" : "JSON"),
    kind,
  });
  return (
    <FileCard
      attachment={attachment}
      onOpenLink={props.open}
      onPreview={() => {
        props.open(target);
      }}
      source={source}
      typeLabel={kind === "html" ? "HTML page" : "JSON file"}
    />
  );
}

export const inject = ["conversation", "panels"];
export const apply: PluginModule["apply"] = (ctx) => {
  ctx.conversation.registerAttachment({
    id: "document",
    title: "HTML and JSON files",
    matches: (attachment) =>
      attachment.kind === "file" &&
      documentKind(attachment.name, attachment.mime) !== null,
    component: Attachment,
  });
  ctx.panels.register({
    id: "document",
    title: "Document",
    channelPlacement: "tab",
    keepOpen: true,
    matches: (target) => parseViewTarget(target, location.origin) !== null,
    component: ({ target }) => {
      const view = parseViewTarget(target, location.origin);
      return view ? (
        <div className={styles.panel} data-testid="viewer-panel">
          <p className="text-heading">{view.name}</p>
          <DocumentFromUrl
            kind={view.kind}
            name={view.name}
            source={view.source}
          />
        </div>
      ) : null;
    },
  });
};
