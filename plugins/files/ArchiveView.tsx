/**
 * An archive opened like a folder, in a repository or a Folder: the path
 * goes on into it, its folders open, and its files open in the same viewers
 * as any other, each with its own download. The file server reads it
 * (server/files/archives.ts); nothing is unpacked here.
 */
import { type ReactNode, useState } from "react";
import { Button } from "../../src/shared/design-system/ui/Button";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { FileToolbar, ToolbarSlot } from "../viewer/DocumentView";
import { useArchive } from "./archives";
import { FileContent } from "./FileContent";
import {
  existingFolder,
  fileFormat,
  fileName,
  folderEntries,
  folderOf,
  folderTrail,
  imageMimeForPath,
  type RepoFile,
  readViewMode,
  relativePath,
  videoMimeForPath,
  withoutSidecars,
  writeViewMode,
} from "./paths";
import { SectionHeader } from "./RepoParts";
import { entryChanges, readSort, sortEntries, writeSort } from "./sort";
import { FolderDetails, FolderTiles, SortMenu, ViewModeToggle } from "./Tiles";
import styles from "./Files.module.css";

/** A file inside the archive, as `type`. */
export type EntryUrl = (path: string, type: string) => string;

function ArchiveFile({
  download,
  entryUrl,
  file,
  files,
}: {
  download: (path: string) => string;
  entryUrl: EntryUrl;
  file: RepoFile;
  files: readonly RepoFile[];
}) {
  const name = fileName(file.path);
  const format = fileFormat(name);
  const image = format === "image" ? imageMimeForPath(name) : null;
  const video = format === "video" ? videoMimeForPath(name) : null;
  if (image || video)
    return (
      <div className={styles.fileColumn}>
        <FileToolbar download={download(file.path)} name={name} />
        <div className={styles.mediaView}>
          <div className={styles.mediaBox}>
            {image ? (
              <img
                alt={name}
                className={styles.folderMedia}
                src={entryUrl(file.path, image)}
              />
            ) : (
              // biome-ignore lint/a11y/useMediaCaption: an archive's own video
              <video
                className={styles.folderMedia}
                controls
                src={entryUrl(file.path, video ?? "video/mp4")}
              />
            )}
          </div>
        </div>
      </div>
    );
  return (
    <div className={styles.fileView} data-testid="files-file">
      <FileContent
        download={download(file.path)}
        name={name}
        resolveImage={(target) => {
          const path = relativePath(file.path, target);
          const found = path && files.find((item) => item.path === path);
          const type = found && imageMimeForPath(found.path);
          return found && type ? entryUrl(found.path, type) : null;
        }}
        size={file.size}
        url={(type) => entryUrl(file.path, type)}
      />
    </div>
  );
}

