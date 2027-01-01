/** The commits behind a branch that touched a file, a folder or anything, read
 * a page at a time from the repository server, and one commit's change to one
 * file. */
import { useEffect, useRef, useState } from "react";
import type { GitCommit } from "../../src/features/repos/git";
import { inCommunity } from "../../web/app/community";
import type { RepoFile } from "../shared/file-server/paths";

type Coordinate = Readonly<{ owner: string; dtag: string }>;

export type HistoryCommit = Readonly<
  GitCommit & {
    /** For a file's history: its path in this commit. */
    path?: string;
    /** Its path before, when this commit renamed it. */
    from?: string;
    /** This commit deleted it. */
    removed?: true;
  }
>;

type Page = Readonly<{
  head: string | null;
  commits: readonly HistoryCommit[];
  more: boolean;
}>;

/** What the repository server answers at `route`. */
export async function ask<T>(
  route: string,
  { owner, dtag }: Coordinate,
  params: Record<string, string | readonly string[] | undefined>,
  signal: AbortSignal,
): Promise<T> {
  const query = new URLSearchParams({ owner, dtag });
  for (const [name, value] of Object.entries(params))
    for (const one of [value ?? []].flat()) query.append(name, one);
  const response = await fetch(inCommunity(`/api/web/repo/${route}?${query}`), {
    signal,
  });
  if (!response.ok) throw new Error("Unable to load the repository.");
  return response.json();
}

/** What `commit` did to the file at `path`, called `from` before it; null when
 * there is too much of it. */
export const readChange = (
  repository: Coordinate,
  { commit, from, path }: { commit: string; from?: string; path: string },
  signal: AbortSignal,
) =>
  ask<{ patch: string | null }>(
    "change",
    repository,
    { commit, path, from },
    signal,
  ).then((answer) => answer.patch);

/** Every file as `commit` left it. */
export const readFilesAt = (
  repository: Coordinate,
  commit: string,
  signal: AbortSignal,
) =>
  ask<{ files: readonly RepoFile[] }>(
    "change",
    repository,
    { commit, path: "/", files: "" },
    signal,
  ).then((answer) => answer.files);

export type Undo = Readonly<{
  files: readonly Readonly<{
    path: string;
    /** Its path now, when undoing gives it back another. */
    from?: string;
    /** Lines, null for a file that isn't text. */
    added: number | null;
    removed: number | null;
  }>[];
  /** Files later commits changed in the same places. */
  conflicts: readonly string[];
}>;

/** What undoing `commit` would change on branch `ref` now, the default one when
 * absent. */
export const readUndo = (
  repository: Coordinate,
  params: { commit: string; ref: string | undefined },
) => ask<Undo>("undo", repository, params, AbortSignal.timeout(60_000));

const NO_COMMITS: readonly HistoryCommit[] = [];

/** The commits that touched `path` (all of them when empty) on `ref`, whose
 * newest is `head`: a page at first, the next with `older`. With `known`, the
 * first ones are had already and nothing is read before `older`. */
export function useHistory(
  { owner, dtag }: Coordinate,
  {
    head,
    known,
    path,
    ref,
  }: {
    head: string | null | undefined;
    known?: readonly HistoryCommit[];
    path: string;
    ref: string | undefined;
  },
) {
  const subject = `${owner}/${dtag}@${ref ?? ""}:${path}`;
  const [held, setHeld] = useState<{
    subject: string;
    /** The branch's newest commit these were read behind. */
    head: string | null;
    commits: readonly HistoryCommit[];
    more: boolean;
  }>();
  const [status, setStatus] = useState<"loading" | "error">();
  const reading = useRef<AbortController>(undefined);
  const starts = known === undefined;
  const read = (skip: number, before: readonly HistoryCommit[]) => {
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    setStatus("loading");
    ask<Page>(
      "history",
      { owner, dtag },
      { path, ref, skip: skip ? String(skip) : undefined },
      controller.signal,
    ).then(
      (page) => {
        // A push came between two pages: they don't fit together. The first
        // ones had already are on their way anew.
        if (skip && page.head !== head)
          return starts ? read(0, NO_COMMITS) : setStatus(undefined);
        setHeld({
          subject,
          head: page.head,
          commits: [...before, ...page.commits],
          more: page.more,
        });
        setStatus(undefined);
      },
      () => controller.signal.aborted || setStatus("error"),
    );
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: `subject` stands for what `read` closes over
  useEffect(() => {
    if (starts && head) read(0, NO_COMMITS);
    return () => reading.current?.abort();
  }, [subject, head, starts]);
  // After a push the old list stays until the new one is read; another file's
  // never shows, nor older commits that would leave a gap.
  const fits =
    held?.subject === subject && (starts || held.head === head)
      ? held
      : undefined;
  const commits = [...(known ?? NO_COMMITS), ...(fits?.commits ?? NO_COMMITS)];
  return {
    commits,
    failed: status === "error",
    loading: status === "loading",
    more: fits?.more ?? !starts,
    older: () => read(commits.length, fits?.commits ?? NO_COMMITS),
    ready: !starts || fits !== undefined,
    retry: () => read(0, NO_COMMITS),
  };
}
