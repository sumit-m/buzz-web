/** A repository or Folder file that isn't an image or video: audio in a
 * player (the app's own, as in messages), a PDF in the browser's own viewer, text in its own view, and
 * anything else as a note. Every state keeps the download icon at the top
 * right. */
import { type ReactNode, useEffect, useState } from "react";
import { AudioAttachment } from "../../src/features/messages/AudioAttachment";
import { useColorMode } from "../../src/shared/color-mode";
import { DocumentView, FileToolbar } from "../viewer/DocumentView";
import {
  MAX_TEXT_BYTES,
  readTextFile,
  type TextRead,
  textView,
} from "../viewer/document";
import type { ImageResolver } from "../viewer/MarkdownFile";
import viewerStyles from "../viewer/Viewer.module.css";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { audioMimeForPath, fileFormat, formatSize } from "./paths";

/** A file's bytes, served as `type`. */
export type FileUrl = (type: string) => string;

type Shown = { status: "loading" } | { status: "error" } | TextRead;

const UNREADABLE = "The file could not be read.";
const UNVIEWABLE = "This file format cannot be viewed.";

const tooLarge = (size: number | undefined) =>
  size === undefined
    ? "This file is too large to view."
    : `This file is too large to view (${formatSize(size)}).`;

function Note({ alert, children }: { alert?: boolean; children: ReactNode }) {
  return (
    <p className="text-body" role={alert ? "alert" : undefined}>
      {children}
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

/** Anything but a rendered text file, below the shared toolbar. */
function WithToolbar({
  children,
  download,
  name,
}: {
  children: ReactNode;
  download: string | undefined;
  name: string;
}) {
  const colorMode = useColorMode();
  return (
    <div className={viewerStyles.document} data-color-mode={colorMode}>
      <FileToolbar download={download} name={name} />
      {children}
    </div>
  );
}

/** Firefox's viewer won't open a PDF a service worker serves (the frame
 * stays blank), so Firefox reads the file whole into a blob first. */
const STREAMS_PDF =
  typeof navigator === "undefined" || !navigator.userAgent.includes("Firefox/");

/** The PDF read whole into a blob, for Firefox: no size cap, but the file is
 * held in memory. An object, not a frame: Firefox leaves a blob PDF frame
 * blank on a service-worker page. */
function BlobPdf({ name, url }: { name: string; url: FileUrl }) {
  const colorMode = useColorMode();
  const source = url("application/pdf");
  const [shown, setShown] = useState<string | "error" | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let made: string | undefined;
    setShown(null);
    fetch(source, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("unreadable");
        return response.blob();
      })
      .then(
        (blob) => {
          made = URL.createObjectURL(
            new Blob([blob], { type: "application/pdf" }),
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
  if (shown === "error") return <Note alert>{UNREADABLE}</Note>;
  if (!shown) return <Loading />;
  return (
    <object
      aria-label={name}
      className={viewerStyles.pdf}
      data={shown}
      data-testid="files-pdf"
      // Firefox's viewer takes the app's light or dark.
      style={{ colorScheme: colorMode }}
      type="application/pdf"
    >
      <Note>This browser cannot view PDFs.</Note>
    </object>
  );
}

/** The PDF streamed from the file server into the browser's own viewer,
 * which reads it in ranges: no size cap. A frame, as its load goes through
 * the service worker that serves the file routes; an object's doesn't. */
function Pdf({ name, url }: { name: string; url: FileUrl }) {
  if (!STREAMS_PDF) return <BlobPdf name={name} url={url} />;
  return (
    <iframe
      className={viewerStyles.pdf}
      data-testid="files-pdf"
      src={url("application/pdf")}
      title={name}
    />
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
  const known = size !== undefined && size > MAX_TEXT_BYTES;
  const source = url("text/plain");
  const [shown, setShown] = useState<Shown>({ status: "loading" });
  useEffect(() => {
    if (known) return;
    const controller = new AbortController();
    setShown({ status: "loading" });
    readTextFile(source, controller.signal).then(setShown, () => {
      if (!controller.signal.aborted) setShown({ status: "error" });
    });
    return () => controller.abort();
  }, [source, known]);
  if (!known && shown.status === "text") {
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
  return (
    <WithToolbar download={download} name={name}>
      {known ? (
        <Note>{tooLarge(size)}</Note>
      ) : shown.status === "loading" ? (
        <Loading />
      ) : shown.status === "error" ? (
        <Note alert>{UNREADABLE}</Note>
      ) : shown.status === "binary" ? (
        <Note>{UNVIEWABLE}</Note>
      ) : (
        <Note>{tooLarge(shown.status === "large" ? shown.size : size)}</Note>
      )}
    </WithToolbar>
  );
}

export function FileContent({
  download,
  name,
  resolveImage,
  size,
  url,
}: {
  download: string | undefined;
  name: string;
  /** For Markdown: images it names, relative to the file. */
  resolveImage?: ImageResolver | undefined;
  size?: number | undefined;
  url: FileUrl;
}) {
  const format = fileFormat(name);
  const audio = audioMimeForPath(name);
  if (format === "text")
    return (
      <Text
        download={download}
        name={name}
        resolveImage={resolveImage}
        size={size}
        url={url}
      />
    );
  return (
    <WithToolbar download={download} name={name}>
      {format === "audio" && audio ? (
        <div className={viewerStyles.audio} data-testid="files-audio">
          <AudioAttachment
            allowDownload={false}
            attachment={{ kind: "audio", mime: audio, name, url: url(audio) }}
            source={url(audio)}
          />
        </div>
      ) : format === "pdf" ? (
        <Pdf name={name} url={url} />
      ) : (
        <Note>{UNVIEWABLE}</Note>
      )}
    </WithToolbar>
  );
}
