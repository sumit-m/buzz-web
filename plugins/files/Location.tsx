/**
 * Where a generated file in chat is saved: among the channel's repositories
 * (the one it names first), searched by file name, so Edit and Regenerate
 * save the new one there too. A DM has none: Edit and Regenerate there don't
 * save; a solo channel has its own. Ported from the lookup half of 0.X's
 * `ImageRepoButton`.
 */
import { useMemo } from "react";
import { useChannelList } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import type { ImageSidecar } from "../media/sidecar";
import { findLocation } from "./client";
import {
  candidateRepositories,
  type FileLocation,
  repositoryId,
} from "./relocate";
import { useRepositories } from "./repositories";

const LOOKUP_MS = 30_000;
const lookups = new Map<
  string,
  { at: number; found: Promise<FileLocation | null> }
>();

/** Looks the file up when asked; answers are kept for LOOKUP_MS. */
export function useSavedLocation({
  channelId,
  imageName,
  session,
  sidecar,
}: {
  channelId: string;
  imageName: string;
  session: RelaySession;
  sidecar: ImageSidecar;
}) {
  const all = useRepositories(session);
  const list = useChannelList(session.channels);
  const channel =
    list.status === "ready"
      ? (list.channels as readonly { id: string; channelType?: string }[]).find(
          (candidate) => candidate.id === channelId,
        )
      : undefined;
  const saves = channel !== undefined && channel.channelType !== "dm";
  const repositories = useMemo(
    () =>
      candidateRepositories(all, {
        channelId,
        originRepo: sidecar.origin?.repo ?? null,
      }),
    [all, channelId, sidecar.origin?.repo],
  );
  const name = sidecar.values.name ?? imageName;
  const key = `${name}|${repositories.map(repositoryId).join(",")}`;
  return (): Promise<FileLocation | null> => {
    if (!saves) return Promise.resolve(null);
    const kept = lookups.get(key);
    if (kept && Date.now() - kept.at < LOOKUP_MS) return kept.found;
    const found = findLocation(
      session,
      repositories,
      name,
      AbortSignal.timeout(60_000),
    );
    lookups.set(key, { at: Date.now(), found });
    found.catch(() => lookups.delete(key));
    return found;
  };
}
