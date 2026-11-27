import { expect, test } from "vitest";
import { withoutHandle } from "./handles";

const mage = { pubkey: "a".repeat(64), name: "mage" };

test("removing a handle keeps the mention chip, the prose and its spacing", () => {
  // "@mage" is a chip (outside prose); the rest is one prose run.
  const text = "@mage a fox with @hero and @Hero in snow @heroic";
  expect(
    withoutHandle(text, [{ start: 5, end: text.length }], "hero", [mage]),
  ).toEqual([{ mention: mage }, { text: " a fox with and in snow @heroic" }]);
});

test("a line break or inline node comes back as a line break", () => {
  const text = "@mage one @cat￼two";
  expect(
    withoutHandle(
      text,
      [
        { start: 5, end: 14 },
        { start: 15, end: 18 },
      ],
      "cat",
      [mage],
    ),
  ).toEqual([{ mention: mage }, { text: " one \ntwo" }]);
});
