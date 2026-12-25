/** A chat's link to one file of a Folder or repository: a card under the
 * message, whose eye opens the file beside the chat. The link itself opens
 * the Files page. */
import { useEffect, useState } from "react";
import type { LinkPreviewProps } from "../../src/features/conversation/contracts";
import type { RelayData } from "../../src/features/relay/service";
import type { RelaySession } from "../../src/features/relay/session";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { useRelaySession } from "../shared/relay";
import { DocumentCard } from "../viewer/DocumentCard";
import { DocumentPanel } from "../viewer/DocumentPanel";
import { useIsShown } from "../viewer/shown";
import { readRepository } from "./client";
import { FileContent } from "./FileContent";
import { parseFilesLink } from "./FilesLink";
import { listItems } from "./folders";
import {
  fileFormat,
  fileName,
  folderOf,
  formatSize,
  imageMimeForPath,
  videoMimeForPath,
} from "./paths";
import { folderFile, repositoryFile, type ShownFile } from "./shown-file";

type Place =
  | Readonly<{ folder: string; path: string }>
  | Readonly<{ owner: string; dtag: string; ref?: string; path: string }>;

/** The single file `url` links to, or null: a whole Folder, a directory, an
 * archive or a repository's other pages have no preview. */
export function linkedPlace(url: string): Place | null {
  const route = parseFilesLink(url);
  if (!route || route.archive) return null;
  if ("folder" in route)
    return route.file ? { folder: route.folder, path: route.file } : null;
  const { owner, dtag, ref, path } = route;
  if (!path || path.endsWith("/") || route.tab || route.item || route.commit)
    return null;
  return { owner, dtag, path, ...(ref ? { ref } : {}) };
}

/** The side tab's target: not the link itself, which opens Files. */
const TARGET = "buzz-web-file:";
const targetOf = (url: string) => `${TARGET}${url}`;
export const linkedTarget = (target: string) =>
  target.startsWith(TARGET) && linkedPlace(target.slice(TARGET.length))
    ? target.slice(TARGET.length)
    : null;

/** Listings read for the cards on screen, shared for a moment: messages often
 * link to several files of one place. */
const KEEP_MS = 30_000;
const reads = new Map<string, Promise<unknown>>();
function shared<T>(key: string, read: () => Promise<T>): Promise<T> {
  const known = reads.get(key) as Promise<T> | undefined;
  if (known) return known;
  const made = read();
  reads.set(key, made);
  setTimeout(() => reads.delete(key), KEEP_MS);
  made.catch(() => reads.delete(key));
  return made;
}

/** The file at `place`, or null when it isn't there. */
async function findFile(session: RelaySession, place: Place) {
  const community = session.scope;
  if ("folder" in place) {
    const dir = folderOf(place.path);
    const items = await shared(
      JSON.stringify([community, place.folder, dir]),
      () => listItems(place.folder, dir),
    );
    const item = items.find(
      ({ name, type }) => type === "file" && name === fileName(place.path),
    );
    return item ? folderFile(place.folder, place.path, item) : null;
  }
  const { owner, dtag, ref, path } = place;
  const { files } = await shared(
    JSON.stringify([community, owner, dtag, ref]),
    () =>
      readRepository(
        session,
        { owner, dtag },
        new AbortController().signal,
        ref,
      ),
  );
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
