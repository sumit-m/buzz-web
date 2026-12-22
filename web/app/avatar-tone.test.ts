import { afterEach, expect, test } from "vitest";
import { assignAgentTones, avatarTone } from "./avatar-tone.ts";
import { TINTS } from "./tint.ts";

afterEach(() => assignAgentTones([]));

test("agents get different colours until every tint is used", () => {
  const names = [
    "fable",
    "mage",
    "imagine",
    "grok",
    "opus",
    "sonnet",
    "haiku",
    "sol",
    "astra",
  ];
  assignAgentTones(names);
  expect(new Set(names.map(avatarTone)).size).toBe(TINTS);
  expect(avatarTone("Fable")).toBe(avatarTone("fable"));
});

test("adding an agent leaves the others' colours alone", () => {
  assignAgentTones(["fable", "mage", "grok"]);
  const before = ["fable", "mage", "grok"].map(avatarTone);
  assignAgentTones(["fable", "mage", "grok", "opus"]);
  expect(["fable", "mage", "grok"].map(avatarTone)).toEqual(before);
});
