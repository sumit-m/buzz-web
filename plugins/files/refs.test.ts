import { expect, test } from "vitest";
import { refStates } from "./refs";

const owner = "a".repeat(64);
const member = "b".repeat(64);
const state = (at: number, pusher: string, branch = "main") => ({
  created_at: at,
  tags: [
    ["d", "art"],
    ["refs/heads/main", "1".repeat(40)],
    ["HEAD", `ref: refs/heads/${branch}`],
    ["p", pusher],
  ],
});

test("a repository keeps its branch and last push when someone else pushed last", () => {
  expect(
    refStates(
      [state(10, owner), state(20, member, "trunk")],
      [{ owner, dtag: "art" }],
    ),
  ).toEqual(new Map([[`${owner}/art`, { at: 20, branch: "trunk" }]]));
});
