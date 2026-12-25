import { expect, test } from "vitest";
import { patchFiles } from "./patch-files";

test("a patch's files, with those no diff can be drawn for", () => {
  const patch = `diff --git a/img/a fox.jpg b/img/a fox.jpg
new file mode 100644
index 0000000..1c96b6c
Binary files /dev/null and b/img/a fox.jpg differ
diff --git a/old.txt b/old.txt
deleted file mode 100644
index 9e905f0..0000000
--- a/old.txt
+++ /dev/null
@@ -1 +0,0 @@
-diff --git a/x b/x
diff --git a/a.md b/docs/b.md
similarity index 100%
rename from a.md
rename to docs/b.md
diff --git a/notes.txt b/notes.txt
index 9e905f0..e237ed0 100644
--- a/notes.txt
+++ b/notes.txt
@@ -1 +1 @@
-one
+two
`;
  expect(
    patchFiles(patch).map(({ path, change, from }) => [path, change, from]),
  ).toEqual([
    ["img/a fox.jpg", "Added", undefined],
    ["old.txt", "Deleted", undefined],
    ["docs/b.md", "Moved", "a.md"],
    ["notes.txt", "Changed", undefined],
  ]);
  expect(
    patchFiles(patch)
      .map((file) => file.text)
      .join(""),
  ).toBe(patch);
});
