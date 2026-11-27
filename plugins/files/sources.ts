/** A repository file's request made again in a DM with its agent, as 0.X's
 * `useGeneratedImageActions.ts` did: the sources come from the repository's
 * `.sources/` copies, uploaded afresh, so the request still works once the
 * original chat uploads are gone. */
import type { UploadedAttachment } from "../../src/features/relay/attachments";
import type { RelaySession } from "../../src/features/relay/session";
import { type SidecarSource, uploadedFromSource } from "../media/sidecar";
import { blobUrl, readRepository } from "./client";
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
  const original = sources.map(uploadedFromSource);
  const upload = session.attachments?.upload;
  if (!sources.length || !upload) return original;
  const files = await readRepository(session, repository, signal)
    .then(
      (snapshot) => new Map(snapshot.files.map((file) => [file.path, file])),
    )
    .catch(() => new Map<string, { hash: string }>());
  return Promise.all(
    sources.map(async (source, at) => {
      const path = sourceRepoPath(source);
      const file = path ? files.get(path) : undefined;
      const fallback = original[at] as UploadedAttachment;
      if (!file) return fallback;
      try {
        const type = source.m ?? fallback.type;
        const response = await fetch(blobUrl(repository, file, type), {
          signal,
        });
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
