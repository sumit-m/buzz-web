/** A repository or Folder file: a picture or video whole, audio in a
 * player (the app's own, as in messages), a PDF in the browser's own viewer, text in its own view, a
 * SQLite database as its tables, and anything else as a note. Every state keeps the download icon at the top
 * right. */
import {
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import { AudioAttachment } from "../../src/features/messages/AudioAttachment";
import { useColorMode } from "../../src/shared/color-mode";
import {
  DocumentView,
  FileTooLarge,
  FileToolbar,
  Rendered,
  UnsupportedFile,
  useSvgImage,
} from "../viewer/DocumentView";
import {
  MAX_EDIT_BYTES,
  MAX_TEXT_BYTES,
  readTextFile,
  type TextRead,
  type TextView,
  textView,
} from "../viewer/document";
import type { ImageResolver } from "../viewer/MarkdownFile";
import { Media } from "../viewer/Media";
import {
  type FilesBeside,
  type FileUrl,
  withPageFiles,
} from "../viewer/page-files";
import { PdfBlob, usePdfBlob } from "../viewer/Pdf";
import viewerStyles from "../viewer/Viewer.module.css";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { databaseUrl } from "./database/client";
import {
  audioMimeForPath,
  fileFormat,
  imageMimeForPath,
  videoMimeForPath,
} from "./paths";

const Database = lazy(() => import("./database/Database"));

type Shown = { status: "loading" } | { status: "error" } | TextRead;

const UNREADABLE = "Unable to load the file.";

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
 * held in memory. */
function BlobPdf({ name, url }: { name: string; url: FileUrl }) {
  const shown = usePdfBlob(url("application/pdf"));
  if (shown === "error") return <Note alert>{UNREADABLE}</Note>;
  if (!shown) return <Loading />;
  return (
    <PdfBlob
      name={name}
      testId="files-pdf"
      url={shown}
      fallback={<Note>Unable to show PDFs in this browser.</Note>}
    />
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

/** The page `html` with the files it names beside it, or undefined while
 * they are read. */
function usePage(html: string | undefined, beside: FilesBeside | undefined) {
  const [page, setPage] = useState<{ html: string; made: string }>();
  // Callers make a new `beside` on every render; the page is what counts.
  const latest = useRef(beside);
  latest.current = beside;
  useEffect(() => {
    if (html === undefined) return;
    const controller = new AbortController();
    const files = latest.current;
    (files
      ? withPageFiles(html, files, controller.signal)
      : Promise.resolve(html)
    )
      .catch(() => html)
      .then((made) => !controller.signal.aborted && setPage({ html, made }));
    return () => controller.abort();
  }, [html]);
  return page?.html === html ? page?.made : undefined;
}

const besideImage =
  (beside: FilesBeside | undefined): ImageResolver =>
  (target) => {
    const found = beside?.(target);
    const type = found && imageMimeForPath(found.path);
    return found && type ? found.url(type) : null;
  };

/** `text` as the file's own view draws it, before it is saved. */
export function TextPreview({
  beside,
  kind,
  name,
  text,
}: {
  beside: FilesBeside | undefined;
  kind: TextView;
  name: string;
  text: string;
}) {
  const colorMode = useColorMode();
  const page = usePage(kind === "html" ? text : undefined, beside);
  const image = useSvgImage(kind, text);
  if ((kind === "html" && page === undefined) || (kind === "svg" && !image))
    return <Loading />;
  return (
    <div className={viewerStyles.document} data-color-mode={colorMode}>
      <Rendered
        image={image}
        kind={kind}
        name={name}
        page={page}
        resolveImage={besideImage(beside)}
        text={text}
      />
    </div>
  );
}

function Text({
  beside,
  download,
  name,
  onEdit,
  size,
  url,
}: {
  beside: FilesBeside | undefined;
  download: string | undefined;
  name: string;
  onEdit: (() => void) | undefined;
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
  const kind = textView(name);
  const html =
    kind === "html" && shown.status === "text" ? shown.text : undefined;
  const page = usePage(html, beside);
  if (
    !known &&
    shown.status === "text" &&
    (html === undefined || page !== undefined)
  ) {
    return (
      <DocumentView
        download={download}
        image={kind === "svg" ? url("image/svg+xml") : undefined}
        kind={kind}
        name={name}
        onEdit={
          size !== undefined && size <= MAX_EDIT_BYTES ? onEdit : undefined
        }
        page={page}
        resolveImage={besideImage(beside)}
        text={shown.text}
      />
    );
  }
  return (
    <WithToolbar download={download} name={name}>
      {known ? (
        <FileTooLarge limit={MAX_TEXT_BYTES} />
      ) : shown.status === "loading" || shown.status === "text" ? (
        <Loading />
      ) : shown.status === "error" ? (
        <Note alert>{UNREADABLE}</Note>
      ) : shown.status === "binary" ? (
        <UnsupportedFile />
      ) : (
        <FileTooLarge limit={MAX_TEXT_BYTES} />
      )}
    </WithToolbar>
  );
}

export function FileContent({
  beside,
  download,
  name,
  onEdit,
  size,
  url,
}: {
  /** The files a page or Markdown file names, relative to it. */
  beside?: FilesBeside | undefined;
  download: string | undefined;
  name: string;
  /** Opens a text file in the editor. */
  onEdit?: (() => void) | undefined;
  size?: number | undefined;
  url: FileUrl;
}) {
  const format = fileFormat(name);
  const audio = audioMimeForPath(name);
  const media =
    format === "image"
      ? imageMimeForPath(name)
      : format === "video"
        ? videoMimeForPath(name)
        : null;
  const database = format === "database" ? databaseUrl(url("")) : null;
  if (format === "text")
    return (
      <Text
        beside={beside}
        download={download}
        name={name}
        onEdit={onEdit}
        size={size}
        url={url}
      />
    );
  if (database)
    return (
      <Suspense
        fallback={
          <WithToolbar download={download} name={name}>
            <Loading />
          </WithToolbar>
        }
      >
        <Database
          database={database}
          download={download}
          key={database}
          name={name}
        />
      </Suspense>
    );
  return (
    <WithToolbar download={download} name={name}>
      {(format === "image" || format === "video") && media ? (
        <Media kind={format} name={name} source={url(media)} />
      ) : format === "audio" && audio ? (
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
        <UnsupportedFile />
      )}
    </WithToolbar>
  );
}
