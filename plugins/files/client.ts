/**
 * Repository reads and writes from the page. Listings come through the
 * host's project-git read; file bytes, dates and commits through the web
 * worker's own routes (`web/broker/repo-files.ts`). Both reach the repository
 * server next to the relay (server/repo-files), as the signed-in user; the
 * browser keeps no copy of a repository.
 */
import { nip19 } from "nostr-tools";
import type { GitSnapshot } from "../../src/features/repos/git";
import type { RelaySession } from "../../src/features/relay/session";
import { inCommunity } from "../../web/app/community";
import { sidecarPathFor } from "../media/sidecar";
import { fileName, type RepoFile } from "./paths";
import type { FileCommits, FileDates } from "./sort";
import {
  type CommitPlan,
  type FileLocation,
  locationFromMatches,
  type Repository,
} from "./relocate";

const ROUTES = "/api/web/repo";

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

export async function readText(
  repository: Pick<Repository, "owner" | "dtag">,
  file: Pick<RepoFile, "hash">,
) {
  const response = await fetch(blobUrl(repository, file, "text/plain"));
  if (!response.ok) throw new Error("The file could not be read");
  return response.text();
}

export function readRepository(
  session: RelaySession,
  repository: Pick<Repository, "owner" | "dtag">,
  signal: AbortSignal,
): Promise<GitSnapshot> {
  if (!session.projectGit) throw new Error("Repository reads are unavailable");
  return session.projectGit.read(
    { owner: repository.owner, dtag: repository.dtag },
    signal,
  );
}

/**
 * The file named `imageName` in a repository that has it, with its sidecar.
 * `preferPath` picks the copy being viewed in `prefer`. The repositories are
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
  prefer?: { repository: Repository; path: string },
): Promise<FileLocation | null> {
  const sidecarName = fileName(sidecarPathFor(imageName));
  const look = (repository: Repository) =>
    readRepository(session, repository, signal).then(
      (snapshot) => {
        const paths = snapshot.files
          .map((file) => file.path)
          .filter((path) => [imageName, sidecarName].includes(fileName(path)));
        const viewed =
          prefer &&
          prefer.repository.owner === repository.owner &&
          prefer.repository.dtag === repository.dtag
            ? prefer.path
            : null;
        return locationFromMatches(repository, paths, imageName, viewed);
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
  if (found === undefined)
    throw new Error("Some repositories couldn't be read");
  return found;
}

/** The commit author for a viewer: their profile name and `<npub>@buzz`. */
export function commitAuthor(
  session: RelaySession,
  viewer: string | undefined,
) {
  if (!viewer) return {};
  const npub = nip19.npubEncode(viewer);
  return {
    author:
      session.profiles.snapshot().get(viewer)?.name ?? `${npub.slice(0, 12)}…`,
    email: `${npub}@buzz`,
  };
}

/** Commits one plan, reading `url` adds through the relay's media first
 * (`channelId` for a private channel's uploads). */
export async function commit(
  session: RelaySession,
  plan: CommitPlan,
  {
    author,
    email,
    channelId,
  }: {
    author?: string | undefined;
    email?: string | undefined;
    channelId?: string | null;
  } = {},
): Promise<string | null> {
  const form = new FormData();
  const adds = await Promise.all(
    plan.adds.map(async (add, at) => {
      if ("from" in add)
        return {
          path: add.path,
          from: {
            owner: add.from.repository.owner,
            dtag: add.from.repository.dtag,
            path: add.from.path,
          },
          ...(add.optional ? { optional: true } : {}),
        };
      const response = await fetch(
        session.media(add.url, undefined, channelId ?? undefined) ?? add.url,
      );
      if (!response.ok) throw new Error(`Could not read ${fileName(add.path)}`);
      form.set(`file${at}`, await response.blob());
      return { path: add.path, file: `file${at}` };
    }),
  );
  form.set(
    "plan",
    JSON.stringify({
      owner: plan.repository.owner,
      dtag: plan.repository.dtag,
      renames: plan.renames,
      adds,
      deletes: plan.deletes,
      message: plan.message,
      ...(author ? { author } : {}),
      ...(email ? { email } : {}),
    }),
  );
  const response = await fetch(inCommunity(`${ROUTES}/commit`), {
    method: "POST",
    body: form,
  });
  const body = (await response.json().catch(() => ({}))) as {
    commit?: string | null;
    error?: string;
  };
  if (!response.ok)
    throw new Error(body.error ?? `Commit failed (${response.status})`);
  return body.commit ?? null;
}

/** Each file's created and last changed times, and its latest commit's
 * subject and author, from the history the repository server holds (the
 * last 100 commits). */
export async function readDates(
  repository: Pick<Repository, "owner" | "dtag">,
  signal: AbortSignal,
): Promise<{ head: string | null; dates: FileDates; last: FileCommits }> {
  const query = new URLSearchParams({
    owner: repository.owner,
    dtag: repository.dtag,
  });
  const response = await fetch(inCommunity(`${ROUTES}/dates?${query}`), {
    signal,
  });
  if (!response.ok) throw new Error("File dates are unavailable");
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
