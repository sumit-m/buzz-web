import { expect, test } from "vitest";
import {
  filesOfItem,
  newFileProblem,
  relativePath,
  folderEntries,
  folderTrail,
  formatSize,
  mediaNeighbours,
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
