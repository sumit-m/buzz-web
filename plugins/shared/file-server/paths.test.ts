import { expect, test } from "vitest";
import {
  filesOfItem,
  foldersIn,
  newFileProblem,
  relativePath,
  folderEntries,
  folderTrail,
  formatSize,
  mediaNeighbours,
  movedItem,
  splitTileEntries,
} from "./paths";

const file = (path: string) => ({ path, hash: "0".repeat(40), size: 1 });

test("a folder's entries: folders first, hidden folders left out but for the skills'", () => {
  const files = [
    file("README.md"),
    file("b.png"),
    file("a/x.png"),
    file("a/deep/y.png"),
    file(".sources/abc.png"),
    file(".agents/skills/titles/SKILL.md"),
    file("a10.png"),
    file("a2.png"),
  ];
  expect(folderEntries(files, "").map((e) => `${e.type[0]} ${e.path}`)).toEqual(
    ["d .agents/", "d a/", "f a2.png", "f a10.png", "f b.png", "f README.md"],
  );
  expect(folderEntries(files, "a/").map((e) => e.path)).toEqual([
    "a/deep/",
    "a/x.png",
  ]);
  expect(folderEntries(files, ".sources/").map((e) => e.path)).toEqual([
    ".sources/abc.png",
  ]);
});

test("tiles: media in the grid, sidecars hidden, other files as icons", () => {
  const entries = [
    { name: "h1.jpg", type: "file" as const },
    { name: "h1.json", type: "file" as const },
    { name: "c.MP4", type: "file" as const },
    { name: "notes.json", type: "file" as const },
    { name: "art", type: "directory" as const },
  ];
  const { images, others } = splitTileEntries(entries);
  expect(images.map((e) => e.name)).toEqual(["h1.jpg", "c.MP4"]);
  expect(others.map((e) => e.name)).toEqual(["notes.json", "art"]);
  const [art] = folderEntries(
    ["art/a.png", "art/a.json", "art/notes.json", "art/sub/x.png"].map(file),
    "",
  );
  expect(art).toMatchObject({ count: 4, tileCount: 3 });
});

test("breadcrumbs and sizes", () => {
  expect(folderTrail("a/b/")).toEqual([
    { name: "a", path: "a/" },
    { name: "b", path: "a/b/" },
  ]);
  expect(folderTrail("")).toEqual([]);
  expect(formatSize(512)).toBe("512 B");
  expect(formatSize(1536)).toBe("1.5 KB");
  expect(formatSize(5 * 1024 * 1024)).toBe("5.0 MB");
});

test("Markdown image paths stay inside the repository or Folder", () => {
  expect(relativePath("docs/guide.md", "img/a%20b.png")).toBe(
    "docs/img/a b.png",
  );
  expect(relativePath("docs/guide.md", "../logo.svg?raw=1")).toBe("logo.svg");
  expect(relativePath("docs/guide.md", "/assets/x.png")).toBe("assets/x.png");
  expect(relativePath("docs/guide.md", "../../secret.png")).toBe(null);
});

test("stepping from an image reaches the next image or video, past other files", () => {
  const entries = ["art/", "a.png", "a.json", "notes.md", "b.mp4", "c.jpg"].map(
    (name) => ({
      name,
      path: `art/${name}`,
      type: name.endsWith("/") ? ("directory" as const) : ("file" as const),
    }),
  );
  expect(mediaNeighbours(entries, "art/a.png")).toEqual({
    previous: null,
    next: "art/b.mp4",
  });
  expect(mediaNeighbours(entries, "art/c.jpg")).toEqual({
    previous: "art/b.mp4",
    next: null,
  });
});

test("a new file takes a free path, through folders that may be new", () => {
  const files = ["README.md", "docs/plan.md"].map((path) => ({
    path,
    hash: "a",
    size: 1,
  }));
  const problem = (name: string, folder = "") =>
    newFileProblem(files, folder, name);
  for (const name of ["notes.md", "docs/new/notes.md", ".gitignore"])
    expect(problem(name)).toBeNull();
  expect(problem("README.md", "docs/")).toBeNull();
  for (const name of ["README.md", "docs", "README.md/x"])
    expect(problem(name)).toMatch(/already exists|not a folder/);
  for (const name of ["", "docs/", "/x", "../x", ".git/config", "a\\b"])
    expect(problem(name)).toBe("This name can't be used.");
});

test("deleting takes all of a folder, and a picture's sidecar with it", () => {
  const files = ["art/fox.png", "art/fox.json", "art/b.txt", "artist.md"].map(
    (path) => ({ path, hash: "a", size: 1 }),
  );
  const paths = (path: string) => filesOfItem(files, path).map((f) => f.path);
  expect(paths("art/")).toEqual(["art/fox.png", "art/fox.json", "art/b.txt"]);
  expect(paths("art/fox.png")).toEqual(["art/fox.png", "art/fox.json"]);
  expect(paths("art/b.txt")).toEqual(["art/b.txt"]);
});

test("a move takes a folder's files along, and a picture's sidecar under its new name", () => {
  const files = [
    "art/fox.png",
    "art/fox.json",
    "art/old/a.txt",
    "docs/fox.json",
    "z.md",
  ].map((path) => ({ path, hash: path, size: 1 }));
  const moved = (path: string, to: string) =>
    movedItem(files, path, to).moves.map((move) => [move.path, move.to]);
  const problem = (path: string, to: string) =>
    movedItem(files, path, to).problem;
  expect(moved("art/", "docs/art")).toEqual([
    ["art/fox.png", "docs/art/fox.png"],
    ["art/fox.json", "docs/art/fox.json"],
    ["art/old/a.txt", "docs/art/old/a.txt"],
  ]);
  expect(moved("art/fox.png", "art/vixen.png")).toEqual([
    ["art/fox.png", "art/vixen.png"],
    ["art/fox.json", "art/vixen.json"],
  ]);
  expect(moved("art/fox.png", "art/fox")).toEqual([["art/fox.png", "art/fox"]]);
  expect(problem("art/fox.png", "docs/fox.png")).toMatch(/fox\.json/);
  expect(problem("art/", "art/old/art")).toMatch(/into itself/);
  expect(problem("z.md", "art")).toMatch(/already exists/);
  expect(problem("z.md", "art/old/z.md")).toBeUndefined();
});

test("the folders to move to are every one with files but hidden ones", () => {
  const files = ["b/c/x", "b-1/x", ".git-hooks/x", "a/.cache/x", ".agents/s/x"];
  expect(
    foldersIn(files.map((path) => ({ path, hash: "a", size: 1 }))),
  ).toEqual([".agents", ".agents/s", "a", "b", "b/c", "b-1"]);
});
