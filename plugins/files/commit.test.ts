import { describe, expect, it } from "vitest";
import { parseCommit } from "./commit";

const SHOWN = `commit c95a226b20090031449c86343b41879e8c684b45
Author:     Check <check@example.org>
AuthorDate: Fri Dec 18 07:57:02 2026 +0100
Commit:     Check <check@example.org>
CommitDate: Fri Dec 18 07:57:02 2026 +0100

    notes: reword the first line

    A second paragraph.
    diff --git is only text here.

diff --git a/notes.txt b/notes.txt
index 9e905f0..e237ed0 100644
--- a/notes.txt
+++ b/notes.txt
@@ -1 +1 @@
-plain notes
+Plain text notes.
`;

describe("parseCommit", () => {
  it("splits the header, the message and the patch", () => {
    const commit = parseCommit(SHOWN);
    expect(commit).toMatchObject({
      author: "Check",
      date: Date.UTC(2026, 11, 18, 6, 57, 2) / 1000,
      subject: "notes: reword the first line",
      body: "A second paragraph.\ndiff --git is only text here.",
    });
    expect(commit.patch.startsWith("diff --git a/notes.txt")).toBe(true);
    expect(commit.patch).toContain("+Plain text notes.");
  });

  it("reads a commit without changes", () => {
    const commit = parseCommit(
      SHOWN.slice(0, SHOWN.indexOf("\ndiff --git a/")),
    );
    expect(commit.subject).toBe("notes: reword the first line");
    expect(commit.patch).toBe("");
  });
});
