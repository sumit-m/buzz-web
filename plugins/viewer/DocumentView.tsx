/** A text file shown in its own view: an HTML page in a sandboxed frame
 * that runs only its inline scripts, Markdown rendered, CSV as a table, SVG as
 * its picture, each with a Source toggle; JSON formatted and highlighted;
 * anything else as code. With a download link. */
import { Hint } from "../shared/Hint";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  CodeIcon,
  DownloadIcon,
  EyeIcon,
  FileUnknownIcon,
  PencilSimpleIcon,
} from "../../src/shared/design-system/icons/index";
import { EmptyState } from "../../src/shared/design-system/ui/EmptyState";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { formatFileSize } from "../../src/features/messages/FileAttachment";
import { useColorMode } from "../../src/shared/color-mode";
import { saveFile } from "../shared/save-file";
import { DatabaseFile } from "../files/database/DatabaseFile";
import { CodeFile, type ShownLine } from "./CodeFile";
import {
  type ViewKind,
  jsonTokens,
  MAX_DOCUMENT_BYTES,
  readTextFile,
  parseDelimited,
  type TextView,
  viewerPage,
} from "./document";
import { type ImageResolver, MarkdownFile } from "./MarkdownFile";
import styles from "./Viewer.module.css";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { Media } from "./Media";
import { PdfFromUrl } from "./Pdf";
import { SegmentedToggle } from "../shared/SegmentedToggle";

/** The text views that draw the file as something else than its text. */
export const RENDERED_LABEL: Partial<Record<TextView, string>> = {
  html: "Page",
  markdown: "Preview",
  csv: "Table",
  tsv: "Table",
  svg: "Image",
};

const MAX_TABLE_ROWS = 1000;

function Json({ text }: { text: string }) {
  const tokens = useMemo(() => jsonTokens(text), [text]);
  return (
    <pre className={`text-code ${styles.code}`} data-testid="viewer-json">
      {tokens
        ? tokens.map((token, at) =>
            token.kind === "plain" ? (
              token.text
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed sequence of tokens
              <span className={styles[token.kind]} key={at}>
                {token.text}
              </span>
            ),
          )
        : text}
    </pre>
  );
}

