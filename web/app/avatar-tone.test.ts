import { afterEach, expect, test } from "vitest";
import { assignAgentTones, avatarTone } from "./avatar-tone.ts";

afterEach(() => assignAgentTones([]));

test("agents get different colours until all seven are used", () => {
  const names = ["fable", "mage", "imagine", "grok", "opus", "sonnet", "haiku"];
  assignAgentTones(names);
  expect(new Set(names.map(avatarTone)).size).toBe(7);
  expect(avatarTone("Fable")).toBe(avatarTone("fable"));
});

test("adding an agent leaves the others' colours alone", () => {
  assignAgentTones(["fable", "mage", "grok"]);
  const before = ["fable", "mage", "grok"].map(avatarTone);
  assignAgentTones(["fable", "mage", "grok", "opus"]);
  expect(["fable", "mage", "grok"].map(avatarTone)).toEqual(before);
});
