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
  type Crumb,
  Crumbs,
  FolderItems,
  ItemCount,
  useFolderView,
  useViewPrefs,
} from "./listing";
import {
  fileFormat,
  fileName,
  folderOf,
  folderTrail,
  imageMimeForPath,
  type RepoFile,
  relativePath,
  videoMimeForPath,
} from "./paths";
import { SectionHeader } from "./RepoParts";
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
  icon?: ReactNode;
  listUrl: string;
  /** The path inside it. */
  path: string;
  /** The repository's or Folder's name, first in the path. */
  rootLabel: string;
}) {
  const state = useArchive(listUrl);
  const { mode, sort, controls } = useViewPrefs();
  const [toolbarSlot, setToolbarSlot] = useState<HTMLSpanElement | null>(null);
  const ready = state.status === "ready";
  const files = ready ? state.files : [];
  const { file, folder, entries, changes, counted } = useFolderView({
    dates: ready ? state.dates : null,
    files,
    last: ready ? state.last : null,
    mode,
    path,
    ready,
    sort,
  });
  const name = fileName(archive);
  const open = (entry: { path: string }) => go(entry.path);
  const crumbs: Crumb[] = [
    { key: "", label: rootLabel, onClick: () => atOutside("") },
    ...folderTrail(folderOf(archive)).map((crumb) => ({
      key: crumb.path,
      label: crumb.name,
      onClick: () => atOutside(crumb.path),
    })),
    {
      key: archive,
      label: name,
      onClick: folder || file ? () => go("") : undefined,
    },
    ...folderTrail(folder).map((crumb) => ({
      key: `in:${crumb.path}`,
      label: crumb.name,
      onClick: () => go(crumb.path),
    })),
    ...(file
      ? [{ key: file.path, label: file.path.slice(folder.length) }]
      : []),
  ];

  return (
    <>
      <SectionHeader
        icon={icon}
        plain
        trailing={
          file ? null : (
            <>
              {ready ? controls : null}
              <FileToolbar download={archiveDownload} name={name} />
            </>
          )
        }
        trailingRef={setToolbarSlot}
      >
        <Crumbs items={crumbs} />
        {ready && !file ? <ItemCount count={counted.length} /> : null}
      </SectionHeader>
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
          ) : (
            <FolderItems
              changes={changes}
              empty={
                files.length
                  ? "This folder is empty."
                  : "This archive is empty."
              }
              entries={entries}
              mode={mode}
              onOpen={open}
              thumbnailUrl={(item, type) => entryUrl(item.path, type)}
            />
          )}
        </div>
      </ToolbarSlot>
    </>
  );
}
