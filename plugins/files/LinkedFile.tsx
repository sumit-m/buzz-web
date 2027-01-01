/** A chat's link to one file of a Folder or repository: a card under the
 * message, whose eye opens the file beside the chat. The link itself opens
 * the Files page. */
import { useEffect, useState } from "react";
import type { LinkPreviewProps } from "../../src/features/conversation/contracts";
import type { RelayData } from "../../src/features/relay/service";
import type { RelaySession } from "../../src/features/relay/session";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { useRelaySession } from "../shared/relay";
import { DocumentCard } from "../shared/documents/DocumentCard";
import { DocumentPanel } from "../shared/documents/DocumentPanel";
import { useIsShown } from "../shared/documents/shown";
import { FileContent } from "./FileContent";
import { linkedIn, parseFilesLink } from "./FilesLink";
import { sharedItems, sharedSnapshot } from "./listings";
import {
  fileFormat,
  fileName,
  folderOf,
  formatSize,
  imageMimeForPath,
  videoMimeForPath,
} from "../shared/file-server/paths";
import { folderFile, repositoryFile, type ShownFile } from "./shown-file";

type Place =
  | Readonly<{ folder: string; path: string }>
  | Readonly<{ owner: string; dtag: string; ref?: string; path: string }>;

/** The single file `url` links to, which for something in an archive is the
 * archive, or null: everything else has a card of its own (`LinkCard.tsx`). */
export function linkedPlace(url: string): Place | null {
  const route = parseFilesLink(url);
  if (!route) return null;
  if ("folder" in route) {
    const path = route.archive ?? route.file;
    return path ? { folder: route.folder, path } : null;
  }
  const { owner, dtag, ref } = route;
  const path = route.archive ?? route.path;
  if (!path || path.endsWith("/") || linkedIn(route)) return null;
  return { owner, dtag, path, ...(ref ? { ref } : {}) };
}

/** The side tab's target: not the link itself, which opens Files. */
const TARGET = "buzz-web-file:";
const targetOf = (url: string) => `${TARGET}${url}`;
export const linkedTarget = (target: string) =>
  target.startsWith(TARGET) && linkedPlace(target.slice(TARGET.length))
    ? target.slice(TARGET.length)
    : null;

/** The file at `place`, or null when it isn't there. */
async function findFile(session: RelaySession, place: Place) {
  if ("folder" in place) {
    const dir = folderOf(place.path);
    const items = await sharedItems(session, place.folder, dir);
    const item = items.find(
      ({ name, type }) => type === "file" && name === fileName(place.path),
    );
    return item ? folderFile(place.folder, place.path, item) : null;
  }
  const { owner, dtag, path } = place;
  const { files } = await sharedSnapshot(session, place);
  const file = files.find((candidate) => candidate.path === path);
  return file ? repositoryFile({ owner, dtag }, files, file) : null;
}

type Found =
  | { status: "loading" | "missing" }
  | (ShownFile & { status: "ready" });

function useLinkedFile(session: RelaySession | undefined, url: string): Found {
  const [found, setFound] = useState<Found>({ status: "loading" });
  useEffect(() => {
    const place = linkedPlace(url);
    if (!session || !place) return;
    let live = true;
    setFound({ status: "loading" });
    findFile(session, place).then(
      (file) =>
        live &&
        setFound(file ? { ...file, status: "ready" } : { status: "missing" }),
      () => live && setFound({ status: "missing" }),
    );
    return () => {
      live = false;
    };
  }, [session, url]);
  return found;
}

export function LinkedFileCard({
  opener,
  relay,
  report,
  url,
}: LinkPreviewProps & { relay: RelayData }) {
  const file = useLinkedFile(useRelaySession(relay), url);
  const target = targetOf(url);
  const shown = useIsShown(target);
  const { status } = file;
  useEffect(() => {
    report?.(
      status === "ready" ? "found" : status === "missing" ? "empty" : status,
    );
  }, [report, status]);
  const place = linkedPlace(url);
  // A file that is gone, or out of the reader's reach, leaves its link.
  if (!place || !opener || file.status === "missing") return null;
  const where = "folder" in place ? place.folder : place.dtag;
  const name = fileName(place.path);
  const media = imageMimeForPath(name) ?? videoMimeForPath(name);
  const ready = file.status === "ready" ? file : undefined;
  return (
    <DocumentCard
      testId="files-link-card"
      name={name}
      detail={
        ready?.size === undefined
          ? where
          : `${where} · ${formatSize(ready.size)}`
      }
      picture={
        ready && media
          ? { key: ready.version, url: ready.url(media) }
          : undefined
      }
      loading={!ready}
      shown={shown}
      onPreview={
        fileFormat(name) !== "binary" && opener.canOpen(target)
          ? () => opener.open(target)
          : undefined
      }
    />
  );
}

export function LinkedFilePanel({
  relay,
  target,
  url,
}: {
  relay: RelayData;
  target: string;
  url: string;
}) {
  const file = useLinkedFile(useRelaySession(relay), url);
  return (
    <DocumentPanel
      name={fileName(linkedPlace(url)?.path ?? "File")}
      target={target}
    >
      {file.status === "ready" ? (
        <FileContent
          beside={file.beside}
          download={file.download}
          name={file.name}
          size={file.size}
          url={file.url}
        />
      ) : (
        <p className="text-body" role="status">
          {file.status === "loading" ? (
            <>
              <LoadingSpinner />
              Loading…
            </>
          ) : (
            "This file is no longer here, or you can't open it."
          )}
        </p>
      )}
    </DocumentPanel>
  );
}
