import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { filesAt, readChange, readHistory } from "./history";
import type { Git } from "./review";

const root = mkdtempSync(join(tmpdir(), "buzz-files-history-test-"));
const work = join(root, "work");
const bare = join(root, "bare.git");
afterAll(() => rmSync(root, { recursive: true, force: true }));

const sh = (...args: string[]) =>
  execFileSync("git", args, {
    cwd: work,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Asha",
      GIT_AUTHOR_EMAIL: "asha@example.org",
      GIT_COMMITTER_NAME: "Asha",
      GIT_COMMITTER_EMAIL: "asha@example.org",
    },
  }).trim();
const commit = (subject: string) => {
  sh("add", "-A");
  sh("commit", "-qm", subject);
  return sh("rev-parse", "HEAD");
};
const put = (path: string, text: string) =>
  writeFileSync(join(work, path), text);

/** git in a clone that has every commit and no file contents. */
const git: Git = async (args, options) => {
  const run = spawnSync("git", args, {
    cwd: bare,
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1", ...options?.env },
  });
  return {
    code: run.status ?? 1,
    out: run.stdout,
    err: run.stderr.toString("utf8"),
  };
};
/** git where the contents are. */
const full: Git = async (args, options) => {
  const run = spawnSync("git", args, {
    cwd: work,
    env: { ...process.env, ...options?.env },
  });
  return {
    code: run.status ?? 1,
    out: run.stdout,
    err: run.stderr.toString("utf8"),
  };
};

let tip = "";
let moved = "";
beforeAll(() => {
  mkdirSync(join(work, "pages"), { recursive: true });
  sh("init", "-q", "-b", "main", ".");
  sh("config", "uploadpack.allowFilter", "true");
  put("hours.html", "one\ntwo\nthree\nfour\nfive\nsix\n");
  commit("Opening hours");
  put("other.md", "x\n");
  commit("Something else");
  put("hours.html", "one\n2\nthree\nfour\nfive\nsix\n");
  commit("Change the hours");
  sh("mv", "hours.html", "pages/hours.html");
  moved = commit("Move the hours");
  put("pages/hours.html", "one\n2\nthree\nfour\nfive\nsix\nseven\n");
  put("pages/:odd *.md", "x\n");
  tip = commit("More hours");
  execFileSync("git", [
    "clone",
    "-q",
    "--bare",
    "--filter=blob:none",
    `file://${work}`,
    bare,
  ]);
});

const subjects = async (path: string, skip = 0, count = 10) => {
  const { commits, more } = await readHistory(git, { count, path, skip, tip });
  return { list: commits.map((made) => made.subject), more };
};

test("a file's history goes on across a rename, without file contents", async () => {
  const { commits, more } = await readHistory(git, {
    count: 10,
    path: "pages/hours.html",
    skip: 0,
    tip,
  });
  expect(more).toBe(false);
  expect(
    commits.map(({ subject, path, from }) => [subject, path, from]),
  ).toEqual([
    ["More hours", "pages/hours.html", undefined],
    ["Move the hours", "pages/hours.html", "hours.html"],
    ["Change the hours", "hours.html", undefined],
    ["Opening hours", "hours.html", undefined],
  ]);
  expect(commits[1]).toMatchObject({ hash: moved, author: "Asha" });
});

test("history comes in pages, for a file, a folder and everything", async () => {
  expect(await subjects("pages/hours.html", 1, 2)).toEqual({
    list: ["Move the hours", "Change the hours"],
    more: true,
  });
  expect(await subjects("pages/hours.html", 3, 2)).toEqual({
    list: ["Opening hours"],
    more: false,
  });
  expect((await subjects("pages")).list).toEqual([
    "More hours",
    "Move the hours",
  ]);
  expect((await subjects("")).list).toHaveLength(5);
  expect((await subjects("pages/:odd *.md")).list).toEqual(["More hours"]);
  await expect(subjects("hours.html")).rejects.toMatchObject({ status: 404 });
});

test("a commit's change to one file, and the files as they were", async () => {
  const change = (at: string, path: string, from?: string) =>
    readChange(full, {
      commit: at,
      path,
      limit: 10_000,
      ...(from ? { from } : {}),
    });
  const patch = await change(tip, "pages/hours.html");
  expect(patch).toContain("+seven");
  expect(patch).not.toContain("odd");
  expect(await change(moved, "pages/hours.html", "hours.html")).toContain(
    "rename from hours.html",
  );
  expect(
    await readChange(full, { commit: tip, path: "pages/hours.html", limit: 9 }),
  ).toBeNull();
  const first = sh("rev-list", "--max-parents=0", "HEAD");
  expect(await change(first, "hours.html")).toContain("+one");
  expect((await filesAt(full, moved)).map((file) => file.path)).toEqual([
    "other.md",
    "pages/hours.html",
  ]);
  expect(await filesAt(full, first, "hours.html")).toMatchObject([
    { path: "hours.html", size: 28 },
  ]);
});
