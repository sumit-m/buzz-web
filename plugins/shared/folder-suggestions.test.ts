// Ported from 0.X's composerFolderSuggestions.test.mjs.
import { expect, test } from "vitest";

const expectEqual = (actual: unknown, expected: unknown) =>
  expect(actual).toEqual(expected);

import {
  folderSuggestions,
  foldersFromFilePaths,
  normalizeFolder,
} from "./folder-suggestions";

const folders = [
  "assets",
  "assets/foxes",
  "assets/foxes/red",
  "img",
  "img/hero",
  "docs",
];

test("normalizeFolder", () => {
  expectEqual(normalizeFolder("art\\foxes"), "art/foxes/");
  expectEqual(normalizeFolder("./art//foxes/"), "art/foxes/");
  expectEqual(normalizeFolder("/"), "");
  expectEqual(normalizeFolder("  "), "");
});

test("no query: root, then two levels, recent first", () => {
  const rows = folderSuggestions(folders, "", ["img/hero/"]);
  expectEqual(rows, [
    { kind: "root", path: "" },
    { kind: "folder", path: "img/hero/" },
    { kind: "folder", path: "assets/" },
    { kind: "folder", path: "assets/foxes/" },
    { kind: "folder", path: "docs/" },
    { kind: "folder", path: "img/" },
  ]);
});

test("typing filters across all depths and offers a new folder", () => {
  expectEqual(
    folderSuggestions(folders, "foxes").map((row) => row.path),
    ["assets/foxes/", "assets/foxes/red/", "foxes/"],
  );
  const existing = folderSuggestions(folders, "assets/foxes/red");
  expectEqual(existing, [{ kind: "folder", path: "assets/foxes/red/" }]);
  expectEqual(folderSuggestions(folders, "art/new").at(-1)?.kind, "create");
});

test("at most 50 folder rows", () => {
  const many = Array.from(
    { length: 80 },
    (_, i) => `f${String(i).padStart(2, "0")}`,
  );
  const rows = folderSuggestions(many, "");
  expectEqual(rows.filter((row) => row.kind === "folder").length, 50);
});

test("folders from a file list", () => {
  expectEqual(foldersFromFilePaths(["README.md", "a/b/c.jpg", "a/d.png"]), [
    "a",
    "a/b",
  ]);
});
