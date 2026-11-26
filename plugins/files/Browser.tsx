/**
 * The Files page: the repositories bound to the viewer's channels, then a
 * repository's folders as tiles or details, and its files. The browser
 * counterpart of 0.X's repository Files tab with its tiles view.
 */
import { useEffect, useRef, useState } from "react";
import type { Conversation } from "../../src/features/conversation/service";
import type { Navigation } from "../../src/features/navigation/controller";
import type {
  JsonValue,
  NavigationScope,
} from "../../src/features/navigation/targets";
import type { PageProps } from "../../src/features/pages/service";
import { entityTarget } from "../../src/features/repos/routes";
import type { GitSnapshot } from "../../src/features/repos/git";
import type { RelayData } from "../../src/features/relay/service";
import type { RelaySession } from "../../src/features/relay/session";
import {
  ArrowClockwiseIcon,
  ArrowSquareOutIcon,
  FolderSimpleIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { FullPageSurface } from "../../src/shared/design-system/ui/FullPageSurface";
import { useRelay } from "../media/GeneratedMessage";
import { blobUrl, readDates, readRepository, watchHeads } from "./client";
import { FileView } from "./FileView";
import {
  changedMedia,
  type Entry,
  existingFolder,
  fileName,
  folderEntries,
  folderOf,
  folderTrail,
  imageMimeForPath,
  readViewMode,
  videoMimeForPath,
  writeViewMode,
} from "./paths";
import type { Repository } from "./relocate";
import { useRepositories } from "./repositories";
import {
  type FileDates,
  needsDates,
  readSort,
  sortEntries,
  writeSort,
} from "./sort";
import { thumbnail } from "./thumbnails";
import { FolderDetails, FolderTiles, SortMenu, ViewModeToggle } from "./Tiles";
import styles from "./Files.module.css";

export const PLUGIN_ID = "buzz-web.files";
export const PAGE_ID = "files";

export type FilesRoute = { owner: string; dtag: string; path?: string };

export function parseFilesRoute(
  params: JsonValue | undefined,
): FilesRoute | null {
  if (!params || typeof params !== "object" || Array.isArray(params))
    return null;
  const { owner, dtag, path } = params as Record<string, unknown>;
  if (
    typeof owner !== "string" ||
    !/^[0-9a-f]{64}$/.test(owner) ||
    typeof dtag !== "string" ||
    !/^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,63}$/.test(dtag) ||
    (path !== undefined && (typeof path !== "string" || path.length > 4096))
  )
    return null;
  return { owner, dtag, ...(path ? { path } : {}) };
}

