// @vitest-environment jsdom
// LOCAL DIVERGENCE (buzz-web): mentions outside the channel invite at once;
// a refusal is a send error the composer shows under the draft.
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ComposerSession } from "./composer-session";
import { useNonmemberMentions } from "./useNonmemberMentions";

const viewer = "a".repeat(64);
const fable = { pubkey: "f".repeat(64), name: "fable" };

function prepare(
  add: (channelId: string, pubkey: string) => Promise<void>,
  viewerRole = "member",
) {
  const session = {
    viewer,
    outbox: { supports: () => true },
    channels: {
      list: () => ({
        channels: [
          { id: "c1", channelType: "stream", viewerRole, members: [viewer] },
        ],
      }),
    },
    memberAdditions: { add },
  } as unknown as ComposerSession;
  const { result } = renderHook(() =>
    useNonmemberMentions(session, "c1", () => {}),
  );
  return result.current.prepare(
    [fable],
    new AbortController().signal,
    () => true,
  );
}

describe("mentioning someone outside the channel", () => {
  it("invites them and sends", async () => {
    const added: string[] = [];
    await expect(
      prepare(async (_, pubkey) => {
        added.push(pubkey);
      }),
    ).resolves.toEqual([]);
    expect(added).toEqual([fable.pubkey]);
  });

  it("fails the send with the agent's owner-only refusal", async () => {
    await expect(
      prepare(() =>
        Promise.reject(
          new Error(
            "Policy:owner_only — only the agent owner can add this agent",
          ),
        ),
      ),
    ).rejects.toThrow(
      "Unable to invite fable, only the agent owner can add this agent to channel.",
    );
  });

  it("fails the send without add rights, adding no one", async () => {
    let tried = false;
    await expect(
      prepare(async () => {
        tried = true;
      }, "guest"),
    ).rejects.toThrow("fable is not in this channel.");
    expect(tried).toBe(false);
  });
});
