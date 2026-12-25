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
import { Meter } from "../../src/shared/design-system/ui/Meter";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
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
  uploadProgress,
  cancelUpload,
  validItemName,
} from "./folders";
import { FileToolbar, ToolbarSlot } from "../viewer/DocumentView";
import { FileContent } from "./FileContent";
import { CopyLinkButton, CopyLinkItem } from "./FilesLink";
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
  imageMimeForPath,
  isHidden,
  relativePath,
  videoMimeForPath,
  withoutSidecars,
  failureText,
  formatSize,
} from "./paths";
import { Crumbs, FolderItems, useViewPrefs } from "./listing";
import { SectionHeader } from "./RepoParts";
import type { Change, Sort } from "./sort";
import styles from "./Files.module.css";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { downloadThroughFrame } from "../shared/save-file";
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
    .filter((item) => !isHidden(item.name))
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

const message = failureText;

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
            ? "Names cannot start with a dot or contain slashes."
            : inside
              ? "Cannot move folder into itself or one of its subfolders."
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
  const inside =
    files === undefined
      ? "everything inside it"
      : files === 1
        ? "the 1 file inside it"
        : `all ${files} files inside it`;
  const description =
    entry.type === "directory"
      ? `Are you sure you want to delete ${entry.name}? ${files === 0 ? "The folder" : `The folder and ${inside}`} will be permanently erased. They can only be restored from a backup if one exists.`
      : `Are you sure you want to delete ${entry.name}? It will be permanently erased. It can only be restored from a backup if one exists.`;
  return (
    <Dialog
      size="compact"
      open
      dismissOnOutsideClick
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={entry.type === "directory" ? "Delete folder?" : "Delete file?"}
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
            {pending ? "Deleting…" : "Delete"}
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

/** The field in place of an item's name while it's renamed. */
function NameField({
  entry,
  onCancel,
  onRename,
  taken,
}: {
  entry: Entry;
  onCancel(): void;
  onRename(name: string): Promise<void>;
  taken: ReadonlyMap<string, FolderItem>;
}) {
  const [name, setName] = useState(entry.name);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const save = async () => {
    const trimmed = name.trim();
    if (trimmed === entry.name) return onCancel();
    if (!validItemName(trimmed))
      return setError("Names cannot start with a dot or contain slashes.");
    const holder = taken.get(trimmed);
    if (holder)
      return setError(
        `A ${holder.type === "dir" ? "folder" : "file"} with this name already exists.`,
      );
    setPending(true);
    try {
      await onRename(trimmed);
    } catch (failure) {
      setError(message(failure));
      setPending(false);
    }
  };
  return (
    <span className={styles.nameField}>
      <input
        aria-label={`Rename ${entry.name}`}
        ref={field}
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
    </span>
  );
}

type Upload = { file: File; name: string };

const PROGRESS_MS = 700;

/** A run of uploads, from the first file added until the queue is empty. */
type Batch = {
  count: number;
  bytes: number;
  done: number;
  doneBytes: number;
  ok: number;
  /** The latest file to arrive, for a batch of one. */
  last: string;
  job: string;
  cancelled: boolean;
  failed: { name: string; why: string }[];
  /** Uploads that took a new name beside one already here. */
  renamed: { from: string; to: string }[];
};
const newBatch = (): Batch => ({
  count: 0,
  bytes: 0,
  done: 0,
  doneBytes: 0,
  ok: 0,
  last: "",
  job: "",
  cancelled: false,
  failed: [],
  renamed: [],
});

/** What the upload card shows: the file under way and the batch so far. */
type Progress = {
  index: number;
  count: number;
  name: string;
  size: number;
  sent: number;
  done: number;
  total: number;
};

function UploadCard({
  onCancel,
  progress,
}: {
  onCancel(): void;
  progress: Progress;
}) {
  const title = `Uploading ${progress.index} of ${progress.count}`;
  return (
    <section aria-label="Uploads" className={styles.uploadCard}>
      <div className={styles.uploadHead}>
        <CloudUploadIcon
          aria-hidden="true"
          className={styles.uploadPulse}
          size={20}
        />
        <span className={`text-body-strong ${styles.uploadTitle}`}>
          {title}
        </span>
        <Button size="sm" variant="outline-subtle" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <Meter
        label={title}
        max={Math.max(progress.total, 1)}
        value={progress.done}
        valueText={`${formatSize(progress.done)} of ${formatSize(progress.total)}`}
      />
      <div className={`text-caption ${styles.uploadFile}`}>
        <span className={styles.uploadName} title={progress.name}>
          {progress.name}
        </span>
        {progress.count > 1 ? (
          <span className={styles.uploadSize}>
            {formatSize(progress.sent)} of {formatSize(progress.size)}
          </span>
        ) : null}
      </div>
    </section>
  );
}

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
  const [progress, setProgress] = useState<Progress | null>(null);
  const notify = useToastNotification();
  const fail = (text: string) => notify(text, "error");
  const note = (text: string) => notify(text, "info");
  const [dropping, setDropping] = useState(false);
  const queue = useRef<Upload[]>([]);
  const batch = useRef<Batch>(newBatch());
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
  // against, to keep both.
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
  const routeTo = (entry: Entry): FolderRoute =>
    entry.type === "directory"
      ? { folder: route.folder, path: entry.path }
      : archiveExtension(entry.name, formats)
        ? { folder: route.folder, archive: entry.path }
        : {
            folder: route.folder,
            ...(dir ? { path: dir } : {}),
            file: entry.path,
          };
  const open = (entry: Entry) => go(routeTo(entry));

  const run = async (what: () => Promise<unknown>) => {
    try {
      await what();
      refresh();
    } catch (failure) {
      fail(message(failure));
    }
  };

  /** The batch is over: the card goes and toasts say how it went. */
  const finish = () => {
    const run = batch.current;
    batch.current = newBatch();
    queue.current = [];
    uploading.current = null;
    setProgress(null);
    const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;
    if (run.cancelled)
      note(`Upload cancelled. ${run.ok} of ${files(run.count)} uploaded.`);
    else if (run.failed.length)
      fail(
        `${run.ok} of ${files(run.count)} uploaded. Failed: ${run.failed.map((one) => `${one.name}: ${one.why}`).join(" ")}`,
      );
    else if (run.ok)
      notify(
        run.ok === 1 ? `${run.last} uploaded.` : `${files(run.ok)} uploaded.`,
        "success",
      );
    if (run.renamed.length)
      note(
        `${run.renamed.length === 1 ? `${run.renamed[0]?.from} already exists` : `${files(run.renamed.length)} already exist`}. Uploaded as ${run.renamed.map((one) => one.to).join(", ")}.`,
      );
    refresh();
  };
  /** One upload at a time; a name already here keeps both, under a new name.
   * The server says how much of the file it has, since the browser can't see
   * past the broker that signs the request. */
  const next = async (): Promise<void> => {
    const run = batch.current;
    const upload = run.cancelled ? undefined : queue.current.shift();
    if (!upload) return finish();
    const name = taken.has(upload.name)
      ? freeName(upload.name, taken)
      : upload.name;
    const job = crypto.randomUUID();
    const size = upload.file.size;
    run.job = job;
    const show = (sent: number) =>
      setProgress({
        index: run.done + 1,
        count: run.count,
        name,
        size,
        sent,
        done: run.doneBytes + sent,
        total: run.bytes,
      });
    show(0);
    const poll = setInterval(() => {
      uploadProgress(route.folder, job).then(
        ({ bytes }) => {
          if (bytes !== null && batch.current.job === job)
            show(Math.min(bytes, size));
        },
        () => {},
      );
    }, PROGRESS_MS);
    try {
      await uploadFile(route.folder, dir, upload.file, name, { job });
      taken.add(name);
      run.ok++;
      run.last = name;
      if (name !== upload.name)
        run.renamed.push({ from: upload.name, to: name });
    } catch (failure) {
      if (!(failure as { cancelled?: boolean }).cancelled)
        run.failed.push({ name: upload.name, why: message(failure) });
    } finally {
      clearInterval(poll);
    }
    run.done++;
    run.doneBytes += size;
    await next();
  };
  const cancelUploads = () => {
    const run = batch.current;
    run.cancelled = true;
    queue.current = [];
    void cancelUpload(route.folder, run.job).catch(() => {});
  };
  /** New folder: made at once as "New Folder", or "New Folder (2)", then
   * named in place. */
  const makeNew = async () => {
    const name = taken.has("New Folder")
      ? freeName("New Folder", taken)
      : "New Folder";
    try {
      await makeFolder(route.folder, `${dir}${name}`);
      setRenaming(`${dir}${name}/`);
      refresh();
    } catch (failure) {
      fail(message(failure));
    }
  };
  const upload = (files: readonly File[]) => {
    if (!files.length) return;
    // The running uploads keep the folder they started in, so files for
    // another one wait until they finish.
    if (uploading.current !== null && uploading.current !== place) {
      fail(
        "Uploads to another folder are still running; add these when they finish.",
      );
      return;
    }
    const skipped = files.filter((file) => !validItemName(file.name));
    if (skipped.length)
      note(
        `Not uploaded: ${skipped.map((file) => file.name).join(", ")}. ${skipped.every((file) => isHidden(file.name)) ? "Names starting with a dot stay hidden in Folders." : "Names cannot start with a dot, contain slashes or be longer than 255 characters."}`,
      );
    const started = uploading.current === null;
    const added = files.filter((file) => validItemName(file.name));
    batch.current.count += added.length;
    batch.current.bytes += added.reduce((sum, file) => sum + file.size, 0);
    queue.current.push(...added.map((file) => ({ file, name: file.name })));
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
  const unpack = async (entry: Entry, to: "new" | "here", clashes = 0) => {
    const job = crypto.randomUUID();
    setUnpacking({ name: entry.name, job, files: 0 });
    try {
      const done = await extractArchive(
        route.folder,
        entry.path,
        to,
        "keep",
        job,
        (progress) =>
          setUnpacking({ name: entry.name, job, files: progress.files }),
      );
      const notes = [
        clashes
          ? `${clashes} ${clashes === 1 ? "file already exists" : "files already exist"} here, so the extracted ${clashes === 1 ? "copy has a new name" : "copies have new names"}.`
          : "",
        done.skipped
          ? `${done.skipped} ${done.skipped === 1 ? "entry was" : "entries were"} skipped (links, unsafe paths or encrypted files).`
          : "",
      ].filter(Boolean);
      if (notes.length) note(`${entry.name}: ${notes.join(" ")}`);
    } catch (failure) {
      if (!(failure as { cancelled?: boolean }).cancelled)
        fail(`${entry.name}: ${message(failure)}`);
    } finally {
      setUnpacking(null);
      refresh();
    }
  };
  /** Extract here keeps files already there; the extracted ones take new
   * names, and the notice says how many. */
  const unpackHere = async (entry: Entry) => {
    try {
      const found = await archiveClashes(route.folder, entry.path);
      await unpack(entry, "here", found.clashes);
    } catch (failure) {
      fail(`${entry.name}: ${message(failure)}`);
    }
  };

  const menu = (entry: Entry, afterClose: (choice: () => void) => void) => {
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
                (why) => fail(`${entry.name}: ${failureText(why)}`),
              )
            }
          >
            <DownloadIcon size={16} aria-hidden="true" /> Download
          </MenuItem>
        ) : null}
        <CopyLinkItem route={routeTo(entry)} />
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
            <MenuItem onClick={() => afterClose(() => setRenaming(entry.path))}>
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
    menu,
    nameField: (entry: Entry) =>
      renaming === entry.path ? (
        <NameField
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
          taken={byName}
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
    empty: "Ask about this folder",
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
                  meta && route.file ? (
                    <CopyLinkButton route={route} />
                  ) : meta ? (
                    <>
                      <CopyLinkButton route={route} />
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
                            disabled={items === null}
                            onClick={() => void makeNew()}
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
                      This Folder is not available. It may have been deleted, or
                      bound to a channel you are not in.
                    </p>
                    <Button onClick={back}>Back to Folders</Button>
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
        {progress ? (
          <UploadCard onCancel={cancelUploads} progress={progress} />
        ) : null}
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
      </div>
      {side.side}
    </div>
  );
}
