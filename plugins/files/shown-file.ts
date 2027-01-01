/** One file of a repository or Folder, wherever it is shown: its bytes, and
 * those of the files a page or Markdown file names relative to it. */
import type { FilesBeside, FileUrl } from "../shared/documents/page-files";
import { blobUrl } from "../shared/file-server/client";
import { downloadUrl, itemUrl } from "../shared/file-server/folders";
import {
  fileName,
  type RepoFile,
  relativePath,
} from "../shared/file-server/paths";
import type { Repository } from "../shared/file-server/relocate";

export type ShownFile = Readonly<{
  name: string;
  size?: number | undefined;
  /** Changes when the file's bytes do. */
  version: string;
  url: FileUrl;
  download: string;
  beside: FilesBeside;
}>;

type Repo = Pick<Repository, "owner" | "dtag">;

export const repositoryFilesBeside =
  (repository: Repo, files: readonly RepoFile[], path: string): FilesBeside =>
  (target, from = path) => {
    const at = relativePath(from, target);
    const found = files.find((file) => file.path === at);
    return found
      ? { path: found.path, url: (type) => blobUrl(repository, found, type) }
      : null;
  };

export const folderFilesBeside =
  (folder: string, path: string): FilesBeside =>
  (target, from = path) => {
    const at = relativePath(from, target);
    return at ? { path: at, url: (type) => itemUrl(folder, at, type) } : null;
  };

export const repositoryFile = (
  repository: Repo,
  files: readonly RepoFile[],
  file: RepoFile,
): ShownFile => ({
  name: fileName(file.path),
  size: file.size,
  version: file.hash,
  url: (type) => blobUrl(repository, file, type),
  download: blobUrl(repository, file, "application/octet-stream"),
  beside: repositoryFilesBeside(repository, files, file.path),
});

export const folderFile = (
  folder: string,
  path: string,
  item: Readonly<{ size: number; modified: string }>,
): ShownFile => ({
  name: fileName(path),
  size: item.size,
  version: `${folder}/${path}@${item.modified}`,
  url: (type) => itemUrl(folder, path, type),
  download: downloadUrl(folder, path),
  beside: folderFilesBeside(folder, path),
});
