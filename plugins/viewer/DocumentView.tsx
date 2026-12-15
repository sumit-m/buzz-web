/** A text file shown in its own view: an HTML page in a sandboxed frame
 * that runs only its inline scripts, Markdown rendered, CSV as a table, SVG as
 * its picture, each with a Source toggle; JSON formatted and highlighted;
 * anything else as code. With a download link. */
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
} from "../../src/shared/design-system/icons/index";
import { useColorMode } from "../../src/shared/color-mode";
import { saveFile } from "../shared/save-file";
import { CodeFile } from "./CodeFile";
import {
  type DocumentKind,
  jsonTokens,
  MAX_DOCUMENT_BYTES,
  parseDelimited,
  sandboxedHtml,
  type TextView,
} from "./document";
import { type ImageResolver, MarkdownFile } from "./MarkdownFile";
import styles from "./Viewer.module.css";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { SegmentedToggle } from "../shared/SegmentedToggle";

const RENDERED_LABEL: Partial<Record<TextView, string>> = {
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
          The first {shown.length.toLocaleString()} of{" "}
          {body.length.toLocaleString()} rows. Source shows them all.
        </p>
      ) : null}
    </div>
  );
}

function Rendered({
  image,
  kind,
  name,
  resolveImage,
  text,
}: {
  image: string | undefined;
  kind: TextView;
  name: string;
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
          srcDoc={sandboxedHtml(text)}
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

/** The row above a file: its view controls, then a download icon at the
 * right; in the page's `ToolbarSlot` when it has one. Nothing when it has
 * neither controls nor a download. */
export function FileToolbar({
  children,
  download,
  name,
}: {
  children?: ReactNode;
  download?: string | undefined;
  name: string;
}) {
  const slot = useContext(ToolbarSlot);
  if (!children && !download) return null;
  const bar = (
    <div className={styles.toolbar}>
      {children}
      {download ? (
        <a
          aria-label={`Download ${name}`}
          className={styles.download}
          download={name}
          href={download}
          onClick={(event) => {
            event.preventDefault();
            void saveFile(download, name);
          }}
          title={`Download ${name}`}
        >
          <DownloadIcon size={16} aria-hidden="true" />
        </a>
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
  resolveImage,
  text,
}: {
  /** A same-origin URL for the file's bytes. */
  download?: string | undefined;
  /** For SVG: a same-origin URL that serves it as an image. */
  image?: string | undefined;
  kind: TextView;
  name: string;
  resolveImage?: ImageResolver | undefined;
  text: string;
}) {
  const [source, setSource] = useState(false);
  const colorMode = useColorMode();
  const rendered = RENDERED_LABEL[kind];
  return (
    <div
      className={styles.document}
      data-color-mode={colorMode}
      data-testid="viewer-document"
    >
      <FileToolbar download={download} name={name}>
        {rendered ? (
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
        ) : null}
      </FileToolbar>
      {rendered && source ? (
        <CodeFile name={name} text={text} />
      ) : (
        <Rendered
          image={image}
          kind={kind}
          name={name}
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
  kind: DocumentKind;
  name: string;
  source: string;
}) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "ready"; text: string }
    | { status: "error"; message: string }
  >({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetch(source, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("The file could not be read.");
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength > MAX_DOCUMENT_BYTES)
          throw new Error("This file is too large to view.");
        setState({ status: "ready", text: new TextDecoder().decode(bytes) });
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
  if (state.status === "ready")
    return (
      <DocumentView
        download={source}
        kind={kind}
        name={name}
        text={state.text}
      />
    );
  return (
    <p
      className="text-body"
      role={state.status === "error" ? "alert" : "status"}
    >
      {state.status === "error" ? (
        state.message
      ) : (
        <>
          <LoadingSpinner />
          Loading…
        </>
      )}
    </p>
  );
}
