// Commits to a repository's branch built without a work tree: a file added
// with its `.json` sidecar beside it, where nothing already there is replaced,
// and files changed, added and removed, where each is still as the member saw
// it.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Git, Person } from "./review";

export type SavedFile = { path: string; bytes: Uint8Array };

/** A file as a commit writes it: its bytes, or a blob the repository has. */
type Written = { path: string; mode?: string } & (
  | { bytes: Uint8Array }
  | { blob: string }
);

const refused = (message: string, extra: object = {}) =>
  Object.assign(new Error(message), { status: 409, ...extra });

const invalid = (message: string) =>
  Object.assign(new Error(message), { status: 400 });

async function text(
  git: Git,
  args: string[],
  options?: Parameters<Git>[1],
): Promise<string> {
  const { code, out, err } = await git(args, options);
  if (code)
    throw Object.assign(refused("Unable to run the repository command"), {
      status: 502,
      detail: err,
    });
  return out.toString("utf8").trim();
}

/** Every file in commit `head` by its path: its mode and blob. */
async function filesIn(git: Git, head: string) {
  const listed = await text(git, ["ls-tree", "-r", "-z", head]);
  return new Map(
    listed.split("\0").flatMap((line) => {
      const [, mode, blob, path] =
        line.match(/^(\d{6}) blob ([0-9a-f]{40,64})\t([\s\S]+)$/) ?? [];
      return mode && blob && path ? [[path, { mode, blob }] as const] : [];
    }),
  );
}

/** One step of a path git can hold: no `.`/`..`, nothing named `.git`, no
 * separators or control characters. */
function isSegment(name: string) {
  return (
    name.length > 0 &&
    name.length <= 255 &&
    name !== "." &&
    name !== ".." &&
    name.toLowerCase() !== ".git" &&
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it refuses
    !/[\\/\u0000-\u001f\u007f]/.test(name)
  );
}

/** `folder` (`a/b/`, `a/b` or empty) and `name` as the file's path and its
 * sidecar's (`<stem>.json`). */
export function savedPaths(folder: string, name: string) {
  const parts = folder.split("/").filter(Boolean);
  if (parts.length > 32 || !parts.every(isSegment))
    throw invalid("Invalid folder");
  const dot = name.lastIndexOf(".");
  if (!isSegment(name) || dot < 1 || name.toLowerCase().endsWith(".json"))
    throw invalid("Invalid name");
  const dir = parts.length ? `${parts.join("/")}/` : "";
  return {
    path: `${dir}${name}`,
    sidecar: `${dir}${name.slice(0, dot)}.json`,
  };
}

/** The commit that adds `files` to `head` (a first commit when `head` is
 * null). Nothing is pushed. Refused, with `exists`, when the first file's
 * path is taken; the others are written over what is there. */
export async function addFiles(
  git: Git,
  {
    head,
    files,
    message,
    person,
  }: {
    head: string | null;
    files: readonly SavedFile[];
    message: string;
    person: Person;
  },
) {
  const [first] = files;
  if (!first) throw invalid("Nothing to save");
  if (
    head &&
    (await text(git, ["ls-tree", "--name-only", head, "--", first.path]))
  )
    throw refused("A file with this name already exists", { exists: true });
  return commitFiles(git, { head, files, message, person });
}

/** A file as some commit has it. */
export type HeldFile = Readonly<{ blob: string; mode: string }>;

/** A file's new contents, sent or `held` already, its new path, or its removal
 * when it has none of them. `was` is the blob the change was made on, null for
 * a file that is new. */
export type Change = Readonly<{
  path: string;
  was: string | null;
  bytes?: Uint8Array;
  held?: HeldFile;
  to?: string;
}>;

/** The file at `path` in `commit`. */
export async function fileIn(
  git: Git,
  commit: string,
  path: string,
): Promise<HeldFile> {
  const listed = await text(git, ["ls-tree", "-z", commit, "--", path], {
    env: { GIT_LITERAL_PATHSPECS: "1" },
  });
  const [, mode, blob] =
    listed.match(/^(\d{6}) blob ([0-9a-f]{40,64})\t/) ?? [];
  if (!mode || !blob)
    throw Object.assign(refused("That version has no such file"), {
      status: 404,
    });
  return { blob, mode };
}

