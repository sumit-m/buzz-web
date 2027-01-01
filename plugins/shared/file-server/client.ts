/**
 * Repository reads from the page. Listings come through the host's
 * project-git read; file bytes and dates through the web
 * worker's own routes (`web/broker/repo-files.ts`). Both reach the repository
 * server next to the relay (server/files), as the signed-in user; the
 * browser keeps no copy of a repository.
 */
import type { GitSnapshot } from "../../../src/features/repos/git";
import type { RelaySession } from "../../../src/features/relay/session";
import { inCommunity } from "../../../web/app/community";
import { fileName, type RepoFile, sidecarPathFor } from "./paths";
import {
  type FileLocation,
  locationFromMatches,
  type Repository,
} from "./relocate";

const ROUTES = "/api/web/repo";

/** Per file path: when it was first added and last changed (Unix seconds). */
export type FileDates = Readonly<Record<string, readonly [number, number]>>;
/** Each file's latest commit: its subject and author. */
export type FileCommits = Readonly<Record<string, readonly [string, string]>>;

export function blobUrl(
  repository: Pick<Repository, "owner" | "dtag">,
  file: Pick<RepoFile, "hash">,
  type: string,
) {
  const query = new URLSearchParams({
    owner: repository.owner,
    dtag: repository.dtag,
    oid: file.hash,
    type,
  });
  return inCommunity(`${ROUTES}/blob?${query}`);
}

/** An archive in the repository: its entries (`list`) or one of them. */
export function archiveUrl(
  repository: Pick<Repository, "owner" | "dtag">,
  file: Pick<RepoFile, "hash" | "path">,
  route: "list" | "entry",
  entry: Record<string, string> = {},
) {
  const query = new URLSearchParams({
    owner: repository.owner,
    dtag: repository.dtag,
    oid: file.hash,
    name: fileName(file.path),
    ...entry,
  });
  return inCommunity(`${ROUTES}/archive/${route}?${query}`);
}

export async function readText(
  repository: Pick<Repository, "owner" | "dtag">,
  file: Pick<RepoFile, "hash">,
) {
  const response = await fetch(blobUrl(repository, file, "text/plain"));
  if (!response.ok) throw new Error("Unable to load the file.");
  return response.text();
}

/** The repository at its default branch, or at branch or tag `ref` (its
 * full name), which the worker's own route reads. */
export async function readRepository(
  session: RelaySession,
  repository: Pick<Repository, "owner" | "dtag">,
  signal: AbortSignal,
  ref?: string,
): Promise<GitSnapshot> {
  if (ref) {
    const query = new URLSearchParams({
      owner: repository.owner,
      dtag: repository.dtag,
      ref,
    });
    const response = await fetch(inCommunity(`${ROUTES}/snapshot?${query}`), {
      signal,
    });
    if (!response.ok)
      throw Object.assign(new Error("Unable to load the branch."), {
        status: response.status,
      });
    return response.json();
  }
  if (!session.projectGit) throw new Error("Unable to read repositories here.");
  return session.projectGit.read(
    { owner: repository.owner, dtag: repository.dtag },
    signal,
  );
}

/**
 * The file named `imageName` in a repository that has it, with its sidecar.
 * The repositories are
 * read at once and the first to have the file answers (a generated file is
 * normally in one), so a large one being cloned for the first time doesn't
 * hold up the others. Throws when it found nothing and some repository
 * couldn't be read.
 */
export async function findLocation(
  session: RelaySession,
  repositories: readonly Repository[],
  imageName: string,
  signal: AbortSignal,
): Promise<FileLocation | null> {
  const sidecarName = fileName(sidecarPathFor(imageName));
  const look = (repository: Repository) =>
    readRepository(session, repository, signal).then(
      (snapshot) => {
        const paths = snapshot.files
          .map((file) => file.path)
          .filter((path) => [imageName, sidecarName].includes(fileName(path)));
        return locationFromMatches(repository, paths, imageName);
      },
      () => undefined,
    );
  // Two at a time: the broker serves two repository reads at once.
  const found = await new Promise<FileLocation | null | undefined>(
    (resolve) => {
      const queue = [...repositories];
      let running = 0;
      let unread = false;
      let done = false;
      const next = () => {
        if (done) return;
        const repository = queue.shift();
        if (!repository) {
          if (!running) resolve(unread ? undefined : null);
          return;
        }
        running++;
        void look(repository).then((location) => {
          running--;
          if (location) {
            done = true;
            resolve(location);
            return;
          }
          if (location === undefined) unread = true;
          next();
        });
      };
      next();
      next();
    },
  );
  if (found === undefined) throw new Error("Unable to load some repositories.");
  return found;
}

/** Each file's created and last changed times, and its latest commit's
 * subject and author, from the history the repository server holds (the
 * last 100 commits). */
export async function readDates(
  repository: Pick<Repository, "owner" | "dtag">,
  signal: AbortSignal,
  ref?: string,
): Promise<{ head: string | null; dates: FileDates; last: FileCommits }> {
  const query = new URLSearchParams({
    owner: repository.owner,
    dtag: repository.dtag,
    ...(ref ? { ref } : {}),
  });
  const response = await fetch(inCommunity(`${ROUTES}/dates?${query}`), {
    signal,
  });
  if (!response.ok) throw new Error("Unable to load the file dates.");
  const body = await response.json();
  return { ...body, last: body.last ?? {} };
}

