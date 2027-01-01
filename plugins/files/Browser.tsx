/**
 * The Files page: the repositories bound to the viewer's channels, then a
 * repository's folders as tiles or details, and its files. The browser
 * counterpart of 0.X's repository Files tab with its tiles view.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { Navigation } from "../../src/features/navigation/controller";
import type {
  JsonValue,
  NavigationScope,
} from "../../src/features/navigation/targets";
import type { PageProps } from "../../src/features/pages/service";
import type { GitSnapshot } from "../../src/features/repos/git";
import type { RelayData } from "../../src/features/relay/service";
import type { RelaySession } from "../../src/features/relay/session";
import {
  ClockIcon,
  CloudUploadIcon,
  FolderOpenIcon,
  MagnifyingGlassIcon,
  FolderSimpleIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from "../../src/shared/design-system/icons/index";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { MenuItem } from "../../src/shared/design-system/ui/Menu";
import { Button } from "../../src/shared/design-system/ui/Button";
import { FullPageSurface } from "../../src/shared/design-system/ui/FullPageSurface";
import { PanelHeader } from "../../src/shared/design-system/ui/PanelHeader";
import { Tabs } from "../../src/shared/design-system/ui/Tabs";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
import { useRelay } from "../shared/relay";
import { archiveExtension, useArchiveFormats } from "./archives";
import { ArchiveView } from "./ArchiveView";
import {
  archiveUrl,
  blobUrl,
  readDates,
  readRepository,
  watchHeads,
} from "../shared/file-server/client";
import { LineShown } from "../shared/documents/DocumentView";
import { FileActions, ToolbarSlot } from "../shared/documents/FileToolbar";
import type { ShownLine } from "../shared/documents/CodeFile";
import type { Committing } from "./useCommit";
import { DeleteItem } from "./DeleteItem";
import { MoveItem, type Moving } from "./MoveItem";
import { NameField } from "./NameField";
import type { OpenedFile } from "./EditFile";
import { FileDrop } from "./Uploading";
import { OldVersion, type Version } from "./OldVersion";
import { FileView } from "./FileView";
import { FolderList, useFolders } from "./FolderList";
import { channelTints } from "./ListCards";
import { useRepositoryList } from "./repositories";
import { FolderPage, type FolderRoute } from "./FolderPage";
import { Crumbs, FolderItems, useFolderView, useViewPrefs } from "./listing";
import {
  changedMedia,
  type Entry,
  fileName,
  folderOf,
  mediaNeighbours,
  movedItem,
  folderTrail,
  imageMimeForPath,
  isHidden,
  NAME,
  videoMimeForPath,
} from "../shared/file-server/paths";
import type { Repository } from "../shared/file-server/relocate";
import { RepositoryList } from "./RepositoryList";
import type { ChatHost } from "./chat/side";
import { RepositoryPage } from "./RepositoryPage";
import { EmptyState, SectionHeader } from "./RepoParts";
import type { FileCommits, FileDates } from "../shared/file-server/client";
import { thumbnail } from "../shared/file-server/thumbnails";
import styles from "./Files.module.css";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { CopyLinkButton, CopyLinkItem } from "./FilesLink";
import { useGuest } from "../../web/app/guest";
import { PAGE_ID, PLUGIN_ID } from "./page";
import { REF } from "./refs";

export { PAGE_ID, PLUGIN_ID };

/** A repository's sections, as 0.X's repository view named them. */
export const REPOSITORY_TABS = [
  "overview",
  "branches",
  "files",
  "commits",
  "tasks",
  "review",
  "channels",
  "contributors",
] as const;
export type RepositoryTab = (typeof REPOSITORY_TABS)[number];

/** A repository on its `tab` (Files when absent), a file or folder there, or
 * on Commits one commit. */
export type FilesRoute = {
  owner: string;
  dtag: string;
  tab?: RepositoryTab;
  path?: string;
  commit?: string;
  /** On Tasks or Review, one task or review. */
  item?: string;
  /** An archive opened like a folder; `path` is then the path inside it. */
  archive?: string;
  /** The branch or tag shown, by its full name; the default branch when
   * absent. */
  ref?: string;
};

