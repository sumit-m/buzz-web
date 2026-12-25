import { expect, test } from "vitest";
import { newBranchFor, pushBlocked, refStates, validBranchName } from "./refs";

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

test("says who may commit to a protected branch themselves", () => {
  const rule = (...rules: string[]) => [
    ["buzz-protect", "refs/heads/main", ...rules],
  ];
  const main = "refs/heads/main";
  expect(pushBlocked([], main, "member")).toBeUndefined();
  expect(pushBlocked(rule("push:admin"), main, "admin")).toBeUndefined();
  expect(pushBlocked(rule("push:admin"), main, "member")).toBeTruthy();
  expect(pushBlocked(rule("push:owner"), main, "admin")).toBeTruthy();
  expect(pushBlocked(rule("require-patch"), main, "owner")).toBeTruthy();
  expect(
    pushBlocked(rule("require-patch"), "refs/heads/fix", "member"),
  ).toBeUndefined();
});

test("offers a free branch name git takes, whatever the file is called", () => {
  const free =
    (...names: string[]) =>
    (name: string) =>
      names.includes(name);
  expect(newBranchFor("Update hours.html", free())).toBe("update-hours");
  expect(
    newBranchFor("Update hours.html", free("update-hours", "update-hours-2")),
  ).toBe("update-hours-3");
  for (const name of [
    ".env",
    "日本.md",
    "A b (1).tar.gz",
    "-x.lock",
    "x".repeat(300),
  ])
    for (const change of [name, `Add ${name}`])
      expect(validBranchName(newBranchFor(change, free()))).toBe(true);
});
