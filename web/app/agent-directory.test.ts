// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import {
  type ListedAgent,
  othersAgents,
  provideAgentDirectory,
  rereadAgentDirectory,
  useAgentDirectory,
} from "./agent-directory";

const OWNER = "a".repeat(64);
const NORA = "b".repeat(64);
const HERE = `https://team.example:${NORA}`;

const listed = (
  name: string,
  respondTo: string,
  allowlist: string[] = [],
): ListedAgent => ({
  pubkey: name,
  name,
  about: "",
  owner: OWNER,
  respondTo,
  allowlist,
});

let stop = () => {};
afterEach(() => stop());

it("lists other people's agents, those the viewer may use first", () => {
  const agents = [
    listed("astra", "allowlist", [OWNER]),
    listed("mine", "owner-only"),
    listed("opus", "owner-only"),
    listed("sol", "anyone"),
    listed("kimi", "allowlist", [NORA]),
  ];
  expect(
    othersAgents({ agents }, [{ pubkey: "mine" }], NORA).map((a) => a.name),
  ).toEqual(["kimi", "sol", "astra", "opus"]);
});

it("shows an owner's change, and keeps the list when a later read fails", async () => {
  let answer: () => Promise<ListedAgent[]> = async () => [
    listed("sol", "owner-only"),
  ];
  const asked: string[] = [];
  stop = provideAgentDirectory((community) => {
    asked.push(community);
    return answer();
  });
  const { result } = renderHook(() => useAgentDirectory(HERE));
  await waitFor(() => expect(result.current?.agents).toHaveLength(1));
  expect(asked).toEqual(["https://team.example"]);

  answer = async () => [listed("sol", "anyone")];
  await act(async () => rereadAgentDirectory());
  expect(result.current?.agents?.[0]?.respondTo).toBe("anyone");

  answer = () => Promise.reject(new Error("Unable to reach the server."));
  await act(async () => rereadAgentDirectory());
  expect(result.current).toMatchObject({
    agents: [{ name: "sol" }],
    error: "Unable to reach the server.",
  });
});