/** A move inside a repository: without `ref` it stays on the branch shown,
 * with `ref: undefined` it goes to the default branch. */
export type RepoMove = Omit<FilesRoute, "ref"> & { ref?: string | undefined };

export function parseFilesRoute(
  params: JsonValue | undefined,
): FilesRoute | null {
  if (!params || typeof params !== "object" || Array.isArray(params))
    return null;
  const { owner, dtag, tab, path, commit, item, archive, ref } =
    params as Record<string, unknown>;
  if (
    typeof owner !== "string" ||
    !/^[0-9a-f]{64}$/.test(owner) ||
    typeof dtag !== "string" ||
    !NAME.test(dtag) ||
    (tab !== undefined && !REPOSITORY_TABS.includes(tab as RepositoryTab)) ||
    (path !== undefined && (typeof path !== "string" || path.length > 4096)) ||
    (commit !== undefined &&
      (typeof commit !== "string" || !/^[0-9a-f]{40,64}$/.test(commit))) ||
    (item !== undefined &&
      (typeof item !== "string" || !/^[0-9a-f]{64}$/.test(item))) ||
    (archive !== undefined && !ARCHIVE_PATH(archive)) ||
    (ref !== undefined &&
      (typeof ref !== "string" || ref.length > 250 || !REF.test(ref)))
  )
    return null;
  return {
    owner,
    dtag,
    ...(tab && tab !== "files" ? { tab: tab as RepositoryTab } : {}),
    ...(path ? { path: path as string } : {}),
    ...(commit ? { commit: commit as string } : {}),
    ...(item ? { item: item as string } : {}),
    ...(archive ? { archive: archive as string } : {}),
    ...(ref ? { ref: ref as string } : {}),
  };
}

/** An archive's path, or a path inside one: plain segments, none `..`. */
const ARCHIVE_PATH = (value: unknown) =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= 4096 &&
  !value.split("/").includes("..");

/** The Folders tab. */
export type FoldersListRoute = { list: "folders" };

const FOLDER_PATH = (value: unknown) =>
  typeof value === "string" &&
  value.length <= 4096 &&
  !value.split("/").some((part) => isHidden(part));

export function parseFolderRoute(
  params: JsonValue | undefined,
): FolderRoute | null {
  if (!params || typeof params !== "object" || Array.isArray(params))
    return null;
  const { folder, path, file, archive } = params as Record<string, unknown>;
  if (
    typeof folder !== "string" ||
    !NAME.test(folder) ||
    (archive !== undefined &&
      (!FOLDER_PATH(archive) || String(archive).endsWith("/"))) ||
    (path !== undefined &&
      (archive !== undefined
        ? !ARCHIVE_PATH(path)
        : !FOLDER_PATH(path) || !String(path).endsWith("/"))) ||
    (file !== undefined && !FOLDER_PATH(file))
  )
    return null;
  return {
    folder,
    ...(archive ? { archive: archive as string } : {}),
    ...(path ? { path: path as string } : {}),
    ...(file ? { file: file as string } : {}),
  };
}

export const parseFoldersList = (
  params: JsonValue | undefined,
): FoldersListRoute | null =>
  params &&
  typeof params === "object" &&
  !Array.isArray(params) &&
  (params as Record<string, unknown>).list === "folders"
    ? { list: "folders" }
    : null;

export function filesTarget(
  route: FilesRoute | FolderRoute | FoldersListRoute | null,
  scope?: NavigationScope,
) {
  return {
    version: 1 as const,
    kind: "page" as const,
    pluginId: PLUGIN_ID,
    pageId: PAGE_ID,
    ...(scope ? { scope } : {}),
    ...(route ? { route: { version: 1, params: route } } : {}),
  };
}

const READ_ATTEMPTS = 3;

/** The repository's files; a first read of a large repository can outlast
 * the read deadline while its clone goes on, so a timed-out read is tried
 * again. A refresh that fails keeps the files already shown, `stale` saying
 * why. */
export type SnapshotState =
  | { status: "loading"; attempt: number }
  | { status: "ready"; snapshot: GitSnapshot; stale?: string }
  | { status: "error"; message: string };

