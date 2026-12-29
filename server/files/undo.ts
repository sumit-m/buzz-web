// Undoing a commit: a new commit that takes back what it changed, and leaves
// what came after it alone. A merge is taken back as a whole, against the
// branch it was made on.
import { mergeTree, type Git, type Person } from "./review";

export type UndoneFile = {
  path: string;
  /** Its path now, when undoing gives it back another. */
  from?: string;
  /** Lines, null for a file that isn't text. */
  added: number | null;
  removed: number | null;
};

const refused = (message: string, status = 409) =>
  Object.assign(new Error(message), { status });

const NOBODY = {
  GIT_AUTHOR_NAME: "buzz",
  GIT_AUTHOR_EMAIL: "buzz@localhost",
  GIT_COMMITTER_NAME: "buzz",
  GIT_COMMITTER_EMAIL: "buzz@localhost",
};

async function text(
  git: Git,
  args: string[],
  options?: Parameters<Git>[1],
): Promise<string> {
  const { code, out, err } = await git(args, options);
  if (code)
    throw Object.assign(refused("Unable to run the repository command", 502), {
      detail: err,
    });
  return out.toString("utf8").trim();
}

/** `head` without what `commit` changed: the tree that makes, and the files
 * where later changes are in the way. Git merges what was there before the
 * commit into the branch as if the two had parted at the commit; standing in
 * for those three, commits of their own let a shallow clone do it. */
async function undone(git: Git, commit: string, head: string) {
  const parent = await git(["rev-parse", "--verify", "-q", `${commit}^1`]);
  const before = parent.code
    ? await text(git, ["hash-object", "-w", "-t", "tree", "--stdin"], {
        input: new Uint8Array(),
      })
    : `${commit}^1^{tree}`;
  const stand = async (tree: string, on?: string) =>
    text(
      git,
      [
        "commit-tree",
        await text(git, ["rev-parse", tree]),
        ...(on ? ["-p", on] : []),
        "-m",
        "undo",
      ],
      { env: NOBODY },
    );
  const base = await stand(`${commit}^{tree}`);
  // Files added since to a folder the commit moved stay where they are.
  return mergeTree(
    git,
    await stand(`${head}^{tree}`, base),
    await stand(before, base),
    ["merge.directoryRenames=false"],
  );
}

/** What undoing `commit` would do to the branch at `head`: the files it
 * changes, or those with later changes in the way. Neither when nothing of the
 * commit is there. */
export async function readUndo(
  git: Git,
  { commit, head }: { commit: string; head: string },
): Promise<{ files: UndoneFile[]; conflicts: string[] }> {
  const { tree, conflicts } = await undone(git, commit, head);
  if (conflicts.length) return { files: [], conflicts };
  const counted = (
    await text(git, ["diff-tree", "-r", "-M", "--numstat", "-z", head, tree])
  ).split("\0");
  const files: UndoneFile[] = [];
  const lines = (count = "") => (count === "-" ? null : Number(count));
  for (let at = 0; counted[at]; at++) {
    const [added, removed, ...name] = (counted[at] as string).split("\t");
    const path = name.join("\t");
    const file = { added: lines(added), removed: lines(removed) };
    // A renamed file's two names come after it.
    if (path) files.push({ path, ...file });
    else {
      const from = counted[++at] ?? "";
      files.push({ path: counted[++at] ?? "", from, ...file });
    }
  }
  return { files, conflicts };
}

/** The commit on `head` that undoes `commit`. Nothing is pushed. */
export async function undoCommit(
  git: Git,
  {
    commit,
    head,
    message,
    person,
  }: { commit: string; head: string; message: string; person: Person },
) {
  const { tree, conflicts } = await undone(git, commit, head);
  if (conflicts.length)
    throw refused(
      `Newer commits changed the same lines in ${conflicts.slice(0, 5).join(", ")}`,
    );
  if (tree === (await text(git, ["rev-parse", `${head}^{tree}`])))
    throw refused("There is nothing left to undo");
  return text(git, ["commit-tree", tree, "-p", head, "-m", message], {
    env: {
      GIT_AUTHOR_NAME: person.name,
      GIT_AUTHOR_EMAIL: person.email,
      GIT_COMMITTER_NAME: person.name,
      GIT_COMMITTER_EMAIL: person.email,
    },
  });
}
