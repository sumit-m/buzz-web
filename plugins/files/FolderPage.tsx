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
  useRef,
  useState,
} from "react";
import type { Conversation } from "../../src/features/conversation/service";
import type { Navigation } from "../../src/features/navigation/controller";
import type { NavigationScope } from "../../src/features/navigation/targets";
import type { RelaySession } from "../../src/features/relay/session";
import {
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
import { MenuItem } from "../../src/shared/design-system/ui/Menu";
import {
  type ImageSidecar,
  parseImageSidecar,
  sidecarPathFor,
} from "../media/sidecar";
import { documentKind } from "../viewer/document";
import { DocumentView } from "../viewer/DocumentView";
import { folderLabel, useFolders } from "./FolderList";
import {
  countItems,
  deleteItem,
  downloadUrl,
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
import { useChannelName } from "./manage";
import { MediaSidebar } from "./MediaSidebar";
import {
  type Entry,
  fileName,
  folderOf,
  folderTrail,
  formatSize,
  imageMimeForPath,
  readViewMode,
  videoMimeForPath,
  writeViewMode,
} from "./paths";
import { SectionHeader } from "./RepoParts";
import { sourcesFromFolder } from "./sources";
import { readSort, type Sort, writeSort, type Change } from "./sort";
import { FolderDetails, FolderTiles, SortMenu, ViewModeToggle } from "./Tiles";
import styles from "./Files.module.css";

export type FolderRoute = {
  folder: string;
  /** A directory inside it, `a/b/`; the top when absent. */
  path?: string;
  /** A file inside it, shown in the viewer. */
  file?: string;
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
            countUnit: "items" as const,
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
  conversation: Conversation;
  open: Navigation["open"];
  scope: NavigationScope | undefined;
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
}: {
  channelId: string | undefined;
  context: FolderMediaContext;
  folder: string;
  path: string;
}) {
  const name = fileName(path);
  const image = imageMimeForPath(name);
  const video = videoMimeForPath(name);
  const kind = documentKind(name, undefined);
  const textual =
    kind !== null ||
    /\.(txt|md|csv|tsv|log|ya?ml|toml|ini|sh|py|js|ts|css|xml)$/i.test(name);
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!textual) return;
    let live = true;
    fetch(itemUrl(folder, path, "text/plain"))
      .then((response) => {
        if (!response.ok) throw new Error("unreadable");
        return response.text();
      })
      .then(
        (read) => live && setText(read),
        () => live && setFailed(true),
      );
    return () => {
      live = false;
    };
  }, [folder, path, textual]);
  const sidecar = useFolderSidecar(folder, path, Boolean(image || video));
  const dir = path.includes("/")
    ? path.slice(0, path.lastIndexOf("/") + 1)
    : "";
  const download = (
    <Button
      size="sm"
      variant="outline-subtle"
      onClick={() => window.open(downloadUrl(folder, path), "_self")}
    >
      <DownloadIcon size={14} aria-hidden="true" /> Download
    </Button>
  );
  return (
    <div className={styles.folderFile}>
      {sidecar ? null : <div className={styles.folderFileBar}>{download}</div>}
      {image || video ? (
        <div className={styles.mediaView}>
          <div className={styles.mediaBox}>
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
          </div>
          {sidecar ? (
            <MediaSidebar
              channelId={channelId}
              conversation={context.conversation}
              download={{ url: downloadUrl(folder, path), name }}
              open={context.open}
              saved={`folder:${folder}:${dir}`}
              scope={context.scope}
              session={context.session}
              sidecar={sidecar}
              sourcesIn={(dm, signal) =>
                sourcesFromFolder(
                  context.session,
                  folder,
                  sidecar.origin?.sources ?? [],
                  dm,
                  signal,
                )
              }
            />
          ) : null}
        </div>
      ) : !textual ? (
        <p className="text-body">
          This file can't be shown here. Download it to open it.
        </p>
      ) : failed ? (
        <p className="text-body" role="alert">
          The file couldn't be read.
        </p>
      ) : text === null ? (
        <p className="text-body" role="status">
          Loading…
        </p>
      ) : kind ? (
        <DocumentView
          download={downloadUrl(folder, path)}
          kind={kind}
          name={name}
          text={text}
        />
      ) : (
        <pre className={styles.folderText}>{text}</pre>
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
            ? "Folder names can't start with a dot or hold slashes."
            : inside
              ? "A folder can't go inside itself."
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
      ? "A name can't start with a dot or hold slashes."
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
      return setError("A name can't start with a dot or hold slashes.");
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
  conversation,
  go,
  open: openTarget,
  route,
  scope,
  session,
}: FolderMediaContext & {
  back(): void;
  go(route: FolderRoute): void;
  route: FolderRoute;
}) {
  const [reload, setReload] = useState(0);
  const folders = useFolders(reload);
  const meta =
    folders.status === "ready"
      ? folders.folders.find((f) => f.name === route.folder)
      : undefined;
  const channelName = useChannelName(session);
  const dir = route.path ?? "";
  const [items, setItems] = useState<readonly FolderItem[] | null>(null);
  const [failed, setFailed] = useState<string>();
  const [mode, setMode] = useState(readViewMode);
  const [sort, setSort] = useState(readSort);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [moving, setMoving] = useState<Entry | null>(null);
  const [deleting, setDeleting] = useState<Entry | null>(null);
  const [making, setMaking] = useState(false);
  const [conflict, setConflict] = useState<Upload | null>(null);
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<string>();
  const [dropping, setDropping] = useState(false);
  const queue = useRef<Upload[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const refresh = () => setReload((n) => n + 1);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `reload` reads again
  useEffect(() => {
    if (route.file) return;
    const controller = new AbortController();
    setFailed(undefined);
    listItems(route.folder, dir, controller.signal).then(
      (read) => setItems(read),
      (failure) => {
        if (!controller.signal.aborted) setFailed(message(failure));
      },
    );
    return () => controller.abort();
  }, [route.folder, dir, route.file, reload]);

  const writable = meta?.writable === true;
  const shown = items ?? [];
  const byName = new Map(shown.map((item) => [item.name, item]));
  const taken = new Set(shown.map((item) => item.name));
  const entries = sorted(toEntries(route.folder, dir, shown), byName, sort);
  const changes = new Map<string, Change>(
    entries.map((entry) => [
      entry.path,
      {
        at: seconds(byName.get(entry.name)?.modified ?? ""),
        subject: "",
        author: "",
      },
    ]),
  );
  const at = (path: string) =>
    go({ folder: route.folder, ...(path ? { path } : {}) });
  const open = (entry: Entry) =>
    entry.type === "directory"
      ? at(entry.path)
      : go({
          folder: route.folder,
          ...(dir ? { path: dir } : {}),
          file: entry.path,
        });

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
    const started = queue.current.length === 0 && !conflict;
    queue.current.push(
      ...files
        .filter((file) => validItemName(file.name))
        .map((file) => ({ file, name: file.name })),
    );
    if (started) void next();
  };
  const dropFiles = (event: DragEvent) => {
    if (!writable || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setDropping(false);
    upload([...event.dataTransfer.files]);
  };

  const menu = (entry: Entry) => (
    <>
      {entry.type === "file" ? (
        <MenuItem
          onClick={() =>
            window.open(downloadUrl(route.folder, entry.path), "_self")
          }
        >
          <DownloadIcon size={16} aria-hidden="true" /> Download
        </MenuItem>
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
  return (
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
      </div>
      <div className={styles.tabBody}>
        <SectionHeader icon={<FolderSimpleIcon size={16} aria-hidden="true" />}>
          <nav aria-label="Folder" className={styles.crumbs}>
            {dir || route.file ? (
              <button
                className={styles.crumbLink}
                onClick={() => at("")}
                type="button"
              >
                {route.folder}
              </button>
            ) : (
              <h2 className={styles.sectionTitle}>{route.folder}</h2>
            )}
            {folderTrail(route.file ? folderOf(route.file) : dir).map(
              (crumb) => (
                <span className={styles.crumb} key={crumb.path}>
                  <span className={styles.subtle}>/</span>
                  <button
                    className={styles.crumbLink}
                    onClick={() => at(crumb.path)}
                    type="button"
                  >
                    {crumb.name}
                  </button>
                </span>
              ),
            )}
            {route.file ? (
              <span className={styles.crumb}>
                <span className={styles.subtle}>/</span>
                <span className={styles.sectionTitle}>
                  {fileName(route.file)}
                </span>
              </span>
            ) : null}
          </nav>
        </SectionHeader>
        {folders.status === "ready" && !meta ? (
          <div className={styles.filesBody} role="alert">
            <p className="text-body">
              This folder isn't available. It may have been deleted, or bound to
              a channel you're not in.
            </p>
            <Button onClick={back}>Back to folders</Button>
          </div>
        ) : route.file ? (
          <div className={styles.filesBody}>
            <FolderFileView
              channelId={meta?.channel}
              context={{ conversation, open: openTarget, scope, session }}
              folder={route.folder}
              path={route.file}
            />
          </div>
        ) : (
          <>
            <div className={styles.commitRow}>
              <span>
                {entries.length} {entries.length === 1 ? "item" : "items"}
              </span>
              <span className={styles.commitActions}>
                {writable ? (
                  <>
                    <Button
                      variant="outline-subtle"
                      size="sm"
                      onClick={() => picker.current?.click()}
                    >
                      <CloudUploadIcon size={14} aria-hidden="true" /> Upload
                    </Button>
                    <Button
                      variant="outline-subtle"
                      size="sm"
                      onClick={() => setMaking(true)}
                    >
                      <FolderPlusIcon size={14} aria-hidden="true" /> New folder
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
                <SortMenu
                  sort={sort}
                  onChange={(value) => {
                    setSort(value);
                    writeSort(value);
                  }}
                />
                <ViewModeToggle
                  mode={mode}
                  onChange={(value) => {
                    setMode(value);
                    writeViewMode(value);
                  }}
                />
              </span>
            </div>
            {/* biome-ignore lint/a11y/noStaticElementInteractions: a drop target for files, with Upload as its button */}
            <div
              className={styles.filesBody}
              data-dropping={dropping || undefined}
              onDragOver={(event) => {
                if (!writable || !event.dataTransfer.types.includes("Files"))
                  return;
                event.preventDefault();
                setDropping(true);
              }}
              onDragLeave={(event) => {
                if (event.currentTarget === event.target) setDropping(false);
              }}
              onDrop={dropFiles}
            >
              {dropping ? (
                <p className={styles.dropHint}>
                  <CloudUploadIcon size={16} aria-hidden="true" /> Drop files to
                  upload them into{" "}
                  {dir ? fileName(dir.slice(0, -1)) : route.folder}
                </p>
              ) : null}
              {status ? (
                <p className="text-body" role="status">
                  {status}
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
                  Loading the folder…
                </p>
              ) : !entries.length ? (
                <p className="text-body" role="status">
                  {dir
                    ? "This folder is empty."
                    : writable
                      ? "No files yet. Upload some, or drop them here."
                      : "No files yet."}
                </p>
              ) : mode === "tiles" ? (
                <FolderTiles
                  entries={entries}
                  onOpen={open}
                  thumbnailUrl={(file, type) =>
                    itemUrl(route.folder, file.path, type)
                  }
                  {...extras}
                />
              ) : (
                <FolderDetails
                  changes={changes}
                  entries={entries}
                  onOpen={open}
                  {...extras}
                />
              )}
            </div>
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
  );
}