const KEPT_SNAPSHOTS = 20;
/** The last files read per repository, in memory for this session only, so
 * opening one again shows them while it is read again. */
const snapshots = new WeakMap<RelaySession, Map<string, GitSnapshot>>();

function keepSnapshot(
  session: RelaySession,
  key: string,
  snapshot: GitSnapshot,
) {
  const kept = snapshots.get(session) ?? new Map<string, GitSnapshot>();
  snapshots.set(session, kept);
  kept.delete(key);
  kept.set(key, snapshot);
  for (const oldest of kept.keys()) {
    if (kept.size <= KEPT_SNAPSHOTS) break;
    kept.delete(oldest);
  }
}

function useSnapshot(
  session: RelaySession,
  route: FilesRoute,
  refresh: number,
) {
  const key = `${route.owner}/${route.dtag}@${route.ref ?? ""}`;
  const first = (): SnapshotState => {
    const kept = snapshots.get(session)?.get(key);
    return kept
      ? { status: "ready", snapshot: kept }
      : { status: "loading", attempt: 0 };
  };
  // Held with the branch it is of, so another branch never shows these files.
  const [held, setHeld] = useState(() => ({ key, state: first() }));
  const state = held.key === key ? held.state : first();
  const setState = (
    next: SnapshotState | ((current: SnapshotState) => SnapshotState),
  ) =>
    setHeld((was) => {
      const current = was.key === key ? was.state : first();
      return { key, state: typeof next === "function" ? next(current) : next };
    });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `refresh` reads again; `key` stands for the repository and branch
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      for (let attempt = 0; attempt < READ_ATTEMPTS; attempt++) {
        try {
          const snapshot = await readRepository(
            session,
            route,
            controller.signal,
            route.ref,
          );
          if (controller.signal.aborted) return;
          keepSnapshot(session, key, snapshot);
          setState({ status: "ready", snapshot });
          return;
        } catch (error) {
          if (controller.signal.aborted) return;
          const message =
            error instanceof Error ? error.message : String(error);
          const last = attempt + 1 === READ_ATTEMPTS;
          setState((current) =>
            current.status === "ready"
              ? last
                ? { ...current, stale: message }
                : current
              : last
                ? { status: "error", message }
                : { status: "loading", attempt: attempt + 1 },
          );
          if (last) return;
        }
      }
    })();
    return () => controller.abort();
  }, [session, key, refresh]);
  return state;
}

const PREFETCH_LIMIT = 200;
const isMediaPath = (path: string) =>
  imageMimeForPath(path) !== null || videoMimeForPath(path) !== null;

/**
 * The repository's files, read again whenever a push lands (the worker's
 * live watch), with thumbnails for the images and videos a push adds or
 * changes made in the background, as 0.X's live refresh did.
 */
export function useLiveSnapshot(session: RelaySession, route: FilesRoute) {
  const [refresh, setRefresh] = useState(0);
  const [pushes, setPushes] = useState(0);
  const state = useSnapshot(session, route, refresh);
  const head = state.status === "ready" ? state.snapshot.head : undefined;
  const shown = useRef(head);
  shown.current = head;
  const { owner, dtag } = route;
  useEffect(() => {
    const controller = new AbortController();
    watchHeads(
      { owner, dtag },
      (next) => {
        setPushes((n) => n + 1);
        if (next === null || next !== shown.current) setRefresh((n) => n + 1);
      },
      controller.signal,
    );
    return () => controller.abort();
  }, [owner, dtag]);
  const previous = useRef<readonly GitSnapshot["files"][number][] | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `route` is the snapshot's own repository
  useEffect(() => {
    if (state.status !== "ready") return;
    const files = state.snapshot.files;
    const before = previous.current;
    previous.current = files;
    if (!before) return;
    for (const file of changedMedia(before, files, isMediaPath).slice(
      0,
      PREFETCH_LIMIT,
    )) {
      const video = videoMimeForPath(file.path);
      void thumbnail(
        file.hash,
        blobUrl(
          route,
          file,
          video ?? imageMimeForPath(file.path) ?? "image/png",
        ),
        video ? "video" : "image",
      );
    }
  }, [state]);
  /** `pushes` counts every push the watch reported, to any branch. */
  return { state, reload: () => setRefresh((n) => n + 1), pushes };
}

