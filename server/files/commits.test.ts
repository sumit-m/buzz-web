import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { hasParents, keepHistory, shallowCommits } from "./commits";

const root = mkdtempSync(join(tmpdir(), "buzz-files-commits-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const git = (dir: string, ...args: string[]) =>
  execFileSync(
    "git",
    [
      "-c",
      "protocol.file.allow=always",
      "-c",
      "user.name=a",
      "-c",
      "user.email=a@example.org",
      ...args,
    ],
    { cwd: dir, encoding: "utf8" },
  ).trim();
const changed = (dir: string, commit: string) =>
  git(dir, "show", "--name-only", "--format=", commit).split("\n");

// Three commits on main, and one more on `review`.
const source = join(root, "source");
execFileSync("git", ["init", "-q", "-b", "main", source]);
for (const name of ["a", "b", "c"]) {
  execFileSync("sh", ["-c", `echo ${name} > ${name}`], { cwd: source });
  git(source, "add", ".");
  git(source, "commit", "-qm", name);
}
git(source, "checkout", "-qb", "review");
execFileSync("sh", ["-c", "echo pr > pr"], { cwd: source });
git(source, "add", ".");
git(source, "commit", "-qm", "pr");
const pr = git(source, "rev-parse", "HEAD");
git(source, "checkout", "-q", "main");

test("a commit off the cached branch shows only its own changes once fetched with its parents", async () => {
  const cache = join(root, "cache");
  execFileSync("git", ["init", "-q", "--bare", cache]);
  const url = `file://${source}`;
  git(cache, "fetch", "-q", "--no-tags", "--depth=2", "--", url, "HEAD");
  const hasObject = async (oid: string) => {
    try {
      git(cache, "cat-file", "-e", oid);
      return true;
    } catch {
      return false;
    }
  };
  const cutOff = git(cache, "rev-list", "--max-parents=0", "FETCH_HEAD");

  expect(await hasParents(cache, pr, hasObject)).toBe(false);
  expect(await hasParents(cache, cutOff, hasObject)).toBe(false);

  git(cache, "fetch", "-q", "--no-tags", "--depth=1", "--", url, pr);
  expect(await hasParents(cache, pr, hasObject)).toBe(false);
  expect(changed(cache, pr)).toEqual(["a", "b", "c", "pr"]);

  for (const commit of [pr, cutOff])
    git(cache, "fetch", "-q", "--no-tags", "--depth=2", "--", url, commit);
  expect(await hasParents(cache, pr, hasObject)).toBe(true);
  expect(await hasParents(cache, cutOff, hasObject)).toBe(true);
  expect(changed(cache, pr)).toEqual(["pr"]);
  expect(changed(cache, cutOff)).toEqual(["b"]);
});

test("fetching a commit off the branch keeps the branch's history", async () => {
  const cache = join(root, "history");
  const head = git(source, "rev-parse", "main");
  execFileSync("git", ["init", "-q", "--bare", cache]);
  const url = `file://${source}`;
  git(cache, "fetch", "-q", "--no-tags", "--depth=101", "--", url, "HEAD");
  const before = await shallowCommits(cache);

  git(cache, "fetch", "-q", "--no-tags", "--depth=2", "--", url, pr);
  await keepHistory(cache, before, async (args) => git(cache, ...args));

  expect(git(cache, "rev-list", "--count", head)).toBe("3");
  expect(changed(cache, pr)).toEqual(["pr"]);
  expect(git(cache, "fsck", "--connectivity-only")).not.toContain("missing");
});
