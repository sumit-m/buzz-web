/** A saved file's request made again in a DM with its agent, as 0.X's
 * `useGeneratedImageActions.ts` did: the sources come from the repository's
 * or Folder's `.sources/` copies, uploaded afresh, so the request still
 * works once the original chat uploads are gone. */
import type { UploadedAttachment } from "../../src/features/relay/attachments";
import type { RelaySession } from "../../src/features/relay/session";
import { type SidecarSource, uploadedFromSource } from "../media/sidecar";
import { blobUrl, readRepository } from "./client";
import { itemUrl } from "./folders";
import { type Repository, sourceRepoPath } from "./relocate";

/** The DM with `agent`, opened (or started) on the relay. */
export function agentDirectMessage(
  session: RelaySession,
  agent: string,
  signal: AbortSignal,
): Promise<string> {
  return session.directMessages.open([agent], signal);
}

/** Each source uploaded to `channelId` from the repository's copy; a source
 * the repository lacks keeps its original upload. */
export async function sourcesFromRepository(
  session: RelaySession,
  repository: Repository,
  sources: readonly SidecarSource[],
  channelId: string,
  signal: AbortSignal,
): Promise<UploadedAttachment[]> {
  if (!sources.length) return [];
  const files = await readRepository(session, repository, signal)
    .then(
      (snapshot) => new Map(snapshot.files.map((file) => [file.path, file])),
    )
    .catch(() => new Map<string, { hash: string }>());
  return uploadAgain(session, sources, channelId, signal, (path, type) => {
    const file = files.get(path);
    return file ? blobUrl(repository, file, type) : null;
  });
}

/** Each source uploaded to `channelId` from the Folder's `.sources/` copy;
 * a source the Folder lacks keeps its original upload. */
export function sourcesFromFolder(
  session: RelaySession,
  folder: string,
  sources: readonly SidecarSource[],
  channelId: string,
  signal: AbortSignal,
): Promise<UploadedAttachment[]> {
  return uploadAgain(session, sources, channelId, signal, (path, type) =>
    itemUrl(folder, path, type),
  );
}

async function uploadAgain(
  session: RelaySession,
  sources: readonly SidecarSource[],
  channelId: string,
  signal: AbortSignal,
  urlOf: (path: string, type: string) => string | null,
): Promise<UploadedAttachment[]> {
  const original = sources.map(uploadedFromSource);
  const upload = session.attachments?.upload;
  if (!sources.length || !upload) return original;
  return Promise.all(
    sources.map(async (source, at) => {
      const path = sourceRepoPath(source);
      const fallback = original[at] as UploadedAttachment;
      const type = source.m ?? fallback.type;
      const url = path ? urlOf(path, type) : null;
      if (!url) return fallback;
      try {
        const response = await fetch(url, { signal });
        if (!response.ok) return fallback;
        const uploaded = await upload(
          new File([await response.blob()], fallback.name, { type }),
          channelId,
          signal,
        );
        return {
          ...uploaded,
          name: fallback.name,
          ...(uploaded.dim || !source.dim ? {} : { dim: source.dim }),
        };
      } catch (error) {
        if (signal.aborted) throw error;
        return fallback;
      }
    }),
  );
}
