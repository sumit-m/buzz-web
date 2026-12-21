/** Save to repository, as 0.X's `ComposerRepoFolderPopup`: the channel's
 * repositories, then one's folders under a "Filter or new folder" box. The
 * value is `<owner>/<dtag>:<folder>/`. Folders come from the repository
 * server (plugins/files/client.ts), kept in memory for a minute. The
 * channel's Folders (plugins/files/folders.ts) are listed after them, as
 * `folder:<name>:<folder>/`. */
import { useEffect, useState } from "react";
import type { RelaySession } from "../../src/features/relay/session";
import {
  ArrowLeftIcon,
  CaretRightIcon,
  FolderPlusIcon,
  FolderSimpleIcon,
} from "../../src/shared/design-system/icons/index";
import { Input } from "../../src/shared/design-system/ui/Input";
import { readRepository } from "../files/client";
import { listDirs } from "../files/folders";
import { FolderGitIcon } from "../shared/icons";
import {
  folderSuggestions,
  foldersFromFilePaths,
  normalizeFolder,
} from "./folders";
import styles from "./Panel.module.css";
import { LoadingSpinner } from "../shared/LoadingSpinner";

export type Repository = Readonly<{
  owner: string;
  dtag: string;
  name: string;
}>;

/** A place to save to: a repository, or a Folder by name. */
type Destination =
  | { kind: "repo"; repository: Repository }
  | { kind: "folder"; name: string };

const FRESH_MS = 60_000;
const cache = new Map<string, { at: number; folders: Promise<string[]> }>();

const destinationKey = (destination: Destination) =>
  destination.kind === "repo"
    ? `${destination.repository.owner}/${destination.repository.dtag}`
    : `folder:${destination.name}`;

const destinationName = (destination: Destination) =>
  destination.kind === "repo" ? destination.repository.name : destination.name;

function readFolders(session: RelaySession, destination: Destination) {
  const key = destinationKey(destination);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.folders;
  const folders =
    destination.kind === "repo"
      ? readRepository(
          session,
          destination.repository,
          new AbortController().signal,
        ).then((snapshot) =>
          foldersFromFilePaths(snapshot.files.map((file) => file.path)),
        )
      : listDirs(destination.name);
  cache.set(key, { at: Date.now(), folders });
  folders.catch(() => cache.delete(key));
  return folders;
}

type Folders =
  | { status: "loading" }
  | { status: "ready"; folders: string[] }
  | { status: "error" };

function useFolders(session: RelaySession, destination: Destination): Folders {
  const [state, setState] = useState<Folders>({ status: "loading" });
  useEffect(() => {
    let live = true;
    setState({ status: "loading" });
    readFolders(session, destination).then(
      (folders) => live && setState({ status: "ready", folders }),
      () => live && setState({ status: "error" }),
    );
    return () => {
      live = false;
    };
  }, [session, destination]);
  return state;
}

function FolderPicker({
  defaultFolder,
  destination,
  onBack,
  onPick,
  session,
}: {
  defaultFolder?: string | undefined;
  destination: Destination;
  onBack: (() => void) | null;
  onPick(folder: string): void;
  session: RelaySession;
}) {
  const [query, setQuery] = useState("");
  const folders = useFolders(session, destination);
  const name = destinationName(destination);
  const recent = defaultFolder ? [normalizeFolder(defaultFolder)] : [];
  const rows = folderSuggestions(
    folders.status === "ready" ? folders.folders : [],
    query,
    recent,
  );
  return (
    <div className={styles.folderPicker}>
      <p className={styles.repoName}>{name}</p>
      <Input
        autoFocus
        controlSize="sm"
        aria-label={`Folder in ${name}`}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && query.trim()) {
            event.preventDefault();
            onPick(normalizeFolder(query));
          }
        }}
        placeholder="Filter or new folder"
        value={query}
      />
      <div className={styles.folderRows}>
        {folders.status === "loading" ? (
          <p className={styles.folderNote}>
            <LoadingSpinner />
            Loading folders…
          </p>
        ) : null}
        {folders.status === "error" ? (
          <p className={`${styles.folderNote} ${styles.error}`}>
            Couldn't load folders. Type a folder instead.
          </p>
        ) : null}
        {rows.map((row) => (
          <button
            className={styles.pickRow}
            key={`${row.kind}:${row.path}`}
            onClick={() => onPick(row.path)}
            type="button"
          >
            {row.kind === "create" ? (
              <FolderPlusIcon size={14} className={styles.subtle} />
            ) : null}
            <span className={styles.pickLabel}>
              {row.kind === "root"
                ? "/"
                : row.kind === "create"
                  ? `Create ${row.path}`
                  : row.path}
            </span>
          </button>
        ))}
      </div>
      {onBack ? (
        <button className={styles.backRow} onClick={onBack} type="button">
          <ArrowLeftIcon size={14} /> Back
        </button>
      ) : null}
    </div>
  );
}

/** The repositories, then the Folders, each under its heading; a
 * destination's folders under its name alone, as 0.X's second step. */
export function RepoPicker({
  defaultFolder,
  folders,
  onPick,
  repositories,
  session,
}: {
  defaultFolder?: string | undefined;
  /** The names of the Folders bound to the channel. */
  folders: readonly string[];
  onPick(value: string): void;
  repositories: readonly Repository[];
  session: RelaySession;
}) {
  const destinations: Destination[] = [
    ...repositories.map((repository) => ({
      kind: "repo" as const,
      repository,
    })),
    ...folders.map((name) => ({ kind: "folder" as const, name })),
  ];
  const [chosen, setChosen] = useState<Destination | null>(
    destinations.length === 1 ? (destinations[0] ?? null) : null,
  );
  const heading = (
    <p className={`text-caption ${styles.heading} ${styles.iconHeading}`}>
      <FolderGitIcon size={14} /> Repositories
    </p>
  );
  if (destinations.length === 0)
    return (
      <>
        {heading}
        <p className={`${styles.folderNote} ${styles.repoList}`}>
          No repositories or Folders are bound to this channel.
        </p>
      </>
    );
  if (chosen)
    return (
      <FolderPicker
        defaultFolder={defaultFolder}
        destination={chosen}
        onBack={destinations.length > 1 ? () => setChosen(null) : null}
        onPick={(folder) =>
          onPick(
            chosen.kind === "repo"
              ? `${chosen.repository.owner}/${chosen.repository.dtag}:${folder}`
              : `folder:${chosen.name}:${folder}`,
          )
        }
        session={session}
      />
    );
  const row = (destination: Destination) => (
    <button
      className={`${styles.pickRow} ${styles.between}`}
      key={destinationKey(destination)}
      onClick={() => setChosen(destination)}
      type="button"
    >
      <span className={styles.pickLabel}>{destinationName(destination)}</span>
      <CaretRightIcon size={14} className={styles.subtle} />
    </button>
  );
  const repos = destinations.filter((d) => d.kind === "repo");
  const shared = destinations.filter((d) => d.kind === "folder");
  return (
    <div className={styles.repoList}>
      {heading}
      {repos.map(row)}
      {shared.length ? (
        <>
          {repos.length ? <hr className={styles.divider} /> : null}
          <p className={`text-caption ${styles.heading} ${styles.iconHeading}`}>
            <FolderSimpleIcon size={14} aria-hidden="true" /> Folders
          </p>
          {shared.map(row)}
        </>
      ) : null}
    </div>
  );
}
