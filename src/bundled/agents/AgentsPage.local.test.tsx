// @vitest-environment jsdom
// LOCAL DIVERGENCE (buzz-web): the server's agents of other people on the
// Agents page, as rows.
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { ListedAgent } from "../../../web/app/agent-directory";
import { OthersAgents } from "../../../web/app/agent-list";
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
  const onSelect = vi.fn();
  render(
    <OthersAgents
      agents={agents}
      layout="rows"
      community="wss://team.example"
      selected={undefined}
      onSelect={onSelect}
      reader={{
        session: createRelaySession(null).session,
        viewer: NORA,
        openLink: () => {},
        menus: false,
      }}
    />,
  );
  const row = (name: string) => within(screen.getByRole("gridcell", { name }));
  expect(row("sol").getByText("Anyone")).toBeVisible();
  expect(row("kimi").getByText("2 people")).toBeVisible();
  expect(row("opus").getByText(/^Only /)).toBeVisible();
  expect(row("opus").getByText("About opus")).toBeVisible();
  await userEvent.click(row("kimi").getByText("kimi"));
  expect(onSelect).toHaveBeenCalledWith(agents[1]?.pubkey);
});
