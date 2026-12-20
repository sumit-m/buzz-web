// Whether a clone can show a commit's changes: it needs the commit and its
// parents. A shallow fetch keeps the commits at its cut-off in `shallow`,
// their parents hidden, so `git show` on one lists every file as added.
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** The commits the bare clone at `dir` holds without their parents. */
export const shallowCommits = async (dir: string) =>
  (await readFile(join(dir, "shallow"), "utf8").catch(() => ""))
    .split("\n")
    .filter(Boolean);

/** True when the bare clone at `dir` holds `commit` with its parents. */
export async function hasParents(
  dir: string,
  commit: string,
  hasObject: (oid: string) => Promise<boolean>,
): Promise<boolean> {
  if (!(await hasObject(commit))) return false;
  return !(await shallowCommits(dir)).includes(commit);
}

/** After a depth-limited fetch of one commit: the fetch marks the commits at
 * its cut-off shallow even where the clone already held their parents, which
 * ends the branch's log there. Unmarks those, given the clone's shallow
 * commits from `before` the fetch; `run` is git in the clone. */
export async function keepHistory(
  dir: string,
  before: readonly string[],
  run: (args: string[]) => Promise<{ toString(): string }>,
) {
  const after = await shallowCommits(dir);
  const kept: string[] = [];
  for (const commit of after) {
    const parents = before.includes(commit)
      ? []
      : (
          (await run(["cat-file", "commit", commit]))
            .toString()
            .split("\n\n")[0] ?? ""
        )
          .split("\n")
          .filter((line) => line.startsWith("parent "))
          .map((line) => line.slice(7));
    const here =
      parents.length > 0 &&
      (
        await Promise.all(
          parents.map((oid) =>
            run(["cat-file", "-e", oid]).then(
              () => true,
              () => false,
            ),
          ),
        )
      ).every(Boolean);
    if (!here) kept.push(commit);
  }
  if (kept.length === after.length) return;
  const file = join(dir, "shallow");
  if (kept.length) await writeFile(file, `${kept.join("\n")}\n`);
  else await rm(file, { force: true });
}
