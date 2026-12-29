// A review against its branch: what it changes, whether it merges, and the
// merge itself. Everything runs in the repository's bare clone through `git`,
// which answers with the exit code instead of throwing, since a merge that
// conflicts and a base that doesn't exist are answers here, not failures.
import { refusal } from "./refs";

export type Git = (
  args: string[],
  options?: {
    input?: Uint8Array;
    env?: Record<string, string>;
    /** Talks to the relay: signed in, without a time limit. */
    remote?: boolean;
  },
) => Promise<{ code: number; out: Buffer; err: string }>;

export const MERGE_METHODS = ["merge", "squash", "ff"] as const;
export type MergeMethod = (typeof MERGE_METHODS)[number];

export type Comparison = {
  head: string;
  tip: string;
  /** Where the review left the branch; null when they share no history
   * within what the clone holds. */
  base: string | null;
  /** The review's commits, oldest first. */
  commits: { hash: string; author: string; date: number; subject: string }[];
  /** The whole range as one patch; null past `limit` bytes. */
  diff: string | null;
  /** Commits the branch gained since the review left it. */
  behind: number;
  /** The branch already holds the review's tip, or all of its changes. */
  merged: boolean;
  /** Files that conflict with the branch; empty when it merges. */
  conflicts: string[];
};

const refused = (message: string, status = 409) =>
  Object.assign(new Error(message), { status });

async function text(git: Git, args: string[]) {
  const { code, out, err } = await git(args);
  if (code)
    throw Object.assign(refused("Unable to run the repository command", 502), {
      detail: err,
    });
  return out.toString("utf8").trim();
}

export async function mergeBase(git: Git, head: string, tip: string) {
  const { code, out } = await git(["merge-base", head, tip]);
  return code ? null : out.toString("utf8").trim() || null;
}

/** The tree `tip` merged into `head` makes, and the files that conflict. */
export async function mergeTree(
  git: Git,
  head: string,
  tip: string,
  settings: readonly string[] = [],
) {
  const { code, out, err } = await git([
    ...settings.flatMap((setting) => ["-c", setting]),
    "merge-tree",
    "--write-tree",
    "--name-only",
    "--no-messages",
    "-z",
    head,
    tip,
  ]);
  if (code > 1)
    throw Object.assign(refused("Unable to run the repository command", 502), {
      detail: err,
    });
  const [tree = "", ...files] = out.toString("utf8").split("\0");
  return { tree, conflicts: [...new Set(files.filter(Boolean))].sort() };
}

const COMMITS = 250;

/** `from` is where a review already merged had left the branch: its range
 * is read from there, since the branch now holds its tip. */
export async function compare(
  git: Git,
  head: string,
  tip: string,
  limit: number,
  from?: string,
): Promise<Comparison> {
  const shared = await mergeBase(git, head, tip);
  const base =
    from && !(await git(["merge-base", "--is-ancestor", from, tip])).code
      ? from
      : shared;
  if (!base)
    return {
      head,
      tip,
      base,
      commits: [],
      diff: null,
      behind: 0,
      merged: false,
      conflicts: [],
    };
  const log = await text(git, [
    "log",
    "--reverse",
    `--max-count=${COMMITS}`,
    "--format=%H%x00%an%x00%at%x00%s",
    `${base}..${tip}`,
  ]);
  const diff = await git([
    "diff",
    "--no-ext-diff",
    "--no-textconv",
    "-M",
    base,
    tip,
  ]);
  if (diff.code)
    throw Object.assign(refused("Unable to run the repository command", 502), {
      detail: diff.err,
    });
  const merged = shared === tip;
  // A squash leaves the tip outside the branch: its changes are there when
  // merging it again would change nothing.
  const merge = merged ? undefined : await mergeTree(git, head, tip);
  const landed =
    !!merge &&
    !merge.conflicts.length &&
    merge.tree === (await text(git, ["rev-parse", `${head}^{tree}`]));
  return {
    head,
    tip,
    base,
    commits: log
      ? log.split("\n").map((line) => {
          const [hash = "", author = "", date = "0", subject = ""] =
            line.split("\0");
          return { hash, author, date: Number(date), subject };
        })
      : [],
    diff: diff.out.length > limit ? null : diff.out.toString("utf8"),
    behind: Number(
      await text(git, ["rev-list", "--count", `${base}..${head}`]),
    ),
    merged: merged || landed,
    conflicts: merge?.conflicts ?? [],
  };
}

export type Person = { name: string; email: string };

/** The commit that puts `tip` on the branch at `head`: `tip` itself for a
 * fast-forward, else a new commit by `person` (a squash keeps the review's
 * author when all its commits share one). Nothing is pushed. */
export async function buildMerge(
  git: Git,
  {
    head,
    tip,
    method,
    message,
    person,
  }: {
    head: string;
    tip: string;
    method: MergeMethod;
    message: string;
    person: Person;
  },
) {
  const base = await mergeBase(git, head, tip);
  if (!base) throw refused("The review shares no history with the branch");
  if (base === tip) throw refused("The branch already has these changes");
  if (method === "ff") {
    if (base !== head)
      throw refused("The branch has newer commits, so it can't fast-forward");
    return tip;
  }
  const { tree, conflicts } = await mergeTree(git, head, tip);
  if (conflicts.length)
    throw refused(`Conflicts in ${conflicts.slice(0, 5).join(", ")}`);
  if (tree === (await text(git, ["rev-parse", `${head}^{tree}`])))
    throw refused("The branch already has these changes");
  let author = person;
  if (method === "squash") {
    const authors = new Set(
      (await text(git, ["log", "--format=%an%x00%ae", `${base}..${tip}`]))
        .split("\n")
        .filter(Boolean),
    );
    const [name, email] = [...authors][0]?.split("\0") ?? [];
    if (authors.size === 1 && name && email) author = { name, email };
  }
  const made = await git(
    [
      "commit-tree",
      tree,
      "-p",
      head,
      ...(method === "merge" ? ["-p", tip] : []),
      "-m",
      message,
    ],
    {
      env: {
        GIT_AUTHOR_NAME: author.name,
        GIT_AUTHOR_EMAIL: author.email,
        GIT_COMMITTER_NAME: person.name,
        GIT_COMMITTER_EMAIL: person.email,
      },
    },
  );
  if (made.code)
    throw Object.assign(refused("Unable to run the repository command", 502), {
      detail: made.err,
    });
  return made.out.toString("utf8").trim();
}

/** Pushes `commit` to `branch` at `url`. A push the relay refuses says why;
 * `stale` when the branch moved first. */
export async function pushBranch(
  git: Git,
  url: string,
  commit: string,
  branch: string,
) {
  const { code, out, err } = await git(
    ["push", "--porcelain", "--", url, `${commit}:refs/heads/${branch}`],
    { remote: true },
  );
  if (!code) return;
  const detail = `${err}\n${out.toString("utf8")}`;
  throw Object.assign(
    refused(refusal(detail) ?? "The server refused the push"),
    {
      stale: /fetch first|non-fast-forward|stale/i.test(detail),
    },
  );
}
