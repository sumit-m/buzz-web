/** A SQLite database as a file's view, with the file's own toolbar. */
import { lazy, type ReactNode, Suspense } from "react";
import { LoadingSpinner } from "../../shared/LoadingSpinner";
import { FileToolbar, UnsupportedFile } from "../../viewer/DocumentView";
import viewerStyles from "../../viewer/Viewer.module.css";
import { databaseUrl } from "./client";

const Database = lazy(() => import("./Database"));

export function DatabaseFile({
  download,
  name,
  source,
}: {
  download: string | undefined;
  name: string;
  /** The address of the file's bytes. */
  source: string;
}) {
  const database = databaseUrl(source);
  const under = (children: ReactNode) => (
    <div className={viewerStyles.document}>
      <FileToolbar download={download} name={name} />
      {children}
    </div>
  );
  if (!database) return under(<UnsupportedFile />);
  return (
    <Suspense
      fallback={under(
        <p className="text-body" role="status">
          <LoadingSpinner />
          Loading…
        </p>,
      )}
    >
      <Database
        database={database}
        download={download}
        key={database}
        name={name}
      />
    </Suspense>
  );
}
