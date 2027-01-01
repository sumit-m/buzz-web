// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import type { ComposerPanelState } from "./state";
import { draftKey, updateDraft, useDraft } from "./drafts";

test("a composer closed by a channel switch gets its unsent picks back", () => {
  const key = draftKey("channel-a");
  const picks = { mode: "image" } as unknown as ComposerPanelState;
  const first = renderHook(() => useDraft(key));
  act(() =>
    updateDraft(key, { states: new Map([["agent", picks]]), text: "hi" }),
  );
  first.unmount();

  const again = renderHook(() => useDraft(key));
  expect(again.result.current.states.get("agent")).toBe(picks);
  expect(again.result.current.text).toBe("");
  again.unmount();
});
