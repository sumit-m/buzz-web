// Whether a clone can show a commit's changes: it needs the commit and its
// parents. A shallow fetch keeps the commits at its cut-off in `shallow`,
// their parents hidden, so `git show` on one lists every file as added.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** True when the bare clone at `dir` holds `commit` with its parents. */
export async function hasParents(
  dir: string,
  commit: string,
  hasObject: (oid: string) => Promise<boolean>,
): Promise<boolean> {
  if (!(await hasObject(commit))) return false;
  const shallow = await readFile(join(dir, "shallow"), "utf8").catch(() => "");
  return !shallow.split("\n").includes(commit);
}
