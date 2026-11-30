/**
 * Where a generated file in chat is saved: the repository it names, then
 * the channel's, searched by file name, so Edit and Regenerate save the new
 * one there too. Ported from the lookup half of 0.X's `ImageRepoButton`.
 */
import { useMemo } from "react";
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
