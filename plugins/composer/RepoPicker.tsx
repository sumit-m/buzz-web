/** Save to repository, as 0.X's `ComposerRepoFolderPopup`: the channel's
 * repositories, then one's folders under a "Filter or new folder" box. The
 * value is `<owner>/<dtag>:<folder>/`. Folders come from the repository
 * server (plugins/files/client.ts), kept in memory for a minute. */
import { useEffect, useState } from "react";
import type { RelaySession } from "../../src/features/relay/session";
import {
  ArrowLeftIcon,
  CaretRightIcon,
  FolderPlusIcon,
} from "../../src/shared/design-system/icons/index";
import { Input } from "../../src/shared/design-system/ui/Input";
import { readRepository } from "../files/client";
import {
  folderSuggestions,
  foldersFromFilePaths,
  normalizeFolder,
} from "./folders";
import styles from "./Panel.module.css";

export type Repository = Readonly<{
  owner: string;
  dtag: string;
  name: string;
}>;

const FRESH_MS = 60_000;
const cache = new Map<string, { at: number; folders: Promise<string[]> }>();

function readFolders(session: RelaySession, repository: Repository) {
  const key = `${repository.owner}/${repository.dtag}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.folders;
  const folders = readRepository(
    session,
    repository,
    new AbortController().signal,
  ).then((snapshot) =>
    foldersFromFilePaths(snapshot.files.map((file) => file.path)),
  );
  cache.set(key, { at: Date.now(), folders });
  folders.catch(() => cache.delete(key));
  return folders;
}

type Folders =
  | { status: "loading" }
  | { status: "ready"; folders: string[] }
  | { status: "error" };

function useFolders(session: RelaySession, repository: Repository): Folders {
  const [state, setState] = useState<Folders>({ status: "loading" });
  useEffect(() => {
    let live = true;
    setState({ status: "loading" });
    readFolders(session, repository).then(
      (folders) => live && setState({ status: "ready", folders }),
      () => live && setState({ status: "error" }),
    );
    return () => {
      live = false;
    };
  }, [session, repository]);
  return state;
}

function FolderPicker({
  defaultFolder,
  onBack,
  onPick,
  repository,
  session,
}: {
  defaultFolder?: string | undefined;
  onBack: (() => void) | null;
  onPick(folder: string): void;
  repository: Repository;
  session: RelaySession;
}) {
  const [query, setQuery] = useState("");
  const folders = useFolders(session, repository);
  const recent = defaultFolder ? [normalizeFolder(defaultFolder)] : [];
  const rows = folderSuggestions(
    folders.status === "ready" ? folders.folders : [],
    query,
    recent,
  );
  return (
    <div className={styles.folderPicker}>
      <p className={styles.repoName}>{repository.name}</p>
      <Input
        autoFocus
        controlSize="sm"
        aria-label={`Folder in ${repository.name}`}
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
          <p className={styles.folderNote}>Loading folders…</p>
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
          <ArrowLeftIcon size={14} /> Repos
        </button>
      ) : null}
    </div>
  );
}

/** The repository list under the control's label; a repository's folders
 * under its name alone, as 0.X's second step. */
export function RepoPicker({
  defaultFolder,
  label,
  onPick,
  repositories,
  session,
}: {
  defaultFolder?: string | undefined;
  label: string;
  onPick(value: string): void;
  repositories: readonly Repository[];
  session: RelaySession;
}) {
  const [chosen, setChosen] = useState<Repository | null>(
    repositories.length === 1 ? (repositories[0] ?? null) : null,
  );
  const heading = <p className={`text-caption ${styles.heading}`}>{label}</p>;
  if (repositories.length === 0)
    return (
      <>
        {heading}
        <p className={`${styles.folderNote} ${styles.repoList}`}>
          No repositories are bound to this channel.
        </p>
      </>
    );
  if (chosen)
    return (
      <FolderPicker
        defaultFolder={defaultFolder}
        onBack={repositories.length > 1 ? () => setChosen(null) : null}
        onPick={(folder) => onPick(`${chosen.owner}/${chosen.dtag}:${folder}`)}
        repository={chosen}
        session={session}
      />
    );
  return (
    <div className={styles.repoList}>
      {heading}
      {repositories.map((repository) => (
        <button
          className={`${styles.pickRow} ${styles.between}`}
          key={`${repository.owner}/${repository.dtag}`}
          onClick={() => setChosen(repository)}
          type="button"
        >
          <span className={styles.pickLabel}>{repository.name}</span>
          <CaretRightIcon size={14} className={styles.subtle} />
        </button>
      ))}
    </div>
  );
}
