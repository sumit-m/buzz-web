/** An HTML page rendered in a sandboxed frame (with a Source toggle), or
 * JSON formatted and highlighted, with a download link. */
import { useEffect, useState } from "react";
import { DownloadIcon } from "../../src/shared/design-system/icons/index";
import {
  type DocumentKind,
  jsonTokens,
  MAX_DOCUMENT_BYTES,
  sandboxedHtml,
} from "./document";
import styles from "./Viewer.module.css";
import { LoadingSpinner } from "../shared/LoadingSpinner";

function Json({ text }: { text: string }) {
  const tokens = jsonTokens(text);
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

export function DocumentView({
  download,
  kind,
  name,
  text,
}: {
  /** A same-origin URL for the file's bytes. */
  download?: string | undefined;
  kind: DocumentKind;
  name: string;
  text: string;
}) {
  const [source, setSource] = useState(false);
  return (
    <div className={styles.document} data-testid="viewer-document">
      <div className={styles.toolbar}>
        {kind === "html" ? (
          // biome-ignore lint/a11y/useSemanticElements: a pair of toggle buttons
          <div className={styles.toggle} role="group" aria-label="View">
            <button
              aria-pressed={!source}
              className={styles.toggleButton}
              onClick={() => setSource(false)}
              type="button"
            >
              Page
            </button>
            <button
              aria-pressed={source}
              className={styles.toggleButton}
              data-testid="viewer-source"
              onClick={() => setSource(true)}
              type="button"
            >
              Source
            </button>
          </div>
        ) : null}
        {download ? (
          <a
            aria-label={`Download ${name}`}
            className={styles.download}
            download={name}
            href={download}
            title={`Download ${name}`}
          >
            <DownloadIcon size={16} aria-hidden="true" />
          </a>
        ) : null}
      </div>
      {kind === "json" ? (
        <Json text={text} />
      ) : source ? (
        <pre className={`text-code ${styles.code}`}>{text}</pre>
      ) : (
        <iframe
          className={styles.frame}
          data-testid="viewer-html"
          referrerPolicy="no-referrer"
          sandbox=""
          srcDoc={sandboxedHtml(text)}
          title={name}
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
        if (!response.ok)
          throw new Error(`The file couldn't be read (${response.status})`);
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength > MAX_DOCUMENT_BYTES)
          throw new Error("The file is too large to show; download it instead");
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
