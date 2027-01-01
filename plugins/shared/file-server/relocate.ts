/**
 * Where a generated file is saved in a repository, so Edit and Regenerate
 * save there again. Ported from 0.X's `generatedImage.ts`. Pure: no React,
 * no network.
 */
import type { RelaySession } from "../../../src/features/relay/session";
import { value } from "../../../src/features/repos/destinations";
import { fileName, folderOf, sidecarPathFor } from "./paths";

export type Repository = Readonly<{
  owner: string;
  dtag: string;
  name: string;
  /** The channel the repository is bound to (`buzz-channel`). */
  channelId: string | null;
  /** Its channel was deleted: it opens again once moved to another. */
  gone?: true;
  /** What its announcement says it is. */
  description?: string;
}>;

export const repositoryId = (repository: Pick<Repository, "owner" | "dtag">) =>
  `${repository.owner}/${repository.dtag}`;

/** A channel's repositories, as the relay session read them. */
export function fromHome(
  home: ReturnType<RelaySession["repositories"]["peekHome"]>,
  channelId: string,
): Repository[] {
  if (home?.status !== "home") return [];
  return home.repositories.map((entity) => ({
    owner: entity.owner,
    dtag: entity.dtag,
    name: entity.name || entity.dtag,
    channelId: value(entity.event, "buzz-channel") ?? channelId,
    ...(entity.description ? { description: entity.description } : {}),
  }));
}

export type FileLocation = Readonly<{
  repository: Repository;
  imagePath: string;
  /** The `.json` beside the file, when the repository has it. */
  sidecarPath: string | null;
}>;

/** `<owner>/<repo>:<folder>` (or the older `<repo>:<folder>`). */
export function parseRepoValue(
  value: string,
): { owner: string | null; dtag: string; folder: string } | null {
  const colon = value.indexOf(":");
  if (colon < 1) return null;
  const qualified = value.slice(0, colon);
  const slash = qualified.indexOf("/");
  const owner = slash < 0 ? null : qualified.slice(0, slash);
  const dtag = slash < 0 ? qualified : qualified.slice(slash + 1);
  const folder = value
    .slice(colon + 1)
    .replace(/^\/+/, "")
    .replace(/\/*$/, "");
  return dtag ? { owner, dtag, folder: folder ? `${folder}/` : "" } : null;
}

/** The repository an `<owner>/<repo>` (or bare `<repo>`) names. */
export function findRepository(
  repositories: readonly Repository[],
  address: string | null,
): Repository | null {
  if (!address) return null;
  const parsed = parseRepoValue(`${address}:`);
  if (!parsed) return null;
  return (
    repositories.find(
      (repository) =>
        repository.dtag === parsed.dtag &&
        (parsed.owner === null ||
          repository.owner.toLowerCase() === parsed.owner.toLowerCase()),
    ) ?? null
  );
}

/** Where to look for the file: the channel's repositories, the one it was
 * saved to first. */
export function candidateRepositories(
  all: readonly Repository[],
  {
    channelId,
    originRepo,
  }: {
    channelId: string | null;
    originRepo: string | null;
  },
): Repository[] {
  // Only the channel's own: a repository bound elsewhere is another
  // channel's, even when the image was first saved there.
  const own = all.filter((repository) =>
    Boolean(channelId && repository.channelId === channelId),
  );
  const origin = findRepository(own, originRepo);
  return origin ? [origin, ...own.filter((r) => r !== origin)] : own;
}

/** The first of the paths named like the file, with its sidecar when that
 * sits beside it. */
export function locationFromMatches(
  repository: Repository,
  paths: readonly string[],
  imageName: string,
): FileLocation | null {
  const imagePath = paths.find((path) => fileName(path) === imageName);
  if (!imagePath) return null;
  const sidecarPath = sidecarPathFor(imagePath);
  return {
    repository,
    imagePath,
    sidecarPath: paths.includes(sidecarPath) ? sidecarPath : null,
  };
}

/** `<owner>/<repo>:<folder>` for the panel's repository control. */
export function repoValueFor(location: FileLocation): string {
  const { repository, imagePath } = location;
  return `${repositoryId(repository)}:${folderOf(imagePath)}`;
}
