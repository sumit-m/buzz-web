// The commits behind a branch that touched a file, a folder or anything, and
// what one of them did to one file. A file is followed across renames that
// leave its contents alone: those show without the contents of either side, so
// a clone without file contents can tell.
import type { Git } from "./review";

export type HistoryCommit = {
  hash: string;
  author: string;
  /** Unix seconds. */
  date: number;
  subject: string;
  /** For a file's history: its path in this commit. */
  path?: string;
  /** Its path before, when this commit renamed it. */
  from?: string;
  /** This commit deleted it. */
  removed?: true;
};

const refused = (message: string, status: number) =>
  Object.assign(new Error(message), { status });

const LITERAL = { GIT_LITERAL_PATHSPECS: "1" };

async function text(git: Git, args: string[], env?: Record<string, string>) {
  const { code, out, err } = await git(args, env ? { env } : {});
  if (code)
    throw Object.assign(refused("Unable to run the repository command", 502), {
      detail: err,
    });
  return out.toString("utf8");
}

/** What `log -z --name-status` says one commit did to the file followed, and
 * whether that made it. Git follows a new file on into any other with the same
 * contents, calling it a copy (`C`): that one's history is not this one's. */
function changeOf(names: string) {
  const [status = "", first = "", second = ""] = names
    .replace(/^\n/, "")
    .split("\0");
  const made = status.startsWith("C");
  if (made) return { made, change: { path: second } };
  if (status.startsWith("R"))
    return { made, change: { path: second, from: first } };
  if (status === "D")
    return { made, change: { path: first, removed: true as const } };
  return { made, change: first ? { path: first } : {} };
}

/** `count` commits behind `tip` that touched `path` (all of them when empty),
 * newest first, after the first `skip`; `more` when there are others. */
export async function readHistory(
  git: Git,
  {
    count,
    path,
    skip,
    tip,
  }: { count: number; path: string; skip: number; tip: string },
): Promise<{ commits: HistoryCommit[]; more: boolean }> {
  // Its folder tells what it is; the file itself may not be here.
  const kind = path
    ? (await text(git, ["ls-tree", "-z", tip, "--", path], LITERAL)).split(
        " ",
      )[1]
    : "tree";
  if (!kind) throw refused("No file or folder is there", 404);
  const file = kind === "blob";
  const log = await text(
    git,
    [
      "log",
      "-z",
      "--format=%x01%H%x02%an%x02%at%x02%s",
      `--max-count=${skip + count + 1}`,
      ...(file ? ["--follow", "-M100%", "--name-status"] : []),
      tip,
      "--",
      ...(path ? [path] : []),
    ],
    LITERAL,
  );
  const commits: HistoryCommit[] = [];
  for (const record of log.split("\x01").slice(1)) {
    const end = record.indexOf("\0");
    const [hash = "", author = "", date = "0", ...subject] = (
      end < 0 ? record : record.slice(0, end)
    ).split("\x02");
    const { made, change } = changeOf(
      file && end >= 0 ? record.slice(end + 1) : "",
    );
    commits.push({
      hash,
      author,
      date: Number(date),
      subject: subject.join(" "),
      ...change,
    });
    if (made) break;
  }
  return {
    commits: commits.slice(skip, skip + count),
    more: commits.length > skip + count,
  };
}

export type ListedFile = { path: string; hash: string; size: number };

/** Every file in `commit`, or only the one at `path`. */
export async function filesAt(
  git: Git,
  commit: string,
  path?: string,
): Promise<ListedFile[]> {
  const listed = await text(
    git,
    ["ls-tree", "-r", "-l", "-z", commit, "--", ...(path ? [path] : [])],
    LITERAL,
  );
  return listed.split("\0").flatMap((line) => {
    const [, hash, size, found] =
      line.match(/^\d{6} blob ([0-9a-f]{40,64}) +(\d+)\t([\s\S]+)$/) ?? [];
    return hash && found ? [{ path: found, hash, size: Number(size) }] : [];
  });
}

/** What `commit` changed in the file at `path`, called `from` before it, as a
 * patch; null past `limit` bytes. */
export async function readChange(
  git: Git,
  {
    commit,
    from,
    limit,
    path,
  }: { commit: string; from?: string; limit: number; path: string },
) {
  const patch = await text(
    git,
    [
      "show",
      "--format=",
      "--no-ext-diff",
      "--no-textconv",
      "--diff-merges=first-parent",
      "-M100%",
      commit,
      "--",
      path,
      ...(from ? [from] : []),
    ],
    LITERAL,
  );
  return Buffer.byteLength(patch) > limit ? null : patch;
}
