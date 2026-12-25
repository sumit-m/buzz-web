import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { Git } from "./review";
import { findFiles, linesFound } from "./search";

const dir = mkdtempSync(join(tmpdir(), "buzz-files-search-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const git: Git = async (args, options) => {
  const run = spawnSync("git", args, {
    cwd: dir,
    env: { ...process.env, ...options?.env },
  });
  return {
    code: run.status ?? 1,
    out: run.stdout,
    err: run.stderr.toString("utf8"),
  };
};
let commit = "";
const FILES: Record<string, string> = {
  "a.md": "Hours of the week\n\nOpening is at seven\n",
  "docs/b (1).md": "# Bread\n\nOur opening hours\nare long\n\nhours\nend\n",
  "c.md": "opening only\n",
  "z-opening.md": "hours\nopening\n",
  "menu.md": "Crème brûlée and CRÈME fraîche\r\n",
  "x.js": `${"x".repeat(900)} a.b* needle ${"y".repeat(900)}\n`,
  "raw.bin": "\0opening hours",
};
beforeAll(() => {
  execFileSync("git", ["init", "-q", "-b", "main", dir]);
  mkdirSync(join(dir, "docs"));
  for (const [path, text] of Object.entries(FILES))
    writeFileSync(join(dir, path), text);
  const as = ["-c", "user.name=A", "-c", "user.email=a@example.org"];
  execFileSync("git", ["add", "."], { cwd: dir });
  execFileSync("git", [...as, "commit", "-qm", "start"], { cwd: dir });
  commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir })
    .toString()
    .trim();
});
const find = async (query: string, limit = 50) => {
  const { found, more } = await findFiles(git, { commit, limit, query });
  return { paths: found.map(({ path, count }) => `${path} ${count}`), more };
};
const lines = (path: string, query: string, most = 3) =>
  linesFound(git, { commit, most, path, query });

test("the words as typed come first, then files with each of them", async () => {
  expect(await find(" Opening  hours ")).toEqual({
    paths: ["docs/b (1).md 1", "z-opening.md 2", "a.md 2"],
    more: false,
  });
  expect(await find("opening hours", 1)).toEqual({
    paths: ["docs/b (1).md 1"],
    more: true,
  });
  expect((await find("crème")).paths).toEqual(["menu.md 1"]);
  expect((await find("a.b*")).paths).toEqual(["x.js 1"]);
  expect((await find("a.c")).paths).toEqual([]);
  await expect(find("a")).rejects.toMatchObject({ status: 400 });
});

test("a match shows with the lines around it, a long line around the match", async () => {
  expect(await lines("docs/b (1).md", "opening hours")).toEqual([
    { at: 2, text: "" },
    { at: 3, text: "Our opening hours", hit: true },
    { at: 4, text: "are long" },
  ]);
  expect(
    (await lines("docs/b (1).md", "hours end", 1)).filter((line) => line.hit),
  ).toEqual([{ at: 3, text: "Our opening hours", hit: true }]);
  const [long] = await lines("x.js", "needle");
  expect(long?.text).toMatch(/^…x+ a\.b\* needle y+…$/);
  expect(long?.text.length).toBeLessThan(250);
  expect(await lines("menu.md", "BRÛLÉE")).toEqual([
    { at: 1, text: "Crème brûlée and CRÈME fraîche", hit: true },
  ]);
});