function Table({ text, delimiter }: { text: string; delimiter: string }) {
  const rows = useMemo(
    () => parseDelimited(text, delimiter),
    [text, delimiter],
  );
  const colorMode = useColorMode();
  const [head, ...body] = rows;
  if (!head) return <p className="text-body">This file is empty.</p>;
  const shown = body.slice(0, MAX_TABLE_ROWS);
  return (
    <div className={styles.tableBox}>
      <table
        className={styles.table}
        data-color-mode={colorMode}
        data-testid="viewer-table"
      >
        <thead>
          <tr>
            {head.map((cell, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: columns by position
              <th key={at}>{cell}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rows by position
            <tr key={at}>
              {row.map((cell, column) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: columns by position
                <td key={column}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {body.length > shown.length ? (
        <p className={`text-body ${styles.tableNote}`}>
          Showing the first {shown.length.toLocaleString()} of{" "}
          {body.length.toLocaleString()} rows. Switch to Source to see them all.
        </p>
      ) : null}
    </div>
  );
}

export function Rendered({
  image,
  kind,
  name,
  page,
  resolveImage,
  text,
}: {
  image: string | undefined;
  kind: TextView;
  name: string;
  page: string | undefined;
  resolveImage: ImageResolver | undefined;
  text: string;
}) {
  switch (kind) {
    case "html":
      return (
        <iframe
          className={styles.frame}
          data-testid="viewer-html"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts"
          srcDoc={viewerPage(page ?? text)}
          title={name}
        />
      );
    case "markdown":
      return <MarkdownFile text={text} resolveImage={resolveImage} />;
    case "csv":
      return <Table text={text} delimiter="," />;
    case "tsv":
      return <Table text={text} delimiter={"\t"} />;
    case "svg":
      return image ? (
        <div className={styles.picture}>
          <img alt={name} src={image} />
        </div>
      ) : (
        <CodeFile name={name} text={text} />
      );
    case "json":
      return <Json text={text} />;
    default:
      return <CodeFile name={name} text={text} />;
  }
}

/** Where a page wants file toolbars drawn instead of above the file: the
 * right end of its path row. */
export const ToolbarSlot = createContext<HTMLElement | null>(null);

const DOWNLOAD_INSTEAD =
  "Download the file to open it with a compatible application on your device.";

function NotShown({ title, reason }: { title: string; reason: string }) {
  return (
    <div className={styles.unsupported} role="note">
      <EmptyState
        frame="none"
        icon={<FileUnknownIcon size={24} aria-hidden="true" />}
        title={title}
        description={`${reason} ${DOWNLOAD_INSTEAD}`}
      />
    </div>
  );
}

/** A file in a format the viewers can't show, pointing to its download. */
export function UnsupportedFile() {
  return (
    <NotShown
      title="Unable to display file"
      reason="This file is in an unsupported format and cannot be viewed here."
    />
  );
}

/** A text file past the viewers' limit, pointing to its download. */
export function FileTooLarge({ limit }: { limit: number }) {
  return (
    <NotShown
      title="File too large to view"
      reason={`Files over ${formatFileSize(limit)} cannot be viewed here.`}
    />
  );
}

/** What a page can do with the file on screen, after its view controls in the
 * row above it. */
export const FileActions = createContext<ReactNode>(null);

/** The line a page asks to see in the file on screen: its source opens there. */
export const LineShown = createContext<ShownLine | null>(null);

/** The row above a file: its view controls, then a download icon at the
 * right; in the page's `ToolbarSlot` when it has one. Nothing when it has
 * neither controls nor a download. */
export function FileToolbar({
  children,
  download,
  name,
  view,
}: {
  children?: ReactNode;
  download?: string | undefined;
  name: string;
  /** How the file is shown. */
  view?: ReactNode;
}) {
  const slot = useContext(ToolbarSlot);
  const actions = useContext(FileActions);
  if (!view && !actions && !children && !download) return null;
  const bar = (
    <div className={styles.toolbar}>
      {view}
      {actions}
      {children}
      {download ? (
        <Hint text={`Download ${name}`}>
          <a
            aria-label={`Download ${name}`}
            className={styles.download}
            download={name}
            href={download}
            onClick={(event) => {
              event.preventDefault();
              void saveFile(download, name);
            }}
          >
            <DownloadIcon size={16} aria-hidden="true" />
          </a>
        </Hint>
      ) : null}
    </div>
  );
  return slot ? createPortal(bar, slot) : bar;
}

export function DocumentView({
  download,
  image,
  kind,
  name,
  onEdit,
  page,
  resolveImage,
  text,
}: {
  /** A same-origin URL for the file's bytes. */
  download?: string | undefined;
  /** For SVG: a same-origin URL that serves it as an image. */
  image?: string | undefined;
  kind: TextView;
  name: string;
  /** Opens the file in the editor, for a member who may change it. */
  onEdit?: (() => void) | undefined;
  /** For HTML: the page with its own files put into it, shown for `text`. */
  page?: string | undefined;
  resolveImage?: ImageResolver | undefined;
  text: string;
}) {
  const line = useContext(LineShown);
  const [source, setSource] = useState(line !== null);
  useEffect(() => {
    if (line) setSource(true);
  }, [line]);
  const colorMode = useColorMode();
  const rendered = RENDERED_LABEL[kind];
  return (
    <div
      className={styles.document}
      data-color-mode={colorMode}
      data-testid="viewer-document"
    >
      <FileToolbar
        download={download}
        name={name}
        view={
          rendered ? (
            <SegmentedToggle
              label="View"
              onChange={(view) => setSource(view === "source")}
              options={[
                {
                  icon: <EyeIcon size={16} aria-hidden="true" />,
                  label: rendered,
                  value: "rendered",
                },
                {
                  icon: <CodeIcon size={16} aria-hidden="true" />,
                  label: "Source",
                  testId: "viewer-source",
                  value: "source",
                },
              ]}
              value={source ? "source" : "rendered"}
            />
          ) : null
        }
      >
        {onEdit ? (
          <IconButton
            aria-label={`Edit ${name}`}
            icon={<PencilSimpleIcon size={16} aria-hidden="true" />}
            onClick={onEdit}
            size="sm"
            title="Edit"
            variant="ghost"
          />
        ) : null}
      </FileToolbar>
      {(rendered ? source : line) ? (
        <CodeFile line={line} name={name} text={text} />
      ) : (
        <Rendered
          image={image}
          kind={kind}
          name={name}
          page={page}
          resolveImage={resolveImage}
          text={text}
        />
      )}
    </div>
  );
}

/** The file at `source`, read and shown. */
export function DocumentFromUrl({
  kind,
  name,
  source,
}: {
  kind: ViewKind;
  name: string;
  source: string;
}) {
  if (kind === "pdf") return <PdfFromUrl name={name} source={source} />;
  if (kind === "database")
    return <DatabaseFile download={source} name={name} source={source} />;
  if (kind === "image" || kind === "video")
    return (
      <div className={styles.document}>
        <FileToolbar download={source} name={name} />
        <Media kind={kind} name={name} source={source} />
      </div>
    );
  return <TextFromUrl kind={kind} name={name} source={source} />;
}

/** An SVG's text as an image URL, for its picture beside the code: shown in
 * an image, where its scripts never run. */
export function useSvgImage(kind: TextView, text: string | undefined) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (kind !== "svg" || text === undefined) return;
    const made = URL.createObjectURL(
      new Blob([text], { type: "image/svg+xml" }),
    );
    setUrl(made);
    return () => {
      URL.revokeObjectURL(made);
      setUrl(undefined);
    };
  }, [kind, text]);
  return url;
}

function TextFromUrl({
  kind,
  name,
  source,
}: {
  kind: TextView;
  name: string;
  source: string;
}) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "ready"; text: string }
    | { status: "error"; message: string }
    | { status: "unsupported" }
    | { status: "large" }
  >({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    readTextFile(source, controller.signal, MAX_DOCUMENT_BYTES)
      .then((read) => {
        if (read.status === "large") setState({ status: "large" });
        else if (read.status === "binary") setState({ status: "unsupported" });
        else setState({ status: "ready", text: read.text });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setState({
            status: "error",
            message: error instanceof Error ? error.message : String(error),
          });
      });
    return () => controller.abort();
  }, [source]);
  const image = useSvgImage(
    kind,
    state.status === "ready" ? state.text : undefined,
  );
  if (state.status === "ready")
    return (
      <DocumentView
        download={source}
        image={image}
        kind={kind}
        name={name}
        text={state.text}
      />
    );
  if (state.status !== "loading")
    return (
      <div className={styles.document}>
        <FileToolbar download={source} name={name} />
        {state.status === "unsupported" ? (
          <UnsupportedFile />
        ) : state.status === "large" ? (
          <FileTooLarge limit={MAX_DOCUMENT_BYTES} />
        ) : (
          <p className="text-body" role="alert">
            {state.message}
          </p>
        )}
      </div>
    );
  return (
    <p className="text-body" role="status">
      <LoadingSpinner />
      Loading…
    </p>
  );
}