export function filesTarget(route: FilesRoute | null, scope?: NavigationScope) {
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
 * again. */
function useSnapshot(
  session: RelaySession,
  route: FilesRoute,
  refresh: number,
) {
  const [state, setState] = useState<
    | { status: "loading"; attempt: number }
    | { status: "ready"; snapshot: GitSnapshot }
    | { status: "error"; message: string }
  >({ status: "loading", attempt: 0 });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `refresh` reads again
  useEffect(() => {
    const controller = new AbortController();
    setState((current) =>
      current.status === "ready" ? current : { status: "loading", attempt: 0 },
    );
    void (async () => {
      for (let attempt = 0; attempt < READ_ATTEMPTS; attempt++) {
        try {
          const snapshot = await readRepository(
            session,
            route,
            controller.signal,
          );
          if (!controller.signal.aborted)
            setState({ status: "ready", snapshot });
          return;
        } catch (error) {
          if (controller.signal.aborted) return;
          if (attempt + 1 === READ_ATTEMPTS) {
            setState({
              status: "error",
              message: error instanceof Error ? error.message : String(error),
            });
            return;
          }
          setState({ status: "loading", attempt: attempt + 1 });
        }
      }
    })();
    return () => controller.abort();
  }, [session, route.owner, route.dtag, refresh]);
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
function useLiveSnapshot(session: RelaySession, route: FilesRoute) {
  const [refresh, setRefresh] = useState(0);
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
  return { state, reload: () => setRefresh((n) => n + 1) };
}

/** Each file's dates for sorting by them, read once per head. */
function useDates(
  route: FilesRoute,
  head: string | null | undefined,
  wanted: boolean,
) {
  const [dates, setDates] = useState<{
    head: string | null;
    dates: FileDates;
  } | null>(null);
  const { owner, dtag } = route;
  useEffect(() => {
    if (!wanted || head === undefined || dates?.head === head) return;
    const controller = new AbortController();
    readDates({ owner, dtag }, controller.signal).then(
      (read) => setDates(read),
      () => {},
    );
    return () => controller.abort();
  }, [owner, dtag, head, wanted, dates?.head]);
  return dates?.dates ?? null;
}

function RepositoryList({
  go,
  session,
}: {
  go(route: FilesRoute): void;
  session: RelaySession;
}) {
  const repositories = useRepositories(session);
  return (
    <>
      <h1 className="text-title">Files</h1>
      <p className={`text-body ${styles.subtle}`}>
        Repositories in your channels.
      </p>
      {repositories.length ? (
        <div className={styles.iconGrid} data-testid="files-repositories">
          {repositories.map((repository) => (
            <button
              className={styles.iconTile}
              key={`${repository.owner}/${repository.dtag}`}
              onClick={() =>
                go({ owner: repository.owner, dtag: repository.dtag })
              }
              type="button"
            >
              <FolderSimpleIcon size={18} aria-hidden="true" />
              <span className={`text-body ${styles.truncate}`}>
                {repository.name}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-body" role="status">
          No repositories yet.
        </p>
      )}
    </>
  );
}

function RepositoryView({
  conversation,
  go,
  open,
  route,
  scope,
  session,
  viewer,
}: {
  conversation: Conversation;
  go(route: FilesRoute | null): void;
  open: Navigation["open"];
  route: FilesRoute;
  scope: NavigationScope | undefined;
  session: RelaySession;
  viewer: string | undefined;
}) {
  const { state, reload } = useLiveSnapshot(session, route);
  const [mode, setMode] = useState(readViewMode);
  const [sort, setSort] = useState(readSort);
  const known = useRepositories(session).find(
    (candidate) =>
      candidate.owner === route.owner && candidate.dtag === route.dtag,
  );
  const repository: Repository = known ?? {
    owner: route.owner,
    dtag: route.dtag,
    name: route.dtag,
    channelId: null,
  };
  const path = route.path ?? "";
  const ready = state.status === "ready";
  const files = ready ? state.snapshot.files : [];
  const file = files.find((candidate) => candidate.path === path) ?? null;
  const asked = file
    ? folderOf(path)
    : path && !path.endsWith("/")
      ? `${path}/`
      : path;
  // A file or folder moved or deleted elsewhere falls back to the nearest
  // folder that still has files, as 0.X's Files view did.
  const folder = ready ? existingFolder(files, asked) : asked;
  const gone =
    ready && folder !== asked
      ? `${fileName(path.replace(/\/$/, ""))} is no longer in ${repository.name}.`
      : null;
  const dates = useDates(
    route,
    ready ? state.snapshot.head : undefined,
    needsDates(sort),
  );
  const entries = sortEntries(folderEntries(files, folder), files, dates, sort);
  const openEntry = (entry: Entry) =>
    go({ owner: route.owner, dtag: route.dtag, path: entry.path });
  const at = (path: string) =>
    go({ owner: route.owner, dtag: route.dtag, ...(path ? { path } : {}) });

  return (
    <>
      <header className={styles.header}>
        <nav aria-label="Folder" className={styles.crumbs}>
          <Button variant="link" size="text" onClick={() => go(null)}>
            Files
          </Button>
          <span className={styles.subtle}>/</span>
          <Button variant="link" size="text" onClick={() => at("")}>
            <span className="text-heading">{repository.name}</span>
          </Button>
          {folderTrail(folder).map((crumb) => (
            <span className={styles.crumb} key={crumb.path}>
              <span className={styles.subtle}>/</span>
              <Button variant="link" size="text" onClick={() => at(crumb.path)}>
                {crumb.name}
              </Button>
            </span>
          ))}
          {file ? (
            <span className={styles.crumb}>
              <span className={styles.subtle}>/</span>
              <span className="text-body">
                {file.path.slice(folder.length)}
              </span>
            </span>
          ) : null}
        </nav>
        <div className={styles.headerActions}>
          {!file ? (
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
          <Button
            variant="ghost"
            size="sm"
            shape="icon"
            aria-label="Refresh"
            title="Refresh"
            onClick={reload}
          >
            <ArrowClockwiseIcon size={16} aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            shape="icon"
            aria-label="Open in Repositories"
            title="Open in Repositories"
            onClick={() =>
              scope &&
              void open(
                entityTarget(
                  { type: "repo", owner: route.owner, dtag: route.dtag },
                  scope,
                ),
              )
            }
          >
            <ArrowSquareOutIcon size={16} aria-hidden="true" />
          </Button>
        </div>
      </header>
      {state.status === "loading" ? (
        <p className="text-body" role="status">
          {state.attempt
            ? "Still downloading the repository. A first visit to a large repository takes a while…"
            : "Loading the repository…"}
        </p>
      ) : state.status === "error" ? (
        <div role="alert">
          <p className="text-body">The repository couldn't be read.</p>
          <Button onClick={reload}>Retry</Button>
        </div>
      ) : file ? (
        <FileView
          conversation={conversation}
          file={file}
          files={files}
          key={file.path}
          onMoved={(moved) => {
            reload();
            go({
              owner: moved.repository.owner,
              dtag: moved.repository.dtag,
              path: moved.imagePath,
            });
          }}
          open={open}
          repository={repository}
          scope={scope}
          session={session}
          viewer={viewer}
        />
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
      {state.status !== "ready" || file ? null : !entries.length ? (
        <p className="text-body" role="status">
          {files.length ? "This folder is empty." : "No files yet."}
        </p>
      ) : mode === "tiles" ? (
        <FolderTiles
          entries={entries}
          onOpen={openEntry}
          repository={repository}
        />
      ) : (
        <FolderDetails entries={entries} onOpen={openEntry} />
      )}
    </>
  );
}

export function FilesPage({
  conversation,
  navigation,
  open,
  relay,
}: PageProps & {
  conversation: Conversation;
  open: Navigation["open"];
  relay: RelayData;
}) {
  const { session, viewer, scope } = useRelay(relay);
  const target = navigation?.target;
  const route =
    target?.kind === "page" ? parseFilesRoute(target.route?.params) : null;
  const pageScope =
    (target?.kind === "page" && target.scope) || scope || undefined;
  const go = (next: FilesRoute | null) =>
    void open(filesTarget(next, pageScope));
  return (
    <FullPageSurface aria-label="Files">
      <div className={styles.page}>
        {!session ? (
          <p className="text-body" role="status">
            Connecting to your community…
          </p>
        ) : route ? (
          <RepositoryView
            conversation={conversation}
            go={go}
            key={`${route.owner}/${route.dtag}`}
            open={open}
            route={route}
            scope={pageScope}
            session={session}
            viewer={viewer}
          />
        ) : (
          <RepositoryList go={go} session={session} />
        )}
      </div>
    </FullPageSurface>
  );
}
