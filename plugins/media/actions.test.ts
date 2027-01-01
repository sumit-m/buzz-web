import { expect, test } from "vitest";
import {
  type Commands,
  draftKey,
  getDraft,
  updateDraft,
} from "../shared/generated/drafts";
import type { AgentPanel, ComposerSpec } from "../shared/generated/state";
import { edit } from "./actions";
import type { Request } from "../shared/generated/request";

const spec = {
  modes: [{ id: "generate", label: "Generate" }],
  controls: [
    { id: "repo", kind: "repoFolder", label: "Save to repo", options: [] },
  ],
} as unknown as ComposerSpec;

const request: Request = {
  panel: {
    pubkey: "agent",
    harnessId: "mage",
    label: "Mage",
    composer: spec,
    createdAt: 0,
  } satisfies AgentPanel,
  name: "Mage",
  sidecar: { prompt: "a cat", fields: [], values: {}, origin: null },
  prompt: "a cat",
};

function composer(channel: string) {
  const key = draftKey(channel);
  const written: string[] = [];
  const commands: Commands = {
    insertText: (text) => {
      written.push(text);
      return true;
    },
    insertMention: (recipient) => {
      written.push(`@${recipient.name}`);
      return true;
    },
    focus: () => true,
    attach: () => {},
    clearText: () => true,
    replaceText: () => true,
    detach: () => {},
  };
  updateDraft(key, { commands, text: "typed earlier" });
  return { key, written };
}

const pending = () => {
  let answer: (repo: string | null) => void = () => {};
  const folder = new Promise<string | null>((resolve) => {
    answer = resolve;
  });
  return { folder, answer };
};
const settle = () => new Promise((resolve) => setTimeout(resolve));

test("Edit fills the composer at once and adds the folder when it is found", async () => {
  const { key, written } = composer("edit-now");
  const { folder, answer } = pending();

  expect(edit(key, request, folder)).toBeNull();
  expect(written).toEqual(["@Mage", " a cat"]);
  expect(getDraft(key).states.get("agent")?.repo).toBeNull();

  answer("owner/repo:art");
  await settle();
  expect(getDraft(key).states.get("agent")?.repo).toBe("owner/repo:art");
});

test("a folder found late gives way to a choice made meanwhile or a newer Edit", async () => {
  const chosen = composer("edit-chosen");
  const late = pending();
  edit(chosen.key, request, late.folder);
  const state = getDraft(chosen.key).states.get("agent");
  if (!state) throw new Error("Edit set no panel");
  updateDraft(chosen.key, {
    states: new Map([["agent", { ...state, repo: "owner/repo:mine" }]]),
  });
  late.answer("owner/repo:art");
  await settle();
  expect(getDraft(chosen.key).states.get("agent")?.repo).toBe(
    "owner/repo:mine",
  );

  const again = composer("edit-again");
  const first = pending();
  edit(again.key, request, first.folder);
  edit(again.key, request);
  first.answer("owner/repo:art");
  await settle();
  expect(getDraft(again.key).states.get("agent")?.repo).toBeNull();
});
