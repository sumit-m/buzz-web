// A file added to a repository's branch with its `.json` sidecar beside it,
// as one commit built without a work tree; nothing already there is replaced.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Git, Person } from "./review";

export type SavedFile = { path: string; bytes: Uint8Array };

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
    throw Object.assign(refused("Repository command failed"), {
      status: 502,
      detail: err,
    });
  return out.toString("utf8").trim();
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
    throw refused("A file with that name is already there", { exists: true });
  const scratch = await mkdtemp(join(tmpdir(), "buzz-files-save-"));
  const env = { GIT_INDEX_FILE: join(scratch, "index") };
  try {
    await text(git, ["read-tree", head ?? "--empty"], { env });
    for (const file of files) {
      const blob = await text(git, ["hash-object", "-w", "--stdin"], {
        input: file.bytes,
      });
      const added = await git(
        ["update-index", "--add", "--cacheinfo", `100644,${blob},${file.path}`],
        { env },
      );
      if (added.code) throw refused("A file is in the way of that folder");
    }
    const tree = await text(git, ["write-tree"], { env });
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
