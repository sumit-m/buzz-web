/**
 * A generated file's repository location and the commits that move or copy
 * it. Ported from 0.X's `generatedImage.ts`; keep them in step. Pure: no
 * React, no network.
 */
import { type SidecarSource, sidecarPathFor } from "../media/sidecar";
import { fileName, folderLabel, folderOf } from "./paths";

export type Repository = Readonly<{
  owner: string;
  dtag: string;
  name: string;
  /** The channel the repository is bound to (`buzz-channel`). */
  channelId: string | null;
}>;

export const repositoryId = (repository: Pick<Repository, "owner" | "dtag">) =>
  `${repository.owner}/${repository.dtag}`;

const same = (a: Repository, b: Repository) =>
  repositoryId(a) === repositoryId(b);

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

/**
 * Where to look for the file and offer to move it: the repository being
 * viewed, the one it was saved to, then the channel's.
 */
export function candidateRepositories(
  all: readonly Repository[],
  {
    channelId,
    current,
    originRepo,
  }: {
    channelId: string | null;
    current: Repository | null;
    originRepo: string | null;
  },
): Repository[] {
  const ordered = [
    current,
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

/**
 * The file among the paths named like it (`preferPath` first, as the copy
 * being viewed), with its sidecar when that sits beside it.
 */
export function locationFromMatches(
  repository: Repository,
  paths: readonly string[],
  imageName: string,
  preferPath: string | null = null,
): FileLocation | null {
  const images = paths.filter((path) => fileName(path) === imageName);
  const imagePath =
    preferPath && images.includes(preferPath) ? preferPath : images[0];
  if (!imagePath) return null;
  const sidecarPath = sidecarPathFor(imagePath);
  return {
    repository,
    imagePath,
    sidecarPath: paths.includes(sidecarPath) ? sidecarPath : null,
  };
}

export type CommitAdd =
  | { path: string; url: string }
  | {
      path: string;
      from: { repository: Repository; path: string };
      /** Skipped when the file isn't there to copy (a source never saved). */
      optional?: boolean;
    };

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

function sourcePaths(sources: readonly SidecarSource[]): string[] {
  const paths = sources.flatMap((source) => sourceRepoPath(source) ?? []);
  return [...new Set(paths)];
}

export type CommitPlan = {
  repository: Repository;
  renames: { from: string; to: string }[];
  adds: CommitAdd[];
  deletes: string[];
  message: string;
};

export type Relocation = {
  commits: CommitPlan[];
  destination: { repository: Repository; imagePath: string };
};

/**
 * The commits that put the file (and its sidecar) in `folder` of `target`:
 * a rename within one repository, a copy then a removal across repositories,
 * or, for a chat file not saved anywhere, a copy of its attachments. Sources
 * go to the target's `.sources/` when it is another repository, and stay in
 * the old one. `null` when it's already there, or there's nothing to copy.
 */
export function planRelocation({
  attachments,
  folder,
  imageName,
  location,
  sources = [],
  target,
}: {
  /** The chat message's file and sidecar uploads. */
  attachments: { imageUrl: string; sidecarUrl: string | null } | null;
  folder: string;
  imageName: string;
  location: FileLocation | null;
  sources?: readonly SidecarSource[];
  target: Repository;
}): Relocation | null {
  const imagePath = `${folder}${imageName}`;
  const sidecarPath = sidecarPathFor(imagePath);
  const destination = { repository: target, imagePath };
  const where = `${target.name}: ${folderLabel(folder)}`;
  if (!location) {
    if (!attachments) return null;
    const adds: CommitAdd[] = [{ path: imagePath, url: attachments.imageUrl }];
    if (attachments.sidecarUrl) {
      adds.push({ path: sidecarPath, url: attachments.sidecarUrl });
    }
    for (const source of sources) {
      const path = sourceRepoPath(source);
      if (path && !adds.some((add) => add.path === path)) {
        adds.push({ path, url: source.url });
      }
    }
    return {
      commits: [
        {
          repository: target,
          renames: [],
          adds,
          deletes: [],
          message: `Add ${imageName} to ${folderLabel(folder)}`,
        },
      ],
      destination,
    };
  }
  const pairs: [string, string][] = [[location.imagePath, imagePath]];
  if (location.sidecarPath) pairs.push([location.sidecarPath, sidecarPath]);
  if (same(location.repository, target)) {
    if (location.imagePath === imagePath) return null;
    return {
      commits: [
        {
          repository: target,
          renames: pairs.map(([from, to]) => ({ from, to })),
          adds: [],
          deletes: [],
          message: `Move ${imageName} to ${folderLabel(folder)}`,
        },
      ],
      destination,
    };
  }
  return {
    commits: [
      {
        repository: target,
        renames: [],
        adds: [
          ...pairs.map(([from, to]) => ({
            path: to,
            from: { repository: location.repository, path: from },
          })),
          ...sourcePaths(sources).map((path) => ({
            path,
            from: { repository: location.repository, path },
            optional: true,
          })),
        ],
        deletes: [],
        message: `Add ${imageName} from ${location.repository.name}`,
      },
      {
        repository: location.repository,
        renames: [],
        adds: [],
        deletes: pairs.map(([from]) => from),
        message: `Move ${imageName} to ${where}`,
      },
    ],
    destination,
  };
}

/** `<owner>/<repo>:<folder>` for the panel's repository control. */
export function repoValueFor(location: FileLocation): string {
  const { repository, imagePath } = location;
  return `${repositoryId(repository)}:${folderOf(imagePath)}`;
}
