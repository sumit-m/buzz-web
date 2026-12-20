import type { ChannelMessage } from "../../features/relay/contracts";
import { safeMessageUrl } from "../../features/relay/message-content";
import { repositoryCommitHref } from "../../../plugins/files/page";
import { CommitPill, PatchView } from "../../../plugins/shared/PatchView";
import styles from "./Diffs.module.css";

/** `<commit> <description>`, either alone when the other is missing. */
const diffHeading = (
  commit: string | undefined,
  description: string | undefined,
) => [commit?.slice(0, 7), description].filter(Boolean).join(" ");

export function DiffMessage({ message }: { message: ChannelMessage }) {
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
    <PatchView
      filePath={meta.filePath}
      heading={
        <>
          {commit ? (
            <CommitPill
              hash={commit}
              href={filesUrl ?? commitUrl}
              external={!filesUrl}
            />
          ) : null}
          {commit && meta.description ? " " : null}
          {meta.description || (commit ? null : title)}
        </>
      }
      label={`Diff: ${heading}`}
      name={commit?.slice(0, 7) || "changes"}
      patch={message.content}
    >
      {warning}
    </PatchView>
  );
}
