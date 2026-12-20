import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { createBranch, deleteBranch, listRefs, parseRefs } from "./refs";
import type { Git } from "./review";

const root = mkdtempSync(join(tmpdir(), "buzz-files-refs-"));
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
  async (args) => {
    const run = spawnSync("git", [...CONFIG, ...args], { cwd: dir });
    return {
      code: run.status ?? 1,
      out: run.stdout,
      err: run.stderr.toString("utf8"),
    };
  };

/** A bare remote with `main` and `work` one commit ahead, and a clone. */
function repository(name: string) {
  const dir = join(root, name);
  const remote = join(root, `${name}.git`);
  execFileSync("git", ["init", "-q", "-b", "main", dir]);
  writeFileSync(join(dir, "a.txt"), "one\n");
  sh(dir, "add", ".");
  sh(dir, "commit", "-qm", "a");
  const base = sh(dir, "rev-parse", "HEAD");
  sh(dir, "checkout", "-qb", "work");
  writeFileSync(join(dir, "a.txt"), "two\n");
  sh(dir, "commit", "-qam", "b");
  const tip = sh(dir, "rev-parse", "HEAD");
  sh(dir, "tag", "-a", "v1", "-m", "first", base);
  sh(dir, "clone", "-q", "--bare", dir, remote);
  return { dir, remote, url: `file://${remote}`, base, tip, git: gitIn(dir) };
}
const listing = (remote: string) =>
  parseRefs(sh(root, "ls-remote", "--symref", "--", `file://${remote}`));

test("lists branches and tags, a tag with a message by the commit it marks", () => {
  const { remote, base, tip } = repository("list");
  expect(listRefs(listing(remote))).toEqual({
    branch: "work",
    head: tip,
    branches: [
      { name: "work", commit: tip },
      { name: "main", commit: base },
    ],
    tags: [{ name: "v1", commit: base }],
  });
});

test("starts a branch, and refuses a name that is taken", async () => {
  const { remote, url, base, tip, git } = repository("create");
  await createBranch(git, url, "feature/new", base);
  expect(sh(remote, "rev-parse", "feature/new")).toBe(base);
  await expect(createBranch(git, url, "main", tip)).rejects.toMatchObject({
    stale: true,
  });
  expect(sh(remote, "rev-parse", "main")).toBe(base);
});

test("deletes a branch only while it is where the page saw it", async () => {
  const { remote, url, base, tip, git } = repository("delete");
  sh(remote, "branch", "old", base);
  await expect(deleteBranch(git, url, "old", tip)).rejects.toMatchObject({
    stale: true,
  });
  await deleteBranch(git, url, "old", base);
  expect(listing(remote).tips.has("refs/heads/old")).toBe(false);
});

test("a delete the server refuses says why", async () => {
  const { remote, url, base, git } = repository("refuse");
  sh(remote, "branch", "kept", base);
  writeFileSync(
    join(remote, "hooks", "pre-receive"),
    `#!/bin/sh\necho 'error: push denied by policy (HTTP 403)' >&2\necho '{"allowed":false,"denials":[{"ref_name":"refs/heads/kept","reason":"requires admin role (you have member)"}]}' >&2\nexit 1\n`,
    { mode: 0o755 },
  );
  await expect(deleteBranch(git, url, "kept", base)).rejects.toThrow(
    /^requires admin role \(you have member\)$/,
  );
  expect(listing(remote).tips.has("refs/heads/kept")).toBe(true);
});