/** Each file's dates for sorting and its tile, and its latest commit for the
 * details, read once per head. */
function useDates(route: FilesRoute, head: string | null | undefined) {
  const [dates, setDates] = useState<{
    head: string | null;
    dates: FileDates;
    last: FileCommits;
  } | null>(null);
  const { owner, dtag, ref } = route;
  useEffect(() => {
    if (head === undefined || dates?.head === head) return;
    const controller = new AbortController();
    readDates({ owner, dtag }, controller.signal, ref).then(
      (read) => setDates(read),
      () => {},
    );
    return () => controller.abort();
  }, [owner, dtag, ref, head, dates?.head]);
  return dates;
}

const EditFile = lazy(() => import("./EditFile"));

/** The repository's Files tab: its folders as tiles or details, and its
 * files, under 0.X's section header. */
export function FilesTab({
  committing,
  go,
  history,
  opened,
  onOpen,
  onUpload,
  reload,
  repository,
  route,
  search,
  session,
  state,
}: {
  /** For a member who can push to the branch shown. */
  committing: Committing | undefined;
  go(route: FilesRoute | null): void;
  /** The history beside the file: whether it is open, and the version of the
   * file picked in it. */
  history: Readonly<{
    open: boolean;
    toggle(): void;
    version: Version | undefined;
    onLatest(): void;
  }>;
  /** The file in the editor. */
  opened: OpenedFile | undefined;
  onOpen(file: OpenedFile | undefined): void;
  /** Adds files to `folder`; absent while others are on their way. */
  onUpload: ((files: readonly File[], folder: string) => void) | undefined;
  reload(): void;
  repository: Repository;
  route: FilesRoute;
  /** The search beside the files: whether it is open, and the line of the file
   * on screen it was opened at. */
  search: Readonly<{ open: boolean; toggle(): void; line: ShownLine | null }>;
  session: RelaySession;
  state: SnapshotState;
}) {
  const { mode, sort, controls } = useViewPrefs();
  const formats = useArchiveFormats();
  // Until the archive is found, the folder it's in.
  const path = route.archive ? folderOf(route.archive) : (route.path ?? "");
  const ready = state.status === "ready";
  const files = ready ? state.snapshot.files : [];
  const dated = useDates(route, ready ? state.snapshot.head : undefined);
  const { file, asked, folder, entries, changes, counted } = useFolderView({
    dates: dated?.dates ?? null,
    files,
    last: dated?.last ?? null,
    mode,
    path,
    ready,
    sort,
  });
  const gone =
    ready && folder !== asked
      ? `${fileName(path.replace(/\/$/, ""))} is no longer in ${repository.name}.`
      : null;
  const routeTo = (entry: Entry): FilesRoute => ({
    owner: route.owner,
    dtag: route.dtag,
    ...(entry.type === "file" && archiveExtension(entry.name, formats)
      ? { archive: entry.path }
      : { path: entry.path }),
  });
  const openEntry = (entry: Entry) => go(routeTo(entry));
  const onBranch = route.ref ? { ref: route.ref } : {};
  const at = (path: string) =>
    go({ owner: route.owner, dtag: route.dtag, ...(path ? { path } : {}) });
  const { previous, next } = mediaNeighbours(entries, file?.path ?? "");
  const [toolbarSlot, setToolbarSlot] = useState<HTMLSpanElement | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [deleting, setDeleting] = useState<Entry | null>(null);
  const [moving, setMoving] = useState<Moving | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const notify = useToastNotification();
  const archive = route.archive
    ? files.find((candidate) => candidate.path === route.archive)
    : undefined;

  if (archive)
    return (
      <ArchiveView
        archive={archive.path}
        archiveDownload={blobUrl(
          repository,
          archive,
          "application/octet-stream",
        )}
        atOutside={at}
        download={(entry) =>
          archiveUrl(repository, archive, "entry", {
            entry,
            type: "application/octet-stream",
            download: "",
          })
        }
        entryUrl={(entry, type) =>
          archiveUrl(repository, archive, "entry", { entry, type })
        }
        go={(inner) =>
          go({
            owner: route.owner,
            dtag: route.dtag,
            archive: archive.path,
            ...(inner ? { path: inner } : {}),
          })
        }
        key={archive.path}
        listUrl={archiveUrl(repository, archive, "list")}
        path={route.path ?? ""}
        rootLabel="/"
      />
    );

  const making = opened && "folder" in opened ? opened : undefined;
  const inFile =
    opened && "file" in opened ? opened.file : making ? null : file;
  const inFolder = inFile ? folderOf(inFile.path) : (making?.folder ?? folder);
  const crumbs = (
    <Crumbs
      count={ready && !inFile && !making ? counted.length : undefined}
      items={[
        {
          key: "",
          label: "/",
          onClick: inFolder || inFile || making ? () => at("") : undefined,
          heading: true,
        },
        ...folderTrail(inFolder).map((crumb) => ({
          key: crumb.path,
          label: crumb.name,
          onClick: () => at(crumb.path),
        })),
        ...(inFile ? [{ key: inFile.path, label: fileName(inFile.path) }] : []),
      ]}
    />
  );
  if (opened)
    return (
      <Suspense
        fallback={
          <p className={`text-body ${styles.filesBody}`} role="status">
            <LoadingSpinner />
            Loading…
          </p>
        }
      >
        <EditFile
          committing={committing ?? opened.committing}
          crumbs={crumbs}
          files={files}
          onClose={() => onOpen(undefined)}
          onCreated={(path) => at(path)}
          opened={opened}
          reload={reload}
          repository={repository}
        />
      </Suspense>
    );
  const upload = committing && !file ? onUpload : undefined;
  return (
    <>
      <SectionHeader
        plain
        trailing={
          ready ? (
            <>
              {files.length ? (
                <IconButton
                  aria-label="Search files"
                  aria-pressed={search.open}
                  icon={<MagnifyingGlassIcon size={16} aria-hidden="true" />}
                  onClick={search.toggle}
                  size="sm"
                  title="Search"
                  variant={search.open ? "subtle" : "ghost"}
                />
              ) : null}
              <CopyLinkButton route={route} />
              {committing && !file ? (
                <>
                  <Button
                    variant="outline-subtle"
                    size="sm"
                    disabled={!upload}
                    onClick={() => picker.current?.click()}
                  >
                    <CloudUploadIcon size={14} aria-hidden="true" /> Upload
                  </Button>
                  <Button
                    variant="outline-subtle"
                    size="sm"
                    onClick={() => onOpen({ committing, folder })}
                  >
                    <PlusIcon size={14} aria-hidden="true" /> New file
                  </Button>
                  <input
                    hidden
                    multiple
                    onChange={(event) => {
                      upload?.([...(event.target.files ?? [])], folder);
                      event.target.value = "";
                    }}
                    ref={picker}
                    type="file"
                  />
                </>
              ) : null}
              {file ? null : controls}
            </>
          ) : null
        }
        trailingRef={setToolbarSlot}
      >
        {crumbs}
      </SectionHeader>
      <ToolbarSlot value={toolbarSlot}>
        <FileDrop
          into={folder ? fileName(folder.slice(0, -1)) : repository.name}
          onFiles={upload && ((dropped) => upload(dropped, folder))}
        >
          {state.status === "loading" ? (
            <p className="text-body" role="status">
              <LoadingSpinner />
              {state.attempt
                ? "Still downloading the repository. A first visit to a large repository takes a while…"
                : "Loading repository…"}
            </p>
          ) : state.status === "error" ? (
            <div role="alert">
              <p className="text-body">Unable to load this repository.</p>
              <Button onClick={reload}>Retry</Button>
            </div>
          ) : file ? (
            <FileActions
              value={
                <IconButton
                  aria-label="History"
                  aria-pressed={history.open}
                  icon={<ClockIcon size={16} aria-hidden="true" />}
                  onClick={history.toggle}
                  size="sm"
                  title="History"
                  variant={history.open ? "subtle" : "ghost"}
                />
              }
            >
              {history.version ? (
                <OldVersion
                  committing={committing}
                  latest={file.path}
                  now={files}
                  onLatest={history.onLatest}
                  reload={reload}
                  repository={repository}
                  session={session}
                  version={history.version}
                />
              ) : (
                <LineShown value={search.line}>
                  <FileView
                    file={file}
                    files={files}
                    key={file.path}
                    onEdit={
                      committing
                        ? () => onOpen({ committing, file })
                        : undefined
                    }
                    repository={repository}
                    session={session}
                    steps={{
                      previous: previous ? () => at(previous) : null,
                      next: next ? () => at(next) : null,
                    }}
                  />
                </LineShown>
              )}
            </FileActions>
          ) : null}
          {gone ? (
            <p
              className={`text-body ${styles.notice}`}
              role="status"
              data-testid="files-gone"
            >
              {gone}
            </p>
          ) : null}
          {state.status !== "ready" || file ? null : !files.length ? (
            <EmptyState
              title="No files yet"
              text={
                committing
                  ? "Upload some, or drop them here."
                  : "Files pushed to this repository will appear here."
              }
            />
          ) : (
            <FolderItems
              changes={changes}
              empty="This folder is empty."
              entries={entries}
              menu={(entry, afterClose) => (
                <>
                  <CopyLinkItem route={{ ...routeTo(entry), ...onBranch }} />
                  {committing ? (
                    <>
                      <MenuItem
                        onClick={() =>
                          afterClose(() => setRenaming(entry.path))
                        }
                      >
                        <PencilSimpleIcon size={16} aria-hidden="true" /> Rename
                      </MenuItem>
                      <MenuItem
                        onClick={() => setMoving({ action: "Move", entry })}
                      >
                        <FolderOpenIcon size={16} aria-hidden="true" /> Move
                      </MenuItem>
                      <MenuItem onClick={() => setDeleting(entry)}>
                        <TrashIcon size={16} aria-hidden="true" /> Delete
                      </MenuItem>
                    </>
                  ) : null}
                </>
              )}
              nameField={(entry) =>
                renaming === entry.path && committing ? (
                  <NameField
                    entry={entry}
                    onCancel={() => setRenaming(null)}
                    onRename={(name) => {
                      setRenaming(null);
                      setMoving({
                        action: "Rename",
                        entry,
                        to: `${folder}${name}`,
                      });
                    }}
                    problemWith={(name) =>
                      name.includes("/")
                        ? "Names cannot contain slashes."
                        : movedItem(files, entry.path, `${folder}${name}`)
                            .problem
                    }
                  />
                ) : null
              }
              onDropOn={
                committing
                  ? (target, dragged) => {
                      const entry = entries.find((one) => one.path === dragged);
                      if (!entry) return;
                      const to = `${target.path}${entry.name}`;
                      const { problem } = movedItem(files, dragged, to);
                      if (problem) notify(problem, "error");
                      else setMoving({ action: "Move", entry, to });
                    }
                  : undefined
              }
              mode={mode}
              onOpen={openEntry}
              thumbnailUrl={(file, type) => blobUrl(repository, file, type)}
            />
          )}
        </FileDrop>
        {moving && committing ? (
          <MoveItem
            committing={committing}
            files={files}
            moving={moving}
            onClose={() => setMoving(null)}
            reload={reload}
            repository={repository}
          />
        ) : null}
        {deleting && committing ? (
          <DeleteItem
            committing={committing}
            entry={deleting}
            files={files}
            onClose={() => setDeleting(null)}
            reload={reload}
            repository={repository}
          />
        ) : null}
      </ToolbarSlot>
    </>
  );
}