const WATCH_RETRY_MS = 5_000;

/**
 * Calls `changed` with the repository's new head after each push, or with
 * null when pushes may have been missed (the relay socket came back), until
 * `signal` aborts. Follows the worker's `/api/web/repo/watch` stream.
 */
export function watchHeads(
  repository: Pick<Repository, "owner" | "dtag">,
  changed: (head: string | null) => void,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({
    owner: repository.owner,
    dtag: repository.dtag,
  });
  const follow = async () => {
    for (let first = true; !signal.aborted; first = false) {
      try {
        const response = await fetch(inCommunity(`${ROUTES}/watch?${query}`), {
          signal,
        });
        if (!response.ok || !response.body) throw new Error("No watch");
        if (!first) changed(null);
        const reader = response.body
          .pipeThrough(new TextDecoderStream())
          .getReader();
        let buffered = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffered += value;
          const lines = buffered.split("\n");
          buffered = lines.pop() ?? "";
          for (const line of lines) {
            if (line === "reconnect") changed(null);
            else if (line.startsWith("head ")) changed(line.slice(5));
          }
        }
      } catch {
        if (signal.aborted) return;
      }
      await new Promise((resolve) => setTimeout(resolve, WATCH_RETRY_MS));
    }
  };
  void follow();
}

/** A file's new contents, its new path, an earlier version of it to `restore`
 * (as a commit left it, or found it), or its removal when it has none of them;
 * `was` is the blob the member saw, null for a new file. */
export type FileChange = Readonly<{
  path: string;
  was: string | null;
  content?: Blob;
  to?: string;
  restore?: Readonly<{ commit: string; path: string; before?: true }>;
}>;

/** Commits `changes`, or what takes commit `undo` back, as one commit by the
 * viewer (`author`). `at` is the commit
 * on screen, null for a repository with none. On branch `ref` (the default one
 * when absent) each file must still be as it was: `changed` is set on the
 * error when one isn't. A new `branch` starts at `at` instead. `job` names the
 * upload for `commitProgress` and `cancelCommit`, which sets `cancelled`. */
export async function commitFiles(
  { owner, dtag }: Pick<Repository, "owner" | "dtag">,
  {
    author,
    changes = [],
    job,
    ...plan
  }: {
    at: string | null;
    author: string;
    branch?: string | undefined;
    changes?: readonly FileChange[];
    job?: string | undefined;
    message: string;
    ref?: string | undefined;
    undo?: string | undefined;
  },
): Promise<{ commit: string; branch: string }> {
  const head = new Blob([
    JSON.stringify({
      ...plan,
      name: author,
      changes: changes.map(({ path, was, content, to, restore }) => ({
        path,
        was,
        size: content?.size,
        to,
        restore,
      })),
    }),
  ]);
  const query = new URLSearchParams({
    owner,
    dtag,
    plan: String(head.size),
    ...(job ? { job } : {}),
  });
  const response = await fetch(inCommunity(`${ROUTES}/commit?${query}`), {
    method: "POST",
    body: new Blob([
      head,
      ...changes.flatMap(({ content }) => (content ? [content] : [])),
    ]),
  });
  const answer = (await response.json().catch(() => ({}))) as {
    commit?: string;
    branch?: string;
    error?: string;
    changed?: boolean;
  };
  if (!response.ok || !answer.commit || !answer.branch)
    throw Object.assign(
      new Error(answer.error ?? `Unable to commit (error ${response.status})`),
      {
        changed: answer.changed === true,
        cancelled: response.status === 499,
      },
    );
  return { commit: answer.commit, branch: answer.branch };
}

/** The bytes the server has taken of commit upload `job`, null before it
 * starts and once it is over. */
export async function commitProgress(job: string): Promise<number | null> {
  const response = await fetch(
    inCommunity(`${ROUTES}/commit/progress?job=${job}`),
  );
  if (!response.ok) return null;
  return ((await response.json()) as { bytes: number | null }).bytes;
}

export const cancelCommit = (job: string) =>
  fetch(inCommunity(`${ROUTES}/commit/cancel?job=${job}`), { method: "POST" });

/** Adds `media` and its sidecar to `folder` of the repository's branch as
 * one commit by the viewer (`author`). Nothing there is replaced: `exists`
 * is set on the error when a file of that name is already in the folder. */
export async function saveToRepository(
  { owner, dtag }: Pick<Repository, "owner" | "dtag">,
  {
    folder,
    name,
    media,
    sidecar,
    author,
    message,
  }: {
    folder: string;
    name: string;
    media: Blob;
    sidecar: Blob;
    author: string;
    message?: string | undefined;
  },
) {
  const query = new URLSearchParams({
    owner,
    dtag,
    folder,
    name,
    sidecar: String(sidecar.size),
    author,
    ...(message ? { message } : {}),
  });
  const response = await fetch(inCommunity(`${ROUTES}/save?${query}`), {
    method: "POST",
    body: new Blob([sidecar, media]),
  });
  const answer = (await response.json().catch(() => ({}))) as {
    error?: string;
    exists?: boolean;
  };
  if (!response.ok)
    throw Object.assign(
      new Error(
        answer.error ?? `The server returned an error (${response.status})`,
      ),
      { exists: answer.exists === true },
    );
}
