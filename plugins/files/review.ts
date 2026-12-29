/** A review against its repository's branch, and merging it: asked of the
 * repository server through the worker (`web/broker/repo-files.ts`), as the
 * signed-in user. */
import { sentence } from "../shared/sentence";
import { inCommunity } from "../../web/app/community";

type Coordinate = Readonly<{ owner: string; dtag: string }>;

export type MergeMethod = "merge" | "squash" | "ff";

export type Comparison = {
  branch: string;
  head: string;
  tip: string;
  /** Where the review left the branch; null when no shared history is in reach. */
  base: string | null;
  /** The review's commits, oldest first. */
  commits: { hash: string; author: string; date: number; subject: string }[];
  /** The whole range as one patch; null when too large to send. */
  diff: string | null;
  /** Commits the branch gained since the review left it. */
  behind: number;
  /** The branch already holds the review's tip, or all of its changes. */
  merged: boolean;
  conflicts: string[];
};

export async function readComparison(
  { owner, dtag }: Coordinate,
  commit: string,
  /** Where a merged review had left the branch. */
  base: string | undefined,
  signal: AbortSignal,
): Promise<Comparison> {
  const query = new URLSearchParams({
    owner,
    dtag,
    commit,
    ...(base ? { base } : {}),
  });
  const response = await fetch(inCommunity(`/api/web/repo/compare?${query}`), {
    signal,
  });
  if (!response.ok) throw new Error("Unable to compare the review.");
  return response.json();
}

/** Merges `commit` into the branch last seen at `head`, as `name`. A refusal
 * carries the server's reason; `stale` when the branch moved first. */
export async function mergeReview(
  { owner, dtag }: Coordinate,
  merge: {
    commit: string;
    head: string;
    method: MergeMethod;
    message: string;
    name: string;
  },
): Promise<{ commit: string; branch: string }> {
  const response = await fetch(inCommunity("/api/web/repo/merge"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ owner, dtag, ...merge }),
  });
  const answer = (await response.json().catch(() => ({}))) as {
    commit?: string;
    branch?: string;
    error?: string;
    stale?: boolean;
  };
  if (!response.ok || !answer.commit || !answer.branch)
    throw Object.assign(
      new Error(
        sentence(
          answer.error ?? `The server returned an error (${response.status})`,
        ),
      ),
      { stale: answer.stale === true },
    );
  return { commit: answer.commit, branch: answer.branch };
}