export function FilesPage({
  chat,
  goBack,
  navigation,
  open,
  relay,
}: PageProps & {
  chat: ChatHost;
  goBack: Navigation["back"];
  open: Navigation["open"];
  relay: RelayData;
}) {
  const { session, viewer, scope } = useRelay(relay);
  // Each tab's count: what its list last reported, or a first read of the
  // tab that isn't showing.
  const [reported, setCounts] = useState<{
    repositories?: number;
    folders?: number;
  }>({});
  const listed = useRepositoryList(session);
  const folderList = useFolders(0);
  // One tint per channel that holds a repository or a Folder, the same in
  // both lists.
  const channels = [
    ...listed.repositories.map((repository) => repository.channelId),
    ...(folderList.status === "ready"
      ? folderList.folders.map((folder) => folder.channel)
      : []),
  ];
  const channelKey = channels.join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `channelKey` stands for `channels`
  const tint = useMemo(() => channelTints(channels), [channelKey]);
  const counts = {
    repositories:
      reported.repositories ??
      (listed.status === "ready" ? listed.repositories.length : undefined),
    folders:
      reported.folders ??
      (folderList.status === "ready" ? folderList.folders.length : undefined),
  };
  const target = navigation?.target;
  const route =
    target?.kind === "page" ? parseFilesRoute(target.route?.params) : null;
  const pageScope =
    (target?.kind === "page" && target.scope) || scope || undefined;
  const go = (next: FilesRoute | null) =>
    void open(filesTarget(next, pageScope));
  const params = target?.kind === "page" ? target.route?.params : undefined;
  const folderRoute = route ? null : parseFolderRoute(params);
  const tab =
    folderRoute || parseFoldersList(params) ? "folders" : "repositories";
  const toFolders = (next: FolderRoute | FoldersListRoute) =>
    void open(filesTarget(next, pageScope));
  const counted = (count: number | undefined) =>
    count === undefined ? undefined : (
      <span className={styles.tabCount}>{count}</span>
    );
  const heading = (
    <Tabs
      variant="capsule"
      label="Files tabs"
      value={tab}
      onValueChange={(value) =>
        value === "folders" ? toFolders({ list: "folders" }) : go(null)
      }
      items={[
        {
          value: "repositories",
          label: "Repositories",
          trailing: counted(counts.repositories),
        },
        {
          value: "folders",
          label: "Folders",
          trailing: counted(counts.folders),
        },
      ]}
    />
  );
  const guest = useGuest();
  if (guest && !route && !folderRoute)
    return (
      <FullPageSurface aria-label="Files">
        <p className="p-4 text-body">
          Repositories and Folders open from links in your channels.
        </p>
      </FullPageSurface>
    );
  return (
    <FullPageSurface aria-label="Files">
      {session && folderRoute ? (
        <FolderPage
          back={guest ? goBack : () => toFolders({ list: "folders" })}
          chat={chat}
          go={toFolders}
          key={folderRoute.folder}
          route={folderRoute}
          session={session}
        />
      ) : session && route ? (
        // A repository's own tabs head the page, as in 0.X.
        <RepositoryPage
          back={guest ? goBack : () => go(null)}
          chat={chat}
          go={go}
          key={`${route.owner}/${route.dtag}`}
          open={open}
          route={route}
          scope={pageScope}
          session={session}
          viewer={viewer}
        />
      ) : (
        <div className={styles.frame}>
          {/* The page title as a channel's header, as on Agents. */}
          <PanelHeader
            title={
              <Tabs
                variant="navigation"
                label="Files header"
                value="files"
                onValueChange={() => {}}
                showSelection={false}
                items={[
                  {
                    value: "files",
                    label: "Files",
                    icon: <FolderSimpleIcon size="1rem" />,
                  },
                ]}
              />
            }
          />
          <div className={styles.page}>
            {session && tab === "folders" ? (
              <FolderList
                heading={heading}
                onCount={(folders) => setCounts((was) => ({ ...was, folders }))}
                open={(folder) => toFolders({ folder })}
                session={session}
                tint={tint}
                viewer={viewer}
              />
            ) : session ? (
              <RepositoryList
                go={go}
                heading={heading}
                onCount={(repositories) =>
                  setCounts((was) => ({ ...was, repositories }))
                }
                session={session}
                tint={tint}
                viewer={viewer}
              />
            ) : (
              <p className="text-body" role="status">
                Connecting to your community…
              </p>
            )}
          </div>
        </div>
      )}
    </FullPageSurface>
  );
}
