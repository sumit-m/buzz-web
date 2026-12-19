import { type CSSProperties, useEffect, useMemo, useState } from "react";
import type { ChannelMessage } from "../../features/relay/contracts";
import { safeMessageUrl } from "../../features/relay/message-content";
import {
  DownloadIcon,
  LayoutColumnsIcon,
  LayoutRowsIcon,
} from "../../shared/design-system/icons";
import { IconButton } from "../../shared/design-system/ui/IconButton";
import { repositoryCommitHref } from "../../../plugins/files/page";
import { SegmentedToggle } from "../../../plugins/shared/SegmentedToggle";
import { LazyDiffViewer as DiffViewer } from "./LazyDiffViewer";
import { type FileData, parsePatch } from "./parse";
import styles from "./Diffs.module.css";

/** `<commit> <description>`, either alone when the other is missing. */
const diffHeading = (
  commit: string | undefined,
  description: string | undefined,
) => [commit?.slice(0, 7), description].filter(Boolean).join(" ");

/** The widest row a patch draws, in characters: its longest line or file
 * name, and its widest line number. */
function patchColumns(files: FileData[] | undefined) {
  let text = 0;
  let line = 0;
  for (const file of files ?? []) {
    text = Math.max(text, file.newPath.length + 8);
    for (const hunk of file.hunks)
      for (const change of hunk.changes) {
        text = Math.max(text, change.content.replaceAll("\t", "    ").length);
        line = Math.max(
          line,
          change.type === "normal"
            ? Math.max(change.oldLineNumber, change.newLineNumber)
            : change.lineNumber,
        );
      }
  }
  return { text, digits: String(line).length };
}

/** A same-page URL for the patch, to download it as a file. */
function usePatchUrl(patch: string) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const made = URL.createObjectURL(
      new Blob([patch], { type: "text/x-diff" }),
    );
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [patch]);
  return url;
}

export function DiffMessage({ message }: { message: ChannelMessage }) {
  const [layout, setLayout] = useState<"unified" | "split">("unified");
  const download = usePatchUrl(message.content);
  const files = useMemo(() => parsePatch(message.content), [message.content]);
  const columns = useMemo(() => patchColumns(files), [files]);
  const meta = message.diff;
  if (!meta) return null;
  const repoUrl = meta.repoUrl ? safeMessageUrl(meta.repoUrl) : undefined;
  const commit = meta.commitSha;
  // LOCAL DIVERGENCE (buzz-web): a clone URL (`….git`) has no commit pages.
  const commitUrl =
    repoUrl &&
    !/\.git\/?$/.test(repoUrl) &&
    commit &&
    /^[0-9a-f]{7,64}$/i.test(commit)
      ? `${repoUrl.replace(/\/$/, "")}/commit/${commit}`
      : undefined;
  // LOCAL DIVERGENCE (buzz-web): a commit in one of this server's
  // repositories opens in Files, in place.
  const filesUrl =
    repoUrl && commit ? repositoryCommitHref(repoUrl, commit) : null;
  const source = commitUrl || repoUrl;
  const title = meta.filePath || "Diff";
  const viewer = { content: message.content, files, filePath: meta.filePath };
  const warning = meta.truncated && (
    <p className={styles.notice}>
      Diff truncated.{" "}
      {source ? (
        <a href={source} target="_blank" rel="noreferrer noopener">
          View full diff at the source repository
        </a>
      ) : (
        "View the full diff at the source repository."
      )}
    </p>
  );
  // LOCAL DIVERGENCE (buzz-web): the whole diff in the message, without the
  // card, its expand dialog or a height cap: the commit in a pill, the
  // description, the layout toggle and a download, then the files.
  const heading = diffHeading(commit, meta.description) || title;
  return (
    <section
      className={styles.inline}
      data-layout={layout}
      aria-label={`Diff: ${heading}`}
      style={
        {
          "--diff-text-columns": columns.text,
          "--diff-number-columns": columns.digits,
        } as CSSProperties
      }
    >
      <header className={styles.inlineHeader}>
        <p className={styles.inlineHeading}>
          {commit ? (
            <span className={styles.commit}>
              {filesUrl ? (
                <a href={filesUrl}>{commit.slice(0, 7)}</a>
              ) : commitUrl ? (
                <a href={commitUrl} target="_blank" rel="noreferrer noopener">
                  {commit.slice(0, 7)}
                </a>
              ) : (
                commit.slice(0, 7)
              )}
            </span>
          ) : null}
          {commit && meta.description ? " " : null}
          {meta.description || (commit ? null : title)}
        </p>
        <div className={styles.inlineTools}>
          <SegmentedToggle<"unified" | "split">
            label="Diff layout"
            onChange={setLayout}
            options={[
              {
                icon: <LayoutRowsIcon size={16} aria-hidden="true" />,
                label: "Unified",
                value: "unified",
              },
              {
                icon: <LayoutColumnsIcon size={16} aria-hidden="true" />,
                label: "Split",
                value: "split",
              },
            ]}
            value={layout}
          />
          <IconButton
            size="sm"
            aria-label="Download patch"
            title="Download patch"
            icon={<DownloadIcon size={16} aria-hidden="true" />}
            disabled={!download}
            onClick={() => {
              if (!download) return;
              Object.assign(document.createElement("a"), {
                href: download,
                download: `${commit?.slice(0, 7) || "changes"}.patch`,
              }).click();
            }}
          />
        </div>
      </header>
      <DiffViewer {...viewer} viewType={layout} />
      {warning}
    </section>
  );
}
