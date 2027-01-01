import { expect, test } from "vitest";
import { handleRanges } from "./handles";

const remove = (
  text: string,
  prose: { start: number; end: number }[],
  handle: string,
) =>
  handleRanges(text, prose, handle, ["mage"])
    .reverse()
    .reduce((left, r) => left.slice(0, r.start) + left.slice(r.end), text);

test("removing a handle keeps the mention chip, the prose and its spacing", () => {
  // "@mage" is a chip (outside prose); the rest is one prose run.
  const text = "@mage a fox with @hero and @Hero in snow @heroic";
  expect(remove(text, [{ start: 5, end: text.length }], "hero")).toBe(
    "@mage a fox with and in snow @heroic",
  );
});

test("text outside the prose runs is never touched", () => {
  const text = "@mage one @cat￼two @cat";
  expect(
    remove(
      text,
      [
        { start: 5, end: 14 },
        { start: 15, end: text.length },
      ],
      "cat",
    ),
  ).toBe("@mage one ￼two ");
});
