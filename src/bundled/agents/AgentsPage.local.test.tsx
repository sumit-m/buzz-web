// @vitest-environment jsdom
// LOCAL DIVERGENCE (buzz-web): the server's agents of other people on the
// Agents page.
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { ListedAgent } from "../../../web/app/agent-directory";
import { Inventory } from "../../../web/app/agents-page/AgentCards";
import type { Agents } from "../../features/agents/service";
import { createRelaySession } from "../../features/relay/session";

afterEach(cleanup);

const OWNER = "a".repeat(64);
const NORA = "b".repeat(64);
const agents = [
  ["sol", "anyone", []],
  ["kimi", "allowlist", [NORA, "c".repeat(64)]],
  ["opus", "owner-only", []],
].map(([name, respondTo, allowlist], index) => ({
  pubkey: String(index + 1).repeat(64),
  name,
  about: `About ${name}`,
  owner: OWNER,
  respondTo,
  allowlist,
})) as ListedAgent[];

it("says who may use each agent and opens the one clicked", async () => {
  const onSelect = vi.fn(() => true);
  render(
    <Inventory
      agents={[]}
      listed={agents}
      others={agents}
      community="wss://team.example"
      session={createRelaySession(null).session}
      viewer={NORA}
      service={{} as Agents}
      selected={undefined}
      typeOf={() => undefined}
      onSelect={onSelect}
      onRemoved={() => {}}
      openLink={() => {}}
      empty={null}
    />,
  );
  const card = (name: string) => within(screen.getByRole("gridcell", { name }));
  expect(card("sol").getByText("Anyone")).toBeVisible();
  expect(card("kimi").getByText("2 people")).toBeVisible();
  expect(card("opus").getByText(/^Only /)).toBeVisible();
  expect(card("opus").getByText("About opus")).toBeVisible();
  await userEvent.click(card("kimi").getByText("kimi"));
  expect(onSelect).toHaveBeenCalledWith(
    agents[1]?.pubkey,
    expect.any(Function),
  );
});
