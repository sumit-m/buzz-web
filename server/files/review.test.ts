import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { buildMerge, compare, type Git, pushBranch } from "./review";

const root = mkdtempSync(join(tmpdir(), "buzz-files-review-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const CONFIG = ["-c", "protocol.file.allow=always"];
const AUTHOR = {
  GIT_AUTHOR_NAME: "Asha",
  GIT_AUTHOR_EMAIL: "asha@example.org",
  GIT_COMMITTER_NAME: "Asha",
  GIT_COMMITTER_EMAIL: "asha@example.org",
};
const sh = (dir: string, ...args: string[]) =>
  execFileSync("git", [...CONFIG, ...args], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, ...AUTHOR },
  }).trim();
const gitIn =
  (dir: string): Git =>
  async (args, options) => {
    const run = spawnSync("git", [...CONFIG, ...args], {
      cwd: dir,
      input: options?.input,
      env: { ...process.env, ...options?.env },
    });
    return {
      code: run.status ?? 1,
      out: run.stdout,
      err: run.stderr.toString("utf8"),
    };
  };
const commit = (
  dir: string,
  file: string,
  content: string,
  message: string,
) => {
  writeFileSync(join(dir, file), content);
  sh(dir, "add", ".");
  sh(dir, "commit", "-qm", message);
  return sh(dir, "rev-parse", "HEAD");
};
const ME = { name: "Robin", email: "robin@example.org" };

/** A repository with `main` (a.txt) and `review` two commits ahead (b.txt). */
function repository(name: string) {
  const dir = join(root, name);
  execFileSync("git", ["init", "-q", "-b", "main", dir]);
  const base = commit(dir, "a.txt", "one\n", "a");
  sh(dir, "checkout", "-qb", "review");
  commit(dir, "b.txt", "b\n", "add b");
  const tip = commit(dir, "b.txt", "b\nmore\n", "more b");
  sh(dir, "checkout", "-q", "main");
  return { dir, base, tip, git: gitIn(dir) };
}

test("a review's range, and whether it merges into the branch", async () => {
  const { dir, base, tip, git } = repository("compare");

  const clean = await compare(git, base, tip, 1_000_000);
  expect(clean.commits.map((c) => c.subject)).toEqual(["add b", "more b"]);
  expect(clean.diff).toContain("+more");
  expect(clean).toMatchObject({
    base,
    behind: 0,
    merged: false,
    conflicts: [],
  });

  const head = commit(dir, "b.txt", "theirs\n", "b on main");
  expect(await compare(git, head, tip, 1_000_000)).toMatchObject({
    base,
    behind: 1,
    conflicts: ["b.txt"],
  });

  sh(dir, "reset", "-q", "--hard", tip);
  expect(await compare(git, tip, tip, 1_000_000)).toMatchObject({
    merged: true,
    commits: [],
  });
  const landed = await compare(git, tip, tip, 1_000_000, base);
  expect(landed.merged).toBe(true);
  expect(landed.commits.map((c) => c.subject)).toEqual(["add b", "more b"]);
});

test("each merge method builds the commit the branch moves to", async () => {
  const { dir, base, tip, git } = repository("merge");
  const parents = (id: string) => sh(dir, "show", "-s", "--format=%P", id);
  const person = (id: string) => sh(dir, "show", "-s", "--format=%an/%cn", id);
  const input = { head: base, tip, message: "Merge review", person: ME };

  expect(await buildMerge(git, { ...input, method: "ff" })).toBe(tip);

  const merged = await buildMerge(git, { ...input, method: "merge" });
  expect(parents(merged)).toBe(`${base} ${tip}`);
  expect(person(merged)).toBe("Robin/Robin");
  expect(sh(dir, "show", `${merged}:b.txt`)).toBe("b\nmore");

  const squashed = await buildMerge(git, { ...input, method: "squash" });
  expect(parents(squashed)).toBe(base);
  expect(person(squashed)).toBe("Asha/Robin");

  sh(dir, "reset", "-q", "--hard", squashed);
  await expect(
    buildMerge(git, { ...input, head: squashed, method: "squash" }),
  ).rejects.toThrow(/already has these changes/);
  expect(await compare(git, squashed, tip, 1_000_000)).toMatchObject({
    merged: true,
    conflicts: [],
  });
  sh(dir, "reset", "-q", "--hard", base);

  const head = commit(dir, "c.txt", "c\n", "c on main");
  await expect(
    buildMerge(git, { ...input, head, method: "ff" }),
  ).rejects.toThrow(/fast-forward/);
  const later = await buildMerge(git, { ...input, head, method: "merge" });
  expect(sh(dir, "ls-tree", "--name-only", later)).toBe("a.txt\nb.txt\nc.txt");

  const clash = commit(dir, "b.txt", "theirs\n", "b on main");
  await expect(
    buildMerge(git, { ...input, head: clash, method: "merge" }),
  ).rejects.toThrow(/Conflicts in b\.txt/);
});

test("a push the remote refuses says why and moves nothing", async () => {
  const { dir, base, tip, git } = repository("push");
  const remote = join(root, "remote.git");
  execFileSync("git", ["clone", "-q", "--bare", dir, remote]);
  const url = `file://${remote}`;
  writeFileSync(
    join(remote, "hooks", "pre-receive"),
    "#!/bin/sh\necho 'denied: main accepts changes from admins only' >&2\nexit 1\n",
    { mode: 0o755 },
  );
  await expect(pushBranch(git, url, tip, "main")).rejects.toThrow(
    /main accepts changes from admins only/,
  );
  expect(sh(remote, "rev-parse", "main")).toBe(base);

  rmSync(join(remote, "hooks", "pre-receive"));
  await pushBranch(git, url, tip, "main");
  expect(sh(remote, "rev-parse", "main")).toBe(tip);
});