/** The commit that makes `changes` to `head` (a first commit when `head` is
 * null), each file's mode kept. Nothing is pushed. Refused, with `changed`,
 * when a file is no longer what its change was made on, or when a moved one
 * would land on another. */
export async function changeFiles(
  git: Git,
  {
    head,
    changes,
    message,
    person,
  }: {
    head: string | null;
    changes: readonly Change[];
    message: string;
    person: Person;
  },
) {
  const there: Awaited<ReturnType<typeof filesIn>> = head
    ? await filesIn(git, head)
    : new Map();
  const leaving = new Set(
    changes.flatMap(({ path, bytes, held }) => (bytes || held ? [] : [path])),
  );
  for (const { path, was, to } of changes) {
    const parts = (to ?? path).split("/");
    if (
      (was === null || to !== undefined) &&
      (parts.length > 33 || !parts.every(isSegment))
    )
      throw invalid("Invalid name");
    if ((there.get(path)?.blob ?? null) !== was)
      throw refused("The file changed since you opened it", { changed: true });
    if (to !== undefined && there.has(to) && !leaving.has(to))
      throw refused(`${to} already exists`);
  }
  return commitFiles(git, {
    head,
    files: changes.flatMap(({ path, was, bytes, held, to }): Written[] => {
      const mode = there.get(path)?.mode ?? held?.mode ?? "100644";
      if (bytes) return [{ path, bytes, mode }];
      if (held) return [{ path, blob: held.blob, mode }];
      return was && to !== undefined ? [{ path: to, blob: was, mode }] : [];
    }),
    removed: changes.flatMap(({ path, was, bytes, held }) =>
      was && !bytes && !held ? [{ path, was }] : [],
    ),
    message,
    person,
  });
}

/** Files given to one git call: paths take up to 4 KB each of its arguments. */
const ENTRIES_AT_ONCE = 200;

/** `head` without `removed` and with `files` written over it, as one commit. */
async function commitFiles(
  git: Git,
  {
    head,
    files,
    removed = [],
    message,
    person,
  }: {
    head: string | null;
    files: readonly Written[];
    removed?: readonly { path: string; was: string }[];
    message: string;
    person: Person;
  },
) {
  const scratch = await mkdtemp(join(tmpdir(), "buzz-files-save-"));
  const env = { GIT_INDEX_FILE: join(scratch, "index") };
  try {
    await text(git, ["read-tree", head ?? "--empty"], { env });
    if (removed.length)
      await text(git, ["update-index", "-z", "--index-info"], {
        env,
        input: new TextEncoder().encode(
          removed.map(({ path, was }) => `0 ${was}\t${path}\0`).join(""),
        ),
      });
    const entries: string[] = [];
    for (const file of files) {
      const blob =
        "blob" in file
          ? file.blob
          : await text(git, ["hash-object", "-w", "--stdin"], {
              input: file.bytes,
            });
      entries.push(`${file.mode ?? "100644"},${blob},${file.path}`);
    }
    for (let at = 0; at < entries.length; at += ENTRIES_AT_ONCE) {
      const some = entries.slice(at, at + ENTRIES_AT_ONCE);
      const added = await git(
        [
          "update-index",
          "--add",
          ...some.flatMap((one) => ["--cacheinfo", one]),
        ],
        { env },
      );
      if (added.code)
        throw refused("That path is already taken by another file or folder");
    }
    const tree = await text(git, ["write-tree"], { env });
    if (head && tree === (await text(git, ["rev-parse", `${head}^{tree}`])))
      throw refused("Nothing to commit: the files there are already the same");
    return await text(
      git,
      ["commit-tree", tree, ...(head ? ["-p", head] : []), "-m", message],
      {
        env: {
          GIT_AUTHOR_NAME: person.name,
          GIT_AUTHOR_EMAIL: person.email,
          GIT_COMMITTER_NAME: person.name,
          GIT_COMMITTER_EMAIL: person.email,
        },
      },
    );
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
