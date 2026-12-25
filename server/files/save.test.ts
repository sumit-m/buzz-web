import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import type { Git } from "./review";
import { addFiles, changeFiles, fileIn, savedPaths } from "./save";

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

test("changed, new and removed files land in one commit, only on what was seen", async () => {
  const { bare, head, git } = repository("change");
  const blob = (path: string, at = head) =>
    sh(bare, "rev-parse", `${at}:${path}`);
  const commit = await changeFiles(git, {
    head,
    changes: [
      { path: "README.md", was: blob("README.md"), bytes: bytes("# New\r\n") },
      { path: "art/new/boat.png", was: null, bytes: bytes("image") },
      { path: "notes", was: blob("notes") },
    ],
    message: "Tidy up\n\nShorter.",
    person,
  });
  expect(sh(bare, "diff", "--name-status", head, commit).split("\n")).toEqual([
    "M\tREADME.md",
    "A\tart/new/boat.png",
    "D\tnotes",
  ]);
  expect(
    execFileSync("git", ["show", `${commit}:README.md`], {
      cwd: bare,
    }).toString(),
  ).toBe("# New\r\n");
  expect(sh(bare, "log", "-1", "--format=%an|%s|%b", commit)).toBe(
    "Asha|Tidy up|Shorter.",
  );

  const refusedAs = (
    change: { path: string; was: string | null; bytes?: Uint8Array },
    why: object,
  ) =>
    expect(
      changeFiles(git, {
        head: commit,
        changes: [change],
        message: "x",
        person,
      }),
    ).rejects.toMatchObject(why);
  const changed = { status: 409, changed: true };
  await refusedAs(
    { path: "README.md", was: blob("README.md"), bytes: bytes("") },
    changed,
  );
  await refusedAs({ path: "README.md", was: null, bytes: bytes("") }, changed);
  await refusedAs({ path: "notes", was: blob("notes") }, changed);
  await refusedAs(
    { path: "art", was: null, bytes: bytes("") },
    { status: 409 },
  );
  await refusedAs(
    { path: "README.md/x", was: null, bytes: bytes("") },
    { status: 409 },
  );
  for (const path of ["../up", ".git/config", "a//b", "a\\b"])
    await refusedAs({ path, was: null, bytes: bytes("") }, { status: 400 });
});

test("moved files keep their contents and mode, and never land on another", async () => {
  const { bare, git } = repository("move");
  const put = (path: string, text: string) => ({
    path,
    was: null,
    bytes: bytes(text),
  });
  const head = await changeFiles(git, {
    head: null,
    changes: [put("a/x.md", "x"), put("a/b/y.md", "y"), put("z.md", "z")],
    message: "start",
    person,
  });
  const was = (path: string) => sh(bare, "rev-parse", `${head}:${path}`);
  const move = (...paths: [string, string][]) =>
    changeFiles(git, {
      head,
      changes: paths.map(([path, to]) => ({ path, was: was(path), to })),
      message: "move",
      person,
    });
  const listed = (commit: string) =>
    sh(bare, "ls-tree", "-r", "--name-only", commit).split("\n");
  const folder = await move(["a/x.md", "c/a/x.md"], ["a/b/y.md", "c/a/b/y.md"]);
  expect(listed(folder)).toEqual(["c/a/b/y.md", "c/a/x.md", "z.md"]);
  expect(sh(bare, "show", `${folder}:c/a/b/y.md`)).toBe("y");
  const swapped = await move(["a/x.md", "z.md"], ["z.md", "a/x.md"]);
  expect(sh(bare, "show", `${swapped}:z.md`)).toBe("x");
  await expect(move(["a/x.md", "z.md"])).rejects.toMatchObject({ status: 409 });
  await expect(move(["z.md", "a"])).rejects.toMatchObject({ status: 409 });
  await expect(move(["z.md", "../z.md"])).rejects.toMatchObject({
    status: 400,
  });
});

test("a changed script stays executable", async () => {
  const { bare, head, git } = repository("mode");
  const was = sh(bare, "rev-parse", `${head}:notes`);
  const tree = execFileSync("git", ["mktree"], {
    cwd: bare,
    input: `100755 blob ${was}\tnotes\n`,
  })
    .toString()
    .trim();
  const commit = await changeFiles(git, {
    head: sh(bare, "commit-tree", tree, "-m", "a script"),
    changes: [{ path: "notes", was, bytes: bytes("changed") }],
    message: "x",
    person,
  });
  expect(sh(bare, "ls-tree", commit).slice(0, 6)).toBe("100755");
  const moved = await changeFiles(git, {
    head: commit,
    changes: [
      {
        path: "notes",
        was: sh(bare, "rev-parse", `${commit}:notes`),
        to: "run",
      },
    ],
    message: "x",
    person,
  });
  expect(sh(bare, "ls-tree", moved)).toMatch(/^100755 .*\trun$/);
});

test("a file goes back to an earlier version, under the name it has now, or is there again", async () => {
  const { bare, head, git } = repository("restore");
  const change = async (
    at: string,
    changes: Parameters<typeof changeFiles>[1]["changes"],
  ) => changeFiles(git, { head: at, changes, message: "change", person });
  const was = async (at: string, path: string) =>
    (await fileIn(git, at, path)).blob;
  const edited = await change(head, [
    { path: "notes", was: await was(head, "notes"), bytes: bytes("later\n") },
  ]);
  const moved = await change(edited, [
    { path: "notes", was: await was(edited, "notes"), to: "docs/notes.md" },
    { path: "README.md", was: await was(edited, "README.md") },
  ]);
  const restored = await change(moved, [
    {
      path: "docs/notes.md",
      was: await was(moved, "docs/notes.md"),
      held: await fileIn(git, head, "notes"),
    },
    {
      path: "README.md",
      was: null,
      held: await fileIn(git, `${moved}^1`, "README.md"),
    },
  ]);
  expect(
    sh(bare, "ls-tree", "-r", "--name-only", restored).split("\n"),
  ).toEqual(["README.md", "docs/notes.md"]);
  expect(sh(bare, "show", `${restored}:docs/notes.md`)).toBe(
    "a file, not a folder",
  );
  expect(sh(bare, "show", `${restored}:README.md`)).toBe("# Art");
  await expect(fileIn(git, restored, "notes")).rejects.toMatchObject({
    status: 404,
  });
});
