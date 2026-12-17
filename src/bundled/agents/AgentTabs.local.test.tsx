// @vitest-environment jsdom
// LOCAL DIVERGENCE (buzz-web): the next agent's profile opens on the tab
// last open in the previous one.
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import type { Agent, Agents } from "../../features/agents/service";
import { AgentTabMemoryProvider } from "../../../web/app/agent-tab-memory";
import { AgentTabs } from "./AgentTabs";

afterEach(cleanup);

const agent = (key: string, name: string) =>
  ({
    key,
    pubkey: key,
    name,
    place: "here",
    type: "test",
    owner: "c".repeat(64),
    relay: "wss://example.com",
    config: {},
    attention: {},
    skipped: {},
    timers: {},
    attentionEnabled: true,
  }) satisfies Agent;

const agents = {
  subscribe: () => () => {},
  classifier: () => "unavailable",
  memberships: () => [],
  memoryEditable: () => false,
  configHistory: () => undefined,
  addedTabs: () => [],
  registerTab: () => {},
  controlAttention: () => {},
} as unknown as Agents;

function Profile({ of }: { of: Agent }) {
  return (
    <AgentTabs
      key={of.key}
      agents={agents}
      agent={of}
      type={undefined}
      channels={[]}
      settingsHost={{}}
      memories={undefined}
      settingsContent={<p>Agent settings</p>}
    />
  );
}

it("opens the next agent's profile on the tab last open", async () => {
  const ada = agent("a".repeat(64), "Ada");
  const bob = agent("b".repeat(64), "Bob");
  const view = render(
    <AgentTabMemoryProvider>
      <Profile of={ada} />
    </AgentTabMemoryProvider>,
  );
  expect(screen.getByRole("tab", { name: "Memory" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await userEvent.click(screen.getByRole("tab", { name: "Settings" }));
  view.rerender(
    <AgentTabMemoryProvider>
      <Profile of={bob} />
    </AgentTabMemoryProvider>,
  );
  expect(screen.getByRole("tab", { name: "Settings" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});
