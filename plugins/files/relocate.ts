/**
 * Where a generated file is saved in a repository, so Edit and Regenerate
 * save there again. Ported from 0.X's `generatedImage.ts`. Pure: no React,
 * no network.
 */
import { type SidecarSource, sidecarPathFor } from "../media/sidecar";
import { fileName, folderOf } from "./paths";

export type Repository = Readonly<{
  owner: string;
  dtag: string;
  name: string;
  /** The channel the repository is bound to (`buzz-channel`). */
  channelId: string | null;
}>;

export const repositoryId = (repository: Pick<Repository, "owner" | "dtag">) =>
  `${repository.owner}/${repository.dtag}`;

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

/** Where to look for the file: the repository it was saved to, then the
 * channel's. */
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
  const ordered = [
    findRepository(all, originRepo),
    ...all.filter((repository) =>
      Boolean(channelId && repository.channelId === channelId),
    ),
  ];
  const seen = new Set<string>();
  return ordered.filter((repository): repository is Repository => {
    if (!repository || seen.has(repositoryId(repository))) return false;
    seen.add(repositoryId(repository));
    return true;
  });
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

/** The extension a source is saved under; the image agents use the same. */
export function sourceExtension(mime: string | undefined): string {
  switch (mime) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "video/webm":
      return "webm";
    case "video/quicktime":
      return "mov";
    default:
      return mime?.startsWith("video/") ? "mp4" : "jpg";
  }
}

/** Where a repository keeps a source: the sidecar's `path`, else `.sources/<sha256>.<ext>`. */
export function sourceRepoPath(source: SidecarSource): string | null {
  if (source.path) return source.path;
  const sha = source.x?.toLowerCase();
  return sha && /^[0-9a-f]{64}$/.test(sha)
    ? `.sources/${sha}.${sourceExtension(source.m)}`
    : null;
}

/** `<owner>/<repo>:<folder>` for the panel's repository control. */
export function repoValueFor(location: FileLocation): string {
  const { repository, imagePath } = location;
  return `${repositoryId(repository)}:${folderOf(imagePath)}`;
}
