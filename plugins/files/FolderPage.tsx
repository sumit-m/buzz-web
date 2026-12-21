/**
 * A Folder: the repository file browser without commits, tasks, reviews or
 * branches. Tiles or details with sort and thumbnails, the viewer, and what
 * members do with files: Upload (button or drop), New folder, and each item's
 * Download, Rename (in place), Move to… (or dragging onto a subfolder) and
 * Delete. Everything goes through the folder server (folders.ts); nothing is
 * kept in the browser.
 */
import {
  type CSSProperties,
  type DragEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { RelaySession } from "../../src/features/relay/session";
import {
  FileZipExportIcon,
  ArrowLeftIcon,
  CloudUploadIcon,
  DownloadIcon,
  FolderSimpleIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  PencilSimpleIcon,
  TrashIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { Field } from "../../src/shared/design-system/ui/Field";
import { Input } from "../../src/shared/design-system/ui/Input";
import {
  MenuItem,
  MenuSeparator,
} from "../../src/shared/design-system/ui/Menu";
import {
  type ImageSidecar,
  parseImageSidecar,
  sidecarPathFor,
} from "../media/sidecar";
import { archiveExtension, archiveStem, useArchiveFormats } from "./archives";
import { ArchiveView } from "./ArchiveView";
import { folderLabel, useFolders } from "./FolderList";
import {
  archiveClashes,
  archiveEntryDownloadUrl,
  archiveEntryUrl,
  archiveListUrl,
  cancelExtract,
  countItems,
  deleteItem,
  downloadThroughFrame,
  downloadUrl,
  extractArchive,
  type FolderItem,
  freeName,
  itemUrl,
  listDirs,
  listItems,
  makeFolder,
  moveItem,
  uploadFile,
  validItemName,
} from "./folders";
import { FileToolbar, ToolbarSlot } from "../viewer/DocumentView";
import { FileContent } from "./FileContent";
import { useChannelName } from "./manage";
import { MediaSidebar } from "./MediaSidebar";
import { type MediaSteps, SteppedMedia } from "./SteppedMedia";
import {
  type Entry,
  fileFormat,
  fileName,
  folderOf,
  mediaNeighbours,
  folderTrail,
  formatSize,
  imageMimeForPath,
  relativePath,
  videoMimeForPath,
  withoutSidecars,
} from "./paths";
import { Crumbs, FolderItems, useViewPrefs } from "./listing";
import { SectionHeader } from "./RepoParts";
import type { Change, Sort } from "./sort";
import styles from "./Files.module.css";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { type ChatHost, useChatSide } from "./chat/side";
import { folderSubject } from "./chat/view";

export type FolderRoute = {
  folder: string;
  /** A directory inside it, `a/b/`; the top when absent. */
  path?: string;
  /** A file inside it, shown in the viewer. */
  file?: string;
  /** An archive inside it, opened like a folder; `path` is then the path
   * inside the archive. */
  archive?: string;
};

const seconds = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/** A Folder's items as the repository browser's entries; a directory's path
 * ends in `/`. Hidden names stay out. */
function toEntries(
  folder: string,
  dir: string,
  items: readonly FolderItem[],
): Entry[] {
  return items
    .filter((item) => !item.name.startsWith("."))
    .map((item) =>
      item.type === "dir"
        ? {
            name: item.name,
            path: `${dir}${item.name}/`,
            type: "directory" as const,
            count: item.count ?? 0,
            ...(item.tileCount === undefined
              ? {}
              : { tileCount: item.tileCount }),
          }
        : {
            name: item.name,
            path: `${dir}${item.name}`,
            type: "file" as const,
            file: {
              path: `${dir}${item.name}`,
              // The thumbnail cache's key: a changed file is drawn again.
              hash: `folder:${folder}/${dir}${item.name}@${item.modified}`,
              size: item.size,
            },
          },
    );
}

function sorted(
  entries: readonly Entry[],
  items: ReadonlyMap<string, FolderItem>,
  sort: Sort,
) {
  const sign = sort.direction === "asc" ? 1 : -1;
  const value = (entry: Entry) => {
    const item = items.get(entry.name);
    if (!item) return 0;
    return sort.field === "size" ? item.size : seconds(item.modified);
  };
  return [...entries].sort((left, right) => {
    if (left.type !== right.type) return left.type === "directory" ? -1 : 1;
    const byName = left.name.localeCompare(right.name, undefined, {
      numeric: true,
    });
    if (sort.field === "name") return sign * byName;
    if (sort.field === "size" && left.type === "directory") return byName;
    return sign * (value(left) - value(right)) || byName;
  });
}

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** One file in the viewer: an image or video, a page or JSON as the chat's
 * viewer shows them, text as text, anything else to download. */
/** What a Folder file's media sidebar needs from the page. */
export type FolderMediaContext = Readonly<{
  session: RelaySession;
}>;

/** The image's or video's `.json` sidecar beside it, if it has one. */
function useFolderSidecar(folder: string, path: string, wanted: boolean) {
  const [sidecar, setSidecar] = useState<ImageSidecar | null>(null);
  useEffect(() => {
    setSidecar(null);
    if (!wanted) return;
    let live = true;
    fetch(itemUrl(folder, sidecarPathFor(path), "application/json"))
      .then((response) => (response.ok ? response.text() : ""))
      .then(
        (text) => live && setSidecar(parseImageSidecar(text)),
        () => {},
      );
    return () => {
      live = false;
    };
  }, [folder, path, wanted]);
  return sidecar;
}

function FolderFileView({
  channelId,
  context,
  folder,
  path,
  steps,
}: {
  channelId: string | undefined;
  context: FolderMediaContext;
  folder: string;
  path: string;
  /** To the image or video before and after this one in its folder. */
  steps: MediaSteps;
}) {
  const name = fileName(path);
  const format = fileFormat(name);
  const image = format === "image" ? imageMimeForPath(name) : null;
  const video = format === "video" ? videoMimeForPath(name) : null;
  const sidecar = useFolderSidecar(folder, path, Boolean(image || video));

  return (
    <div className={styles.fileColumn}>
      {image || video ? (
        sidecar ? null : (
          <FileToolbar download={downloadUrl(folder, path)} name={name} />
        )
      ) : null}
      {image || video ? (
        <div
          className={styles.mediaView}
          data-beside={Boolean(sidecar) || undefined}
        >
          <div className={styles.mediaBox}>
            <SteppedMedia steps={steps}>
              {image ? (
                <img
                  alt={name}
                  className={styles.folderMedia}
                  src={itemUrl(folder, path, image)}
                />
              ) : (
                // biome-ignore lint/a11y/useMediaCaption: the folder's own video
                <video
                  className={styles.folderMedia}
                  controls
                  src={itemUrl(folder, path, video ?? undefined)}
                />
              )}
            </SteppedMedia>
          </div>
          {sidecar ? (
            <MediaSidebar
              channelId={channelId}
              download={{ url: downloadUrl(folder, path), name }}
              session={context.session}
              sidecar={sidecar}
            />
          ) : null}
        </div>
      ) : (
        <FileContent
          download={downloadUrl(folder, path)}
          name={name}
          resolveImage={(target) => {
            const found = relativePath(path, target);
            const type = found && imageMimeForPath(found);
            return found && type ? itemUrl(folder, found, type) : null;
          }}
          url={(type) => itemUrl(folder, path, type)}
        />
      )}
    </div>
  );
}

/** Move to…: all the Folder's subfolders, and a box to type any destination;
 * one that doesn't exist is made. */
function MoveDialog({
  entry,
  folder,
  onClose,
  onMoved,
}: {
  entry: Entry | null;
  folder: string;
  onClose(): void;
  onMoved(): void;
}) {
  const [dirs, setDirs] = useState<string[]>([]);
  const [destination, setDestination] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    setError(undefined);
    setDestination("");
    if (!entry) return;
    let live = true;
    listDirs(folder).then(
      (found) => live && setDirs(found),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [entry, folder]);
  if (!entry) return null;
  const from = entry.path.replace(/\/$/, "");
  const target = destination
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);
  const invalid = target.some((part) => !validItemName(part));
  const inside =
    entry.type === "directory" && `${target.join("/")}/`.startsWith(entry.path);
  const move = async () => {
    setPending(true);
    setError(undefined);
    try {
      await moveItem(folder, from, [...target, entry.name].join("/"), true);
      onMoved();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog
      size="compact"
      open
      dismissOnOutsideClick
      footerGap="compact"
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={`Move ${entry.name}`}
      actions={
        <>
          <Button type="button" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="prominent"
            loading={pending}
            disabled={pending || invalid || inside}
            onClick={() => void move()}
          >
            Move
          </Button>
        </>
      }
    >
      <div className={styles.moveList} role="listbox" aria-label="Folders">
        {["", ...dirs].map((dir) => (
          <button
            aria-selected={target.join("/") === dir}
            className={styles.moveRow}
            style={
              { "--depth": dir ? dir.split("/").length : 0 } as CSSProperties
            }
            key={dir || "(top)"}
            onClick={() => setDestination(dir)}
            role="option"
            type="button"
          >
            <FolderOpenIcon size={14} aria-hidden="true" />
            {dir ? fileName(dir) : folder}
          </button>
        ))}
      </div>
      <Field
        label="Destination"
        description="Destination folder is created if it does not exist."
        error={
          invalid
            ? "Folder names cannot start with a dot or hold slashes."
            : inside
              ? "A folder cannot go inside itself."
              : undefined
        }
      >
        <Input
          placeholder="drafts/2026/may"
          value={destination}
          disabled={pending}
          onChange={(event) => setDestination(event.target.value)}
        />
      </Field>
      {error ? (
        <p className={`text-body ${styles.error}`} role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

function DeleteItemDialog({
  entry,
  folder,
  onClose,
  onDeleted,
}: {
  entry: Entry | null;
  folder: string;
  onClose(): void;
  onDeleted(): void;
}) {
  const [files, setFiles] = useState<number>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    setFiles(undefined);
    setError(undefined);
    if (entry?.type !== "directory") return;
    let live = true;
    countItems(folder, entry.path).then(
      (counted) => live && setFiles(counted.files),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [entry, folder]);
  if (!entry) return null;
  const description =
    entry.type === "directory"
      ? `The folder ${entry.name} and its ${files ?? "…"} ${files === 1 ? "file" : "files"} are deleted permanently. They can only be restored from a backup if one exists.`
      : `${entry.name} is deleted permanently. It can only be restored from a backup if one exists.`;
  return (
    <Dialog
      size="compact"
      open
      dismissOnOutsideClick
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={`Delete ${entry.name}?`}
      description={description}
      actions={
        <>
          <Button type="button" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="prominent"
            data-zerox-confirm=""
            loading={pending}
            disabled={pending}
            onClick={async () => {
              setPending(true);
              setError(undefined);
              try {
                await deleteItem(folder, entry.path.replace(/\/$/, ""));
                onDeleted();
              } catch (failure) {
                setError(message(failure));
              } finally {
                setPending(false);
              }
            }}
          >
            {pending ? "Deleting..." : "Delete"}
          </Button>
        </>
      }
    >
      {error ? (
        <p className={`text-body ${styles.error}`} role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

function NewFolderDialog({
  dir,
  folder,
  onClose,
  onMade,
  taken,
}: {
  dir: string;
  folder: string;
  onClose(): void;
  onMade(): void;
  taken: ReadonlySet<string>;
}) {
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const trimmed = name.trim();
  const problem =
    trimmed && !validItemName(trimmed)
      ? "A name cannot start with a dot or hold slashes."
      : taken.has(trimmed)
        ? "That name is already here."
        : undefined;
  const make = async () => {
    setPending(true);
    setError(undefined);
    try {
      await makeFolder(folder, `${dir}${trimmed}`);
      onMade();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog
      size="compact"
      open
      dismissOnOutsideClick
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title="New folder"
      actions={
        <>
          <Button type="button" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="prominent"
            loading={pending}
            disabled={pending || !trimmed || !!problem}
            onClick={() => void make()}
          >
            Create
          </Button>
        </>
      }
    >
      <Field label="Name" error={problem}>
        <Input
          autoFocus
          value={name}
          disabled={pending}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && trimmed && !problem) void make();
          }}
        />
      </Field>
      {error ? (
        <p className={`text-body ${styles.error}`} role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

/** The name field that stands in for an item while it's renamed. */
function RenameField({
  entry,
  onCancel,
  onRename,
  taken,
}: {
  entry: Entry;
  onCancel(): void;
  onRename(name: string): Promise<void>;
  taken: ReadonlySet<string>;
}) {
  const [name, setName] = useState(entry.name);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const save = async () => {
    const trimmed = name.trim();
    if (trimmed === entry.name) return onCancel();
    if (!validItemName(trimmed))
      return setError("A name cannot start with a dot or hold slashes.");
    if (taken.has(trimmed)) return setError("That name is already here.");
    setPending(true);
    try {
      await onRename(trimmed);
    } catch (failure) {
      setError(message(failure));
      setPending(false);
    }
  };
  return (
    <div className={styles.renameField}>
      <Input
        aria-label={`Rename ${entry.name}`}
        autoFocus
        value={name}
        disabled={pending}
        onChange={(event) => {
          setName(event.target.value);
          setError(undefined);
        }}
        onFocus={(event) => {
          const dot = entry.type === "file" ? name.lastIndexOf(".") : -1;
          event.target.setSelectionRange(0, dot > 0 ? dot : name.length);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") void save();
          if (event.key === "Escape") {
            event.stopPropagation();
            onCancel();
          }
        }}
        onBlur={() => {
          if (!pending && !error) void save();
        }}
      />
      {error ? (
        <span className={`text-caption ${styles.error}`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

type Upload = { file: File; name: string };

export function FolderPage({
  back,
  chat,
  go,
  route,
  session,
}: FolderMediaContext & {
  back(): void;
  /** The host's conversation and split, for the agent chat beside the page. */
  chat: ChatHost;
  go(route: FolderRoute): void;
  route: FolderRoute;
}) {
  const [reload, setReload] = useState(0);
  // Read again only when a listing fails: the Folder may be gone or its
  // access changed; what's inside it changing leaves it as it was.
  const [foldersRead, setFoldersRead] = useState(0);
  const folders = useFolders(foldersRead);
  const meta =
    folders.status === "ready"
      ? folders.folders.find((f) => f.name === route.folder)
      : undefined;
  const channelName = useChannelName(session);
  // A file's own folder, so its listing is there to step through.
  const dir = route.file ? folderOf(route.file) : (route.path ?? "");
  // Keyed by where it was read, so a subfolder never shows (or renames and
  // deletes in) its parent's items while its own listing loads.
  const [listing, setListing] = useState<{
    place: string;
    items: readonly FolderItem[];
  } | null>(null);
  const place = JSON.stringify([route.folder, dir]);
  const items = listing?.place === place ? listing.items : null;
  const [failed, setFailed] = useState<string>();
  const { mode, sort, controls } = useViewPrefs();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [moving, setMoving] = useState<Entry | null>(null);
  const [deleting, setDeleting] = useState<Entry | null>(null);
  const [making, setMaking] = useState(false);
  const [conflict, setConflict] = useState<Upload | null>(null);
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<string>();
  const [dropping, setDropping] = useState(false);
  const queue = useRef<Upload[]>([]);
  /** The folder the running uploads go to, while they run. */
  const uploading = useRef<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [toolbarSlot, setToolbarSlot] = useState<HTMLSpanElement | null>(null);
  const formats = useArchiveFormats();
  const [unpacking, setUnpacking] = useState<{
    name: string;
    job: string;
    files: number;
  } | null>(null);
  const [asking, setAsking] = useState<{
    entry: Entry;
    clashes: number;
    files: string[];
  } | null>(null);
  const [notice, setNotice] = useState<string>();
  const refresh = () => setReload((n) => n + 1);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `reload` reads again
  useEffect(() => {
    if (route.archive) return;
    const controller = new AbortController();
    setFailed(undefined);
    listItems(route.folder, dir, controller.signal).then(
      (read) =>
        setListing({ place: JSON.stringify([route.folder, dir]), items: read }),
      (failure) => {
        if (controller.signal.aborted) return;
        setFailed(message(failure));
        setFoldersRead((n) => n + 1);
      },
    );
    return () => controller.abort();
  }, [route.folder, dir, route.archive, reload]);

  const writable = meta?.writable === true;
  // Uploads wait for the listing: it is what a clashing name is checked
  // against before asking Replace or Keep both.
  const canUpload = writable && items !== null;
  const { byName, taken, entries, counted, changes } = useMemo(() => {
    const shown = items ?? [];
    const byName = new Map(shown.map((item) => [item.name, item]));
    const entries = sorted(toEntries(route.folder, dir, shown), byName, sort);
    return {
      byName,
      taken: new Set(byName.keys()),
      entries,
      // Tiles hide image and video sidecars; the list shows them.
      counted: mode === "tiles" ? withoutSidecars(entries) : entries,
      changes: new Map<string, Change>(
        entries.map((entry) => [
          entry.path,
          {
            at: seconds(byName.get(entry.name)?.modified ?? ""),
            subject: "",
            author: "",
          },
        ]),
      ),
    };
  }, [items, route.folder, dir, sort, mode]);
  const at = (path: string) =>
    go({ folder: route.folder, ...(path ? { path } : {}) });
  const openFile = (file: string) =>
    go({ folder: route.folder, ...(dir ? { path: dir } : {}), file });
  const around = mediaNeighbours(entries, route.file ?? "");
  const stepTo = (file: string | null) => (file ? () => openFile(file) : null);
  const open = (entry: Entry) =>
    entry.type === "directory"
      ? at(entry.path)
      : archiveExtension(entry.name, formats)
        ? go({ folder: route.folder, archive: entry.path })
        : openFile(entry.path);

  const run = async (what: () => Promise<unknown>) => {
    setError(undefined);
    try {
      await what();
      refresh();
    } catch (failure) {
      setError(message(failure));
    }
  };

  /** One upload at a time; a name already here asks Replace or Keep both. */
  const next = async (): Promise<void> => {
    const upload = queue.current.shift();
    if (!upload) {
      uploading.current = null;
      setStatus(undefined);
      refresh();
      return;
    }
    if (taken.has(upload.name)) {
      setConflict(upload);
      return;
    }
    await send(upload, false);
  };
  const send = async (upload: Upload, replace: boolean) => {
    setStatus(`Uploading ${upload.name}…`);
    try {
      await uploadFile(route.folder, dir, upload.file, upload.name, replace);
      taken.add(upload.name);
    } catch (failure) {
      setError(`${upload.name}: ${message(failure)}`);
    }
    await next();
  };
  const upload = (files: readonly File[]) => {
    if (!files.length) return;
    setError(undefined);
    setNotice(undefined);
    // The running uploads keep the folder they started in, so files for
    // another one wait until they finish.
    if (uploading.current !== null && uploading.current !== place) {
      setError(
        "Uploads to another folder are still running; add these when they finish.",
      );
      return;
    }
    const skipped = files.filter((file) => !validItemName(file.name));
    if (skipped.length)
      setNotice(
        `Not uploaded: ${skipped.map((file) => file.name).join(", ")}. ${skipped.every((file) => file.name.startsWith(".")) ? "Names starting with a dot stay hidden in Folders." : "A name cannot start with a dot, contain a slash or be longer than 255 characters."}`,
      );
    const started = uploading.current === null;
    queue.current.push(
      ...files
        .filter((file) => validItemName(file.name))
        .map((file) => ({ file, name: file.name })),
    );
    if (started && queue.current.length) {
      uploading.current = place;
      void next();
    }
  };
  const dropFiles = (event: DragEvent) => {
    if (!canUpload || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setDropping(false);
    upload([...event.dataTransfer.files]);
  };

  /** Unpacks an archive into a new folder named after it, or beside it,
   * showing how far it got until it's done or cancelled. */
  const unpack = async (
    entry: Entry,
    to: "new" | "here",
    clash: "replace" | "keep" = "keep",
  ) => {
    const job = crypto.randomUUID();
    setError(undefined);
    setNotice(undefined);
    setUnpacking({ name: entry.name, job, files: 0 });
    try {
      const done = await extractArchive(
        route.folder,
        entry.path,
        to,
        clash,
        job,
        (progress) =>
          setUnpacking({ name: entry.name, job, files: progress.files }),
      );
      if (done.skipped)
        setNotice(
          `${entry.name}: ${done.skipped} ${done.skipped === 1 ? "entry was" : "entries were"} skipped (links, unsafe paths or encrypted files).`,
        );
    } catch (failure) {
      if (!(failure as { cancelled?: boolean }).cancelled)
        setError(`${entry.name}: ${message(failure)}`);
    } finally {
      setUnpacking(null);
      refresh();
    }
  };
  /** Extract here asks once, Replace or Keep both, when files are there. */
  const unpackHere = async (entry: Entry) => {
    setError(undefined);
    try {
      const found = await archiveClashes(route.folder, entry.path);
      if (found.clashes) setAsking({ entry, ...found });
      else await unpack(entry, "here");
    } catch (failure) {
      setError(`${entry.name}: ${message(failure)}`);
    }
  };

  const menu = (entry: Entry) => {
    const ext =
      writable && entry.type === "file" && !unpacking
        ? archiveExtension(entry.name, formats)
        : undefined;
    return (
      <>
        {entry.type === "file" ? (
          <MenuItem
            onClick={() =>
              downloadThroughFrame(
                downloadUrl(route.folder, entry.path),
                (why) => setError(`${entry.name}: ${why}`),
              )
            }
          >
            <DownloadIcon size={16} aria-hidden="true" /> Download
          </MenuItem>
        ) : null}
        {ext ? (
          <>
            <MenuSeparator />
            <MenuItem onClick={() => void unpack(entry, "new")}>
              <FileZipExportIcon size={16} aria-hidden="true" /> Extract to "
              {archiveStem(entry.name, ext)}/"
            </MenuItem>
            <MenuItem onClick={() => void unpackHere(entry)}>
              <FileZipExportIcon size={16} aria-hidden="true" /> Extract here
            </MenuItem>
            {writable ? <MenuSeparator /> : null}
          </>
        ) : null}
        {writable ? (
          <>
            <MenuItem onClick={() => setRenaming(entry.path)}>
              <PencilSimpleIcon size={16} aria-hidden="true" /> Rename
            </MenuItem>
            <MenuItem onClick={() => setMoving(entry)}>
              <FolderOpenIcon size={16} aria-hidden="true" /> Move to…
            </MenuItem>
            <MenuItem onClick={() => setDeleting(entry)}>
              <TrashIcon size={16} aria-hidden="true" /> Delete
            </MenuItem>
          </>
        ) : null}
      </>
    );
  };
  const extras = {
    // A guest's folder of folders has nothing to offer.
    menu: (entry: Entry) =>
      entry.type === "file" || writable ? menu(entry) : null,
    editor: (entry: Entry) =>
      renaming === entry.path ? (
        <RenameField
          entry={entry}
          onCancel={() => setRenaming(null)}
          onRename={async (name) => {
            await moveItem(
              route.folder,
              entry.path.replace(/\/$/, ""),
              `${dir}${name}`,
            );
            setRenaming(null);
            refresh();
          }}
          taken={taken}
        />
      ) : null,
    ...(writable
      ? {
          onDropOn: (target: Entry, dragged: string) =>
            void run(() =>
              moveItem(
                route.folder,
                dragged.replace(/\/$/, ""),
                `${target.path}${fileName(dragged.replace(/\/$/, ""))}`,
              ),
            ),
        }
      : {}),
  };

  const title = meta
    ? folderLabel(channelName(meta.channel), meta)
    : route.folder;
  const archive = route.archive;
  // What the chat's messages say is open: the file, else the folder.
  const shown = route.file ?? route.path;
  const subject = useMemo(
    () => folderSubject({ folder: route.folder, path: shown, archive }),
    [route.folder, shown, archive],
  );
  const side = useChatSide({
    chat,
    channelId: meta?.channel,
    channelName: meta ? channelName(meta.channel) : route.folder,
    label:
      shown?.split("/").filter(Boolean).at(-1) ??
      archive?.split("/").filter(Boolean).at(-1) ??
      route.folder,
    session,
    subject,
  });
  return (
    <div
      className={styles.repoSplit}
      data-chat={side.chatting ? "" : undefined}
      ref={side.ref}
    >
      <div className={styles.repository}>
        <div className={styles.tabs}>
          <button
            aria-label="Back"
            className={styles.back}
            onClick={back}
            title="Back"
            type="button"
          >
            <ArrowLeftIcon size={16} aria-hidden="true" />
          </button>
          <h2 className={styles.folderTitle}>{title}</h2>
          {side.toggle}
        </div>
        <div className={styles.tabBody}>
          {archive ? (
            <ArchiveView
              archive={archive}
              archiveDownload={downloadUrl(route.folder, archive)}
              atOutside={at}
              download={(entry) =>
                archiveEntryDownloadUrl(route.folder, archive, entry)
              }
              entryUrl={(entry, type) =>
                archiveEntryUrl(route.folder, archive, entry, type)
              }
              go={(inner) =>
                go({
                  folder: route.folder,
                  archive,
                  ...(inner ? { path: inner } : {}),
                })
              }
              icon={
                <FolderSimpleIcon
                  aria-hidden="true"
                  className={styles.pathFolderIcon}
                  size={16}
                />
              }
              key={archive}
              listUrl={archiveListUrl(route.folder, archive)}
              path={dir}
              rootLabel={route.folder}
            />
          ) : (
            <>
              <SectionHeader
                icon={
                  <FolderSimpleIcon
                    aria-hidden="true"
                    className={styles.pathFolderIcon}
                    size={16}
                  />
                }
                plain
                trailing={
                  meta && !route.file ? (
                    <>
                      {writable ? (
                        <>
                          <Button
                            variant="outline-subtle"
                            size="sm"
                            disabled={!canUpload}
                            onClick={() => picker.current?.click()}
                          >
                            <CloudUploadIcon size={14} aria-hidden="true" />{" "}
                            Upload
                          </Button>
                          <Button
                            variant="outline-subtle"
                            size="sm"
                            onClick={() => setMaking(true)}
                          >
                            <FolderPlusIcon size={14} aria-hidden="true" /> New
                            folder
                          </Button>
                          <input
                            hidden
                            multiple
                            onChange={(event) => {
                              upload([...(event.target.files ?? [])]);
                              event.target.value = "";
                            }}
                            ref={picker}
                            type="file"
                          />
                        </>
                      ) : null}
                      {controls}
                    </>
                  ) : null
                }
                trailingRef={setToolbarSlot}
              >
                <Crumbs
                  count={meta && !route.file ? counted.length : undefined}
                  items={[
                    {
                      key: "",
                      label: route.folder,
                      onClick: dir || route.file ? () => at("") : undefined,
                      heading: true,
                    },
                    ...folderTrail(route.file ? folderOf(route.file) : dir).map(
                      (crumb) => ({
                        key: crumb.path,
                        label: crumb.name,
                        onClick: () => at(crumb.path),
                      }),
                    ),
                    ...(route.file
                      ? [{ key: route.file, label: fileName(route.file) }]
                      : []),
                  ]}
                />
              </SectionHeader>
              <ToolbarSlot value={toolbarSlot}>
                {folders.status === "ready" && !meta ? (
                  <div className={styles.filesBody} role="alert">
                    <p className="text-body">
                      This folder is not available. It may have been deleted, or
                      bound to a channel you are not in.
                    </p>
                    <Button onClick={back}>Back to folders</Button>
                  </div>
                ) : route.file ? (
                  <div className={styles.filesBody}>
                    <FolderFileView
                      channelId={meta?.channel}
                      context={{ session }}
                      folder={route.folder}
                      path={route.file}
                      steps={{
                        previous: stepTo(around.previous),
                        next: stepTo(around.next),
                      }}
                    />
                  </div>
                ) : (
                  <>
                    {/* biome-ignore lint/a11y/noStaticElementInteractions: a drop target for files, with Upload as its button */}
                    <div
                      className={styles.filesBody}
                      data-dropping={dropping || undefined}
                      onDragOver={(event) => {
                        if (
                          !canUpload ||
                          !event.dataTransfer.types.includes("Files")
                        )
                          return;
                        event.preventDefault();
                        setDropping(true);
                      }}
                      onDragLeave={(event) => {
                        if (event.currentTarget === event.target)
                          setDropping(false);
                      }}
                      onDrop={dropFiles}
                    >
                      {dropping ? (
                        <p className={styles.dropHint}>
                          <CloudUploadIcon size={16} aria-hidden="true" /> Drop
                          files to upload them into{" "}
                          {dir ? fileName(dir.slice(0, -1)) : route.folder}
                        </p>
                      ) : null}
                      {status ? (
                        <p className="text-body" role="status">
                          {status}
                        </p>
                      ) : null}
                      {unpacking ? (
                        <p
                          className={`text-body ${styles.unpacking}`}
                          role="status"
                        >
                          <LoadingSpinner />
                          Extracting {unpacking.name}… {unpacking.files}{" "}
                          {unpacking.files === 1 ? "file" : "files"}
                          <Button
                            size="sm"
                            variant="outline-subtle"
                            onClick={() =>
                              void cancelExtract(route.folder, unpacking.job)
                            }
                          >
                            Cancel
                          </Button>
                        </p>
                      ) : null}
                      {notice ? (
                        <p className="text-body" role="status">
                          {notice}
                        </p>
                      ) : null}
                      {error ? (
                        <p className={`text-body ${styles.error}`} role="alert">
                          {error}
                        </p>
                      ) : null}
                      {failed ? (
                        <div role="alert">
                          <p className="text-body">{failed}</p>
                          <Button onClick={refresh}>Retry</Button>
                        </div>
                      ) : items === null ? (
                        <p className="text-body" role="status">
                          <LoadingSpinner />
                          Loading folder…
                        </p>
                      ) : (
                        <FolderItems
                          changes={changes}
                          empty={
                            dir
                              ? "This folder is empty."
                              : writable
                                ? "No files yet. Upload some, or drop them here."
                                : "No files yet."
                          }
                          entries={entries}
                          mode={mode}
                          onOpen={open}
                          thumbnailUrl={(file, type) =>
                            itemUrl(route.folder, file.path, type)
                          }
                          {...extras}
                        />
                      )}
                    </div>
                  </>
                )}
              </ToolbarSlot>
            </>
          )}
        </div>
        <MoveDialog
          entry={moving}
          folder={route.folder}
          onClose={() => setMoving(null)}
          onMoved={() => {
            setMoving(null);
            refresh();
          }}
        />
        <DeleteItemDialog
          entry={deleting}
          folder={route.folder}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            refresh();
          }}
        />
        {making ? (
          <NewFolderDialog
            dir={dir}
            folder={route.folder}
            onClose={() => setMaking(false)}
            onMade={() => {
              setMaking(false);
              refresh();
            }}
            taken={taken}
          />
        ) : null}
        {asking ? (
          <Dialog
            footerGap="compact"
            size="compact"
            width="onboarding"
            open
            onOpenChange={(open) => {
              if (!open) setAsking(null);
            }}
            title={`Replace existing files from ${asking.entry.name}?`}
            description="The following files already exist in this folder:"
            actions={
              <>
                <Button
                  type="button"
                  onClick={() => {
                    setAsking(null);
                    void unpack(asking.entry, "here", "keep");
                  }}
                >
                  Keep both
                </Button>
                <Button
                  type="button"
                  variant="prominent"
                  onClick={() => {
                    setAsking(null);
                    void unpack(asking.entry, "here", "replace");
                  }}
                >
                  Replace
                </Button>
              </>
            }
          >
            <ul className={styles.clashList}>
              {asking.files.map((path) => (
                <li key={path}>{path}</li>
              ))}
              {asking.clashes > asking.files.length ? (
                <li className={styles.subtle}>
                  and {asking.clashes - asking.files.length} more
                </li>
              ) : null}
            </ul>
          </Dialog>
        ) : null}
        {conflict ? (
          <Dialog
            size="compact"
            open
            onOpenChange={(open) => {
              if (open) return;
              setConflict(null);
              void next();
            }}
            title={`Replace ${conflict.name}?`}
            description={`${conflict.name} is already in this folder (${formatSize(byName.get(conflict.name)?.size ?? 0)}).`}
            actions={
              <>
                <Button
                  type="button"
                  onClick={() => {
                    const upload = conflict;
                    setConflict(null);
                    void send(
                      { ...upload, name: freeName(upload.name, taken) },
                      false,
                    );
                  }}
                >
                  Keep both
                </Button>
                <Button
                  type="button"
                  variant="prominent"
                  onClick={() => {
                    const upload = conflict;
                    setConflict(null);
                    void send(upload, true);
                  }}
                >
                  Replace
                </Button>
              </>
            }
          />
        ) : null}
      </div>
      {side.side}
    </div>
  );
}
