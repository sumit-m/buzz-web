/** A PDF in the browser's own viewer, read whole into a blob first: the
 * file's own address may not say it is a PDF (the relay's media route), and
 * Firefox's viewer won't open one a service worker serves. */
import { useEffect, useState } from "react";
import { useColorMode } from "../../src/shared/color-mode";
import { FileToolbar } from "./DocumentView";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import styles from "./Viewer.module.css";

/** Firefox leaves a blob PDF frame blank on a service-worker page, so it
 * gets an object; other browsers a frame. */
const IN_OBJECT =
  typeof navigator !== "undefined" && navigator.userAgent.includes("Firefox/");

/** The PDF at `source` as a blob URL, null while it loads, or "error". The
 * file is held in memory, never stored. */
export function usePdfBlob(source: string): string | "error" | null {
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
  return shown;
}

/** The PDF from a blob URL, in the browser's viewer. */
export function PdfBlob({
  name,
  url,
  testId,
  fallback,
}: {
  name: string;
  url: string;
  testId: string;
  fallback: React.ReactNode;
}) {
  const colorMode = useColorMode();
  return IN_OBJECT ? (
    <object
      aria-label={name}
      className={styles.pdf}
      data={url}
      data-testid={testId}
      // Firefox's viewer takes the app's light or dark.
      style={{ colorScheme: colorMode }}
      type="application/pdf"
    >
      {fallback}
    </object>
  ) : (
    <iframe
      className={styles.pdf}
      data-testid={testId}
      src={url}
      title={name}
    />
  );
}

/** The PDF at `source` with its download in the toolbar. */
export function PdfFromUrl({ name, source }: { name: string; source: string }) {
  const shown = usePdfBlob(source);
  const colorMode = useColorMode();
  return (
    <div className={styles.document} data-color-mode={colorMode}>
      <FileToolbar download={source} name={name} />
      {shown === "error" ? (
        <p className="text-body" role="alert">
          Unable to load this file.
        </p>
      ) : shown ? (
        <PdfBlob
          name={name}
          testId="viewer-pdf"
          url={shown}
          fallback={
            <p className="text-body">Unable to show PDFs in this browser.</p>
          }
        />
      ) : (
        <p className="text-body" role="status">
          <LoadingSpinner />
          Loading…
        </p>
      )}
    </div>
  );
}
