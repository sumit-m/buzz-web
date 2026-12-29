/** A patch drawn whole: a heading line with the Unified/Split toggle and a
 * download, then the files, as wide as the longest line. With `fileAction`, a file
 * with no lines to compare, such as a picture, has a row of its own. A diff message in chat, a
 * commit and a review's changes in Files all draw it. */
import { Hint } from "./Hint";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useMemo,
  useState,
} from "react";
import { LazyDiffViewer as DiffViewer } from "../../src/bundled/diffs/LazyDiffViewer";
import { type FileData, parsePatch } from "../../src/bundled/diffs/parse";
import {
  ArrowRightIcon,
  DownloadIcon,
  LayoutColumnsIcon,
  LayoutRowsIcon,
} from "../../src/shared/design-system/icons/index";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { SegmentedToggle } from "./SegmentedToggle";
import styles from "./PatchView.module.css";
import { patchFiles } from "./patch-files";

/** The widest row a patch draws, in characters: its longest line or file
 * name, and its widest line number. */
function patchColumns(files: FileData[] | undefined) {
  let text = 0;
  let line = 0;
  for (const file of files ?? []) {
    // A moved file is headed by both its paths.
    const heading =
      file.type === "rename"
        ? file.oldPath.length + file.newPath.length + 12
        : file.newPath.length + 8;
    text = Math.max(text, heading);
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

export function patchStats(files: readonly FileData[]) {
  let added = 0;
  let removed = 0;
  for (const file of files)
    for (const hunk of file.hunks)
      for (const change of hunk.changes) {
        if (change.type === "insert") added += 1;
        if (change.type === "delete") removed += 1;
      }
  return { files: files.length, added, removed };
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

/** A commit's short hash in a pill: a link with `href`, a button with
 * `onOpen`, plain text with neither. */
export function CommitPill({
  hash,
  href,
  external,
  onOpen,
}: {
  hash: string;
  href?: string | undefined;
  external?: boolean;
  onOpen?: (() => void) | undefined;
}) {
  const short = hash.slice(0, 7);
  return (
    <span className={styles.commit}>
      {href ? (
        <a
          href={href}
          {...(external
            ? { target: "_blank", rel: "noreferrer noopener" }
            : {})}
        >
          {short}
        </a>
      ) : onOpen ? (
        <Hint text="Open commit">
          <button onClick={onOpen} type="button">
            {short}
          </button>
        </Hint>
      ) : (
        short
      )}
    </span>
  );
}

export function PatchView({
  children,
  fileAction,
  filePath,
  heading,
  label,
  name,
  patch,
  stats = false,
}: {
  /** Under the files, such as a truncation notice. */
  children?: ReactNode;
  /** A control after a file's name, by its path. */
  fileAction?: ((path: string) => ReactNode) | undefined;
  filePath?: string | undefined;
  heading?: ReactNode;
  /** What the patch is, for assistive technology. */
  label: string;
  /** The downloaded file's name, without `.patch`. */
  name: string;
  patch: string;
  /** Files changed, lines added and removed, after the heading. */
  stats?: boolean;
}) {
  const [layout, setLayout] = useState<"unified" | "split">("unified");
  const download = usePatchUrl(patch);
  const files = useMemo(() => parsePatch(patch), [patch]);
  const columns = useMemo(() => patchColumns(files), [files]);
  // The files the diff viewer draws, and the rest, each with its control. It
  // shows the whole patch as text when it can't draw one of its files.
  const { drawn, rest } = useMemo(() => {
    const whole = { patch, files };
    if (!fileAction) return { drawn: whole, rest: [] };
    const all = patchFiles(patch);
    if (!files || all.length !== files.length)
      return { drawn: whole, rest: all };
    const draws = (at: number) =>
      !files[at]?.isBinary && !!files[at]?.hunks.length;
    return {
      drawn: {
        patch: all
          .filter((_, at) => draws(at))
          .map((file) => file.text)
          .join(""),
        files: files.filter((_, at) => draws(at)),
      },
      rest: all.filter((_, at) => !draws(at)),
    };
  }, [patch, files, fileAction]);
  const counted = stats && files?.length ? patchStats(files) : undefined;
  return (
    <section
      className={styles.patch}
      data-layout={layout}
      data-unparsed={files ? undefined : ""}
      data-stats={counted ? "" : undefined}
      aria-label={label}
      style={
        {
          "--diff-text-columns": columns.text,
          "--diff-number-columns": columns.digits,
        } as CSSProperties
      }
    >
      <header className={styles.header}>
        <p className={styles.heading}>
          {heading}
          {counted ? (
            <>
              {heading ? " " : null}
              <span className={styles.stats}>
                <span>
                  {counted.files} {counted.files === 1 ? "file" : "files"}{" "}
                  changed
                </span>
                <span className={styles.added}>+{counted.added}</span>
                <span className={styles.removed}>−{counted.removed}</span>
              </span>
            </>
          ) : null}
        </p>
        <div className={styles.tools}>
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
                download: `${name}.patch`,
              }).click();
            }}
          />
        </div>
      </header>
      {rest.map((file) => (
        <p className={styles.fileRow} key={file.path}>
          <span className={styles.fileName}>
            {file.from ? (
              <>
                <span className={styles.fileFrom}>{file.from}</span>{" "}
                <ArrowRightIcon size={14} aria-label="to" />{" "}
              </>
            ) : null}
            {file.path}
          </span>
          {fileAction?.(file.path)}
          <span className={styles.fileChange}>{file.change}</span>
        </p>
      ))}
      {drawn.files?.length === 0 && rest.length ? null : (
        <DiffViewer
          content={drawn.patch}
          files={drawn.files}
          filePath={filePath}
          viewType={layout}
          fileAction={fileAction}
        />
      )}
      {children}
    </section>
  );
}
