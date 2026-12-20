import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import type { Git } from "./review";
import { addFiles, savedPaths } from "./save";

const root = mkdtempSync(join(tmpdir(), "buzz-files-save-test-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const person = { name: "Asha", email: "asha@example.org" };
const sh = (dir: string, ...args: string[]) =>
  execFileSync("git", args, {
    cwd: dir,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: person.name,
      GIT_AUTHOR_EMAIL: person.email,
      GIT_COMMITTER_NAME: person.name,
      GIT_COMMITTER_EMAIL: person.email,
    },
  }).trim();
const gitIn =
  (dir: string): Git =>
  async (args, options) => {
    const run = spawnSync("git", args, {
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
const bytes = (value: string) => new TextEncoder().encode(value);

/** A bare repository holding `README.md` and `notes` (a file). */
function repository(name: string) {
  const work = join(root, name);
  const bare = join(root, `${name}.git`);
  execFileSync("git", ["init", "-q", "-b", "main", work]);
  writeFileSync(join(work, "README.md"), "# Art\n");
  writeFileSync(join(work, "notes"), "a file, not a folder\n");
  sh(work, "add", ".");
  sh(work, "commit", "-qm", "start");
  sh(root, "clone", "-q", "--bare", work, bare);
  return { bare, head: sh(bare, "rev-parse", "HEAD"), git: gitIn(bare) };
}

test("a file and its sidecar land in one commit, beside what was there", async () => {
  const { bare, head, git } = repository("add");
  const { path, sidecar } = savedPaths("art/new/", "boat.png");
  const commit = await addFiles(git, {
    head,
    files: [
      { path, bytes: bytes("image") },
      { path: sidecar, bytes: bytes('{"prompt":"a boat"}') },
    ],
    message: "a boat",
    person,
  });
  expect(sh(bare, "rev-list", "--count", commit)).toBe("2");
  expect(sh(bare, "ls-tree", "-r", "--name-only", commit).split("\n")).toEqual([
    "README.md",
    "art/new/boat.json",
    "art/new/boat.png",
    "notes",
  ]);
  expect(sh(bare, "show", `${commit}:art/new/boat.json`)).toBe(
    '{"prompt":"a boat"}',
  );
  expect(sh(bare, "log", "-1", "--format=%an <%ae> %s", commit)).toBe(
    "Asha <asha@example.org> a boat",
  );

  await expect(
    addFiles(git, {
      head: commit,
      files: [{ path, bytes: bytes("another") }],
      message: "again",
      person,
    }),
  ).rejects.toMatchObject({ status: 409, exists: true });
  await expect(
    addFiles(git, {
      head,
      files: [{ path: "notes/boat.png", bytes: bytes("image") }],
      message: "in the way",
      person,
    }),
  ).rejects.toMatchObject({ status: 409 });
});

test("an empty repository gets its first commit", async () => {
  const bare = join(root, "empty.git");
  execFileSync("git", ["init", "-q", "--bare", bare]);
  const commit = await addFiles(gitIn(bare), {
    head: null,
    files: [{ path: "boat.png", bytes: bytes("image") }],
    message: "a boat",
    person,
  });
  expect(sh(bare, "ls-tree", "-r", "--name-only", commit)).toBe("boat.png");
});

test("a save names only paths inside the repository", () => {
  expect(savedPaths("", "boat.final.png")).toEqual({
    path: "boat.final.png",
    sidecar: "boat.final.json",
  });
  for (const [folder, name] of [
    ["../up", "boat.png"],
    [".git/hooks", "boat.png"],
    ["art", "../boat.png"],
    ["art", "boat.json"],
    ["art", "boat"],
  ] as const)
    expect(() => savedPaths(folder, name)).toThrow();
});
