/** A repository or Folder file that isn't an image or video: audio in a
 * player, a PDF in the browser's own viewer, text in its own view, and
 * anything else as a download. */
import { type ReactNode, useEffect, useState } from "react";
import { useColorMode } from "../../src/shared/color-mode";
import { DocumentView } from "../viewer/DocumentView";
import { MAX_TEXT_BYTES, readTextFile, textView } from "../viewer/document";
import type { ImageResolver } from "../viewer/MarkdownFile";
import viewerStyles from "../viewer/Viewer.module.css";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { audioMimeForPath, fileFormat, formatSize } from "./paths";
import styles from "./Files.module.css";

/** A file's bytes, served as `type`. */
export type FileUrl = (type: string) => string;

type Shown =
  | { status: "loading" }
  | { status: "text"; text: string }
  | { status: "binary" }
  | { status: "large" }
  | { status: "error" };

function Note({
  children,
  download,
  name,
}: {
  children: ReactNode;
  download: string | undefined;
  name: string;
}) {
  return (
    <p className="text-body">
      {children}
      {download ? (
        <>
          {" "}
          <a className={styles.link} download={name} href={download}>
            Download
          </a>
        </>
      ) : null}
    </p>
  );
}

function Loading() {
  return (
    <p className="text-body" role="status">
      <LoadingSpinner />
      Loading…
    </p>
  );
}

/** The PDF read whole and shown from a blob URL: the file server serves no
 * PDF type, and the browser's viewer needs one. */
function Pdf({ name, url }: { name: string; url: FileUrl }) {
  const colorMode = useColorMode();
  const source = url("application/octet-stream");
  const [shown, setShown] = useState<string | "error" | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let made: string | undefined;
    setShown(null);
    fetch(source, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("unreadable");
        return response.arrayBuffer();
      })
      .then(
        (bytes) => {
          made = URL.createObjectURL(
            new Blob([bytes], { type: "application/pdf" }),
          );
          setShown(made);
        },
        () => !controller.signal.aborted && setShown("error"),
      );
    return () => {
      controller.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [source]);
  if (shown === "error")
    return (
      <p className="text-body" role="alert">
        The file couldn't be read.
      </p>
    );
  if (!shown) return <Loading />;
  // An object, not a frame: Firefox leaves a blob PDF frame blank on a page
  // a service worker controls.
  return (
    <object
      aria-label={name}
      className={viewerStyles.pdf}
      data={shown}
      data-testid="files-pdf"
      // Firefox's viewer takes the app's light or dark; Chrome's stays dark.
      style={{ colorScheme: colorMode }}
      type="application/pdf"
    >
      <p className="text-body">This browser can't show PDFs here.</p>
    </object>
  );
}

function Text({
  download,
  name,
  resolveImage,
  size,
  url,
}: {
  download: string | undefined;
  name: string;
  resolveImage: ImageResolver | undefined;
  size: number | undefined;
  url: FileUrl;
}) {
  const tooLarge = size !== undefined && size > MAX_TEXT_BYTES;
  const source = url("text/plain");
  const [shown, setShown] = useState<Shown>({ status: "loading" });
  useEffect(() => {
    if (tooLarge) return;
    const controller = new AbortController();
    setShown({ status: "loading" });
    readTextFile(source, controller.signal).then(setShown, () => {
      if (!controller.signal.aborted) setShown({ status: "error" });
    });
    return () => controller.abort();
  }, [source, tooLarge]);
  const status = tooLarge ? "large" : shown.status;
  if (status === "loading") return <Loading />;
  if (status === "error")
    return (
      <p className="text-body" role="alert">
        The file couldn't be read.
      </p>
    );
  if (status === "binary")
    return (
      <Note download={download} name={name}>
        This file can't be shown here.
      </Note>
    );
  if (shown.status !== "text" || tooLarge)
    return (
      <Note download={download} name={name}>
        {size === undefined
          ? "This file is too large to show here."
          : `This file is too large to show here (${formatSize(size)}).`}
      </Note>
    );
  const kind = textView(name);
  return (
    <DocumentView
      download={download}
      image={kind === "svg" ? url("image/svg+xml") : undefined}
      kind={kind}
      name={name}
      resolveImage={resolveImage}
      text={shown.text}
    />
  );
}

export function FileContent({
  download,
  name,
  resolveImage,
  size,
  url,
}: {
  /** A download link, unless the page already shows one. */
  download?: string | undefined;
  name: string;
  /** For Markdown: images it names, relative to the file. */
  resolveImage?: ImageResolver | undefined;
  size?: number | undefined;
  url: FileUrl;
}) {
  const format = fileFormat(name);
  const audio = audioMimeForPath(name);
  if (format === "audio" && audio)
    return (
      // biome-ignore lint/a11y/useMediaCaption: the file's own audio
      <audio
        className={viewerStyles.player}
        controls
        data-testid="files-audio"
        preload="metadata"
        src={url(audio)}
      />
    );
  if (format === "pdf") return <Pdf name={name} url={url} />;
  if (format === "binary")
    return (
      <Note download={download} name={name}>
        This file can't be shown here.
      </Note>
    );
  return (
    <Text
      download={download}
      name={name}
      resolveImage={resolveImage}
      size={size}
      url={url}
    />
  );
}
