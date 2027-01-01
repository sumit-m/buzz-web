import { expect, test } from "vitest";
import { linkedDocument } from "../shared/documents/document";
import { linkName, noteLinkNames } from "./link-names";

const ORIGIN = "https://buzz.example.org";
const upload = (digit: string, type: string) =>
  `${ORIGIN}/media/${digit.repeat(64)}.${type}`;
const shown = (url: string) => linkedDocument(url, ORIGIN, linkName(url));

test("an uploaded file opens under what a message calls it", () => {
  noteLinkNames(
    [
      `The write-up is in [report.md](${upload("a", "bin")}).`,
      `![a\\_b.png](<${upload("b", "png")}>)`,
      `[bundle.zip](${upload("c", "bin")}) and [the numbers](${upload("d", "bin")})`,
      `[${upload("e", "bin")}](${upload("e", "bin")})`,
    ].join("\n"),
  );
  expect(shown(upload("a", "bin"))).toEqual({
    name: "report.md",
    kind: "markdown",
  });
  expect(shown(upload("b", "png"))).toEqual({ name: "a_b.png", kind: "image" });
  // Named as something the viewer can't show, though its address can't tell.
  expect(shown(upload("c", "bin"))).toBeNull();
  expect(shown(upload("d", "bin"))).toEqual({
    name: "the numbers",
    kind: "code",
  });
  // No name anywhere: its type if the address has one, else text to try.
  expect(shown(upload("e", "bin"))).toEqual({ name: "File", kind: "code" });
  expect(shown(upload("f", "html"))).toEqual({
    name: "File.html",
    kind: "html",
  });
});

test("another server's file is not opened", () => {
  expect(
    linkedDocument(
      `https://elsewhere.example/media/${"a".repeat(64)}.md`,
      ORIGIN,
    ),
  ).toBeNull();
});