export function ArchiveView({
  archive,
  archiveDownload,
  atOutside,
  download,
  entryUrl,
  go,
  icon,
  listUrl,
  path,
  rootLabel,
}: {
  /** The archive's path in the repository or Folder. */
  archive: string;
  archiveDownload: string;
  /** Opens a folder outside the archive; `""` is the top. */
  atOutside(path: string): void;
  /** A file inside, to download. */
  download(path: string): string;
  entryUrl: EntryUrl;
  /** Opens a path inside: `""`, a folder (`a/`) or a file. */
  go(path: string): void;
  icon: ReactNode;
  listUrl: string;
  /** The path inside it. */
  path: string;
  /** The repository's or Folder's name, first in the path. */
  rootLabel: string;
}) {
  const state = useArchive(listUrl);
  const [mode, setMode] = useState(readViewMode);
  const [sort, setSort] = useState(readSort);
  const [toolbarSlot, setToolbarSlot] = useState<HTMLSpanElement | null>(null);
  const ready = state.status === "ready";
  const files = ready ? state.files : [];
  const file = files.find((candidate) => candidate.path === path) ?? null;
  const asked = file
    ? folderOf(path)
    : path && !path.endsWith("/")
      ? `${path}/`
      : path;
  const folder = ready ? existingFolder(files, asked) : asked;
  const dates = ready ? state.dates : null;
  const entries = sortEntries(folderEntries(files, folder), files, dates, sort);
  const changes =
    ready && mode === "details"
      ? entryChanges(entries, files, state.dates, state.last)
      : undefined;
  const counted = mode === "tiles" ? withoutSidecars(entries) : entries;
  const name = fileName(archive);
  const open = (entry: { path: string }) => go(entry.path);

  return (
    <>
      <SectionHeader
        icon={icon}
        plain
        trailing={
          file ? null : (
            <>
              {ready ? (
                <>
                  <SortMenu
                    sort={sort}
                    onChange={(next) => {
                      setSort(next);
                      writeSort(next);
                    }}
                  />
                  <ViewModeToggle
                    mode={mode}
                    onChange={(next) => {
                      setMode(next);
                      writeViewMode(next);
                    }}
                  />
                </>
              ) : null}
              <FileToolbar download={archiveDownload} name={name} />
            </>
          )
        }
        trailingRef={setToolbarSlot}
      >
        <nav aria-label="Folder" className={styles.crumbs}>
          <button
            className={styles.crumbLink}
            onClick={() => atOutside("")}
            type="button"
          >
            {rootLabel}
          </button>
          {folderTrail(folderOf(archive)).map((crumb) => (
            <span className={styles.crumb} key={crumb.path}>
              <span className={styles.subtle}>/</span>
              <button
                className={styles.crumbLink}
                onClick={() => atOutside(crumb.path)}
                type="button"
              >
                {crumb.name}
              </button>
            </span>
          ))}
          <span className={styles.crumb}>
            <span className={styles.subtle}>/</span>
            {folder || file ? (
              <button
                className={styles.crumbLink}
                onClick={() => go("")}
                type="button"
              >
                {name}
              </button>
            ) : (
              <span className={styles.sectionTitle}>{name}</span>
            )}
          </span>
          {folderTrail(folder).map((crumb) => (
            <span className={styles.crumb} key={`in:${crumb.path}`}>
              <span className={styles.subtle}>/</span>
              <button
                className={styles.crumbLink}
                onClick={() => go(crumb.path)}
                type="button"
              >
                {crumb.name}
              </button>
            </span>
          ))}
          {file ? (
            <span className={styles.crumb}>
              <span className={styles.subtle}>/</span>
              <span className={styles.sectionTitle}>
                {file.path.slice(folder.length)}
              </span>
            </span>
          ) : null}
        </nav>
      </SectionHeader>
      {ready && !file ? (
        <p className={styles.countRow}>
          {counted.length} {counted.length === 1 ? "item" : "items"}
        </p>
      ) : null}
      <ToolbarSlot value={toolbarSlot}>
        <div className={styles.filesBody}>
          {state.status === "loading" ? (
            <p className="text-body" role="status">
              <LoadingSpinner />
              Opening archive…
            </p>
          ) : state.status === "error" ? (
            <div role="alert">
              <p className="text-body">{state.message}</p>
              <Button onClick={() => atOutside(folderOf(archive))}>Back</Button>
            </div>
          ) : file ? (
            <ArchiveFile
              download={download}
              entryUrl={entryUrl}
              file={file}
              files={files}
              key={file.path}
            />
          ) : !entries.length ? (
            <p className="text-body" role="status">
              {files.length
                ? "This folder is empty."
                : "This archive is empty."}
            </p>
          ) : mode === "tiles" ? (
            <FolderTiles
              entries={entries}
              onOpen={open}
              thumbnailUrl={(item, type) => entryUrl(item.path, type)}
            />
          ) : (
            <FolderDetails changes={changes} entries={entries} onOpen={open} />
          )}
        </div>
      </ToolbarSlot>
    </>
  );
}
