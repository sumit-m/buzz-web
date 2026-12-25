import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import type { Git } from "./review";
import { readUndo, undoCommit } from "./undo";

const root = mkdtempSync(join(tmpdir(), "buzz-files-undo-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const person = { name: "Asha", email: "asha@example.org" };
const sh = (dir: string, ...args: string[]) =>
  execFileSync(
    "git",
    ["-c", "user.name=Asha", "-c", "user.email=asha@example.org", ...args],
    { cwd: dir, encoding: "utf8" },
  ).trim();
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
const PRICES = ["Bread", "Rye 4.20", "White 2.10", "", "Cakes", "Lemon 3.60"];

test("a commit is undone, what came after it kept, or the files in the way named", async () => {
  const work = join(root, "work");
  execFileSync("git", ["init", "-q", "-b", "main", work]);
  const save = (name: string, content: string, message: string) => {
    writeFileSync(join(work, name), content);
    sh(work, "add", ".");
    sh(work, "commit", "-qm", message);
    return sh(work, "rev-parse", "HEAD");
  };
  const menu = (change: (line: string) => string) =>
    PRICES.map(change).join("\n");
  save(
    "menu.md",
    menu((line) => line),
    "menu",
  );
  writeFileSync(join(work, "new.md"), "new\n");
  const winter = save(
    "menu.md",
    menu((line) => line.replace("4.20", "4.60")),
    "winter",
  );
  sh(work, "mv", "menu.md", "prices.md");
  const later = save(
    "prices.md",
    menu((line) => line.replace("4.20", "4.60").replace("3.60", "3.90")),
    "cakes",
  );
  // As the files service holds it: only the commits it needs.
  const bare = join(root, "bare.git");
  sh(root, "clone", "-q", "--bare", "--depth=3", `file://${work}`, bare);
  const git = gitIn(bare);

  const { files, conflicts } = await readUndo(git, {
    commit: winter,
    head: later,
  });
  expect(conflicts).toEqual([]);
  expect(files).toEqual([
    { path: "new.md", added: 0, removed: 1 },
    { path: "prices.md", added: 1, removed: 1 },
  ]);
  const made = await undoCommit(git, {
    commit: winter,
    head: later,
    message: "Undo winter",
    person,
  });
  expect(sh(bare, "log", "-1", "--format=%an %s %P", made)).toBe(
    `Asha Undo winter ${later}`,
  );
  expect(sh(bare, "ls-tree", "--name-only", made)).toBe("prices.md");
  expect(sh(bare, "show", `${made}:prices.md`)).toBe(
    menu((line) => line.replace("3.60", "3.90")),
  );

  const again = { commit: winter, head: made };
  expect(await readUndo(git, again)).toEqual({ files: [], conflicts: [] });
  await expect(
    undoCommit(git, { ...again, message: "again", person }),
  ).rejects.toThrow("nothing left to undo");

  const raised = save(
    "prices.md",
    menu((line) => line.replace("4.20", "5.00")),
    "raise",
  );
  sh(bare, "fetch", "-q", "origin", "main");
  const clash = { commit: winter, head: raised };
  expect((await readUndo(git, clash)).conflicts).toEqual(["prices.md"]);
  await expect(
    undoCommit(git, { ...clash, message: "clash", person }),
  ).rejects.toMatchObject({ status: 409 });
});

test("a merge is undone as a whole", async () => {
  const work = join(root, "merge");
  execFileSync("git", ["init", "-q", "-b", "main", work]);
  const save = (name: string) => {
    writeFileSync(join(work, name), `${name}\n`);
    sh(work, "add", ".");
    sh(work, "commit", "-qm", name);
  };
  save("a.md");
  sh(work, "checkout", "-qb", "side");
  save("b.md");
  save("c.md");
  sh(work, "checkout", "-q", "main");
  save("d.md");
  sh(work, "merge", "-q", "--no-edit", "side");
  const head = sh(work, "rev-parse", "HEAD");
  const { files } = await readUndo(gitIn(work), { commit: head, head });
  expect(files.map(({ path }) => path)).toEqual(["b.md", "c.md"]);
});

test("undoing a move leaves files added there since", async () => {
  const work = join(root, "move");
  execFileSync("git", ["init", "-q", "-b", "main", work]);
  const save = (message: string) => {
    sh(work, "add", ".");
    sh(work, "commit", "-qm", message);
    return sh(work, "rev-parse", "HEAD");
  };
  for (const name of ["a.md", "b.md"])
    writeFileSync(join(work, name), `${name}\n`.repeat(9));
  save("start");
  mkdirSync(join(work, "docs"));
  sh(work, "mv", "a.md", "b.md", "docs");
  const moved = save("move");
  writeFileSync(join(work, "docs", "c.md"), "later\n");
  const head = save("later");
  expect(await readUndo(gitIn(work), { commit: moved, head })).toEqual({
    files: [
      { path: "a.md", from: "docs/a.md", added: 0, removed: 0 },
      { path: "b.md", from: "docs/b.md", added: 0, removed: 0 },
    ],
    conflicts: [],
  });
});
