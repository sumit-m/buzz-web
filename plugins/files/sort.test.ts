import { expect, test } from "vitest";
import {
  changedMedia,
  existingFolder,
  folderEntries,
  isMedia,
} from "../shared/file-server/paths";
import { sortEntries } from "./sort";

const file = (path: string, size = 1, hash = "0".repeat(40)) => ({
  path,
  hash,
  size,
});
const files = [
  file("a.png", 30),
  file("b.png", 10),
  file("c.txt", 20),
  file("old/x.png"),
  file("new/y.png"),
];
const dates = {
  "a.png": [100, 400],
  "b.png": [200, 200],
  "old/x.png": [50, 60],
  "new/y.png": [300, 500],
} as const;
const names = (sorted: { name: string }[]) => sorted.map((e) => e.name);
const root = folderEntries(files, "");

test("sorts folders first, by the chosen field, unknown values last", () => {
  expect(
    names(sortEntries(root, files, null, { field: "name", direction: "desc" })),
  ).toEqual(["old", "new", "c.txt", "b.png", "a.png"]);
  expect(
    names(
      sortEntries(root, files, dates, {
        field: "lastChanged",
        direction: "desc",
      }),
    ),
  ).toEqual(["new", "old", "a.png", "b.png", "c.txt"]);
  expect(
    names(
      sortEntries(root, files, dates, { field: "created", direction: "asc" }),
    ),
  ).toEqual(["old", "new", "a.png", "b.png", "c.txt"]);
  expect(
    names(sortEntries(root, files, null, { field: "size", direction: "desc" })),
  ).toEqual(["new", "old", "a.png", "c.txt", "b.png"]);
});

test("a folder that lost its files falls back to the nearest one that has some", () => {
  expect(existingFolder(files, "old/")).toBe("old/");
  expect(existingFolder(files, "old/gone/deeper/")).toBe("old/");
  expect(existingFolder(files, "gone/")).toBe("");
});

test("media a push adds or changes", () => {
  const after = [
    file("a.png", 1, "1".repeat(40)),
    file("b.png"),
    file("d.mp4"),
    file("e.txt"),
  ];
  expect(
    changedMedia(files, after, (path) =>
      isMedia({ name: path, type: "file" }),
    ).map((f) => f.path),
  ).toEqual(["a.png", "d.mp4"]);
});
