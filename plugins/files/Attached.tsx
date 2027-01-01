/** The files attached to a review, or to a commit pushed to it, as a chat
 * shows a message's: a card each, whose eye opens it at the right. */
import { imetaAttachments } from "../../src/features/relay/attachments";
import type { RelaySession } from "../../src/features/relay/session";
import { DocumentCard } from "../shared/documents/DocumentCard";
import { DocumentFromUrl } from "../shared/documents/DocumentView";
import { viewKind } from "../shared/documents/document";
import { useIsShown } from "../shared/documents/shown";
import styles from "./Files.module.css";
import { formatSize } from "../shared/file-server/paths";
import { useTogglePreview } from "./PreviewTabs";

type Attached = ReturnType<typeof imetaAttachments>[number];

/** `text` without the lines that only link to an attached file, which stand
 * in for the cards where an app has none. */
export function withoutAttached(
  text: string,
  tags: readonly (readonly string[])[],
) {
  const urls = imetaAttachments(tags).map(({ url }) => url);
  if (!urls.length) return text;
  return text
    .split("\n")
    .filter((line) => {
      const link = /^!?\[(?:\\.|[^\]\\])*\]\(<?([^)\s>]+)>?\)$/.exec(
        line.trim(),
      )?.[1];
      return !link || !urls.includes(link);
    })
    .join("\n")
    .trimEnd();
}

function AttachedFile({
  file,
  session,
}: {
  file: Attached;
  session: RelaySession;
}) {
  const toggle = useTogglePreview();
  const name = file.name ?? "File";
  const kind = viewKind(name, file.type);
  const source = session.media(file.url) ?? file.url;
  const id = `attached:${file.sha256}`;
  const shown = useIsShown(id);
  return (
    <DocumentCard
      testId="files-attached-card"
      name={name}
      detail={formatSize(file.size)}
      picture={{ key: source, url: source }}
      shown={shown}
      onPreview={
        toggle && kind
          ? () =>
              toggle(
                {
                  id,
                  name,
                  content: (
                    <DocumentFromUrl kind={kind} name={name} source={source} />
                  ),
                },
                shown,
              )
          : undefined
      }
    />
  );
}

export function AttachedFiles({
  session,
  tags,
}: {
  session: RelaySession;
  tags: readonly (readonly string[])[];
}) {
  const files = imetaAttachments(tags);
  if (!files.length) return null;
  return (
    <div className={styles.attached}>
      {files.map((file) => (
        <AttachedFile file={file} key={file.url} session={session} />
      ))}
    </div>
  );
}
