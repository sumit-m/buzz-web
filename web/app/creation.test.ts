// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import type { RelayData } from "../../src/features/relay/service";

const RELAY = "a".repeat(64);
const VIEWER = "b".repeat(64);
const TEAM = "https://team.example";

/** What the community says of who creates, and its member list. */
const said: { creation?: string; roster: string[][] } = { roster: [] };

const relay = {
  snapshot: () => ({
    status: "ready",
    generation: 1,
    scope: `${VIEWER}@${TEAM}`,
    viewer: VIEWER,
    session: {
      relayAuthor: RELAY,
      creators: said.creation,
      read: async () => [
        {
          id: "1",
          kind: 13534,
          pubkey: RELAY,
          created_at: 1,
          content: "",
          sig: "",
          tags: said.roster,
        },
      ],
      subscribeLive: () => () => {},
    },
  }),
  subscribe: () => () => {},
  selected: () => TEAM,
} as unknown as RelayData;

async function connected() {
  const [creation, guest] = await Promise.all([
    import("./creation"),
    import("./guest"),
  ]);
  guest.watchGuest(relay);
  creation.watchCreation(relay);
  await new Promise((resolve) => setTimeout(resolve));
  return creation;
}

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

const member = (role: string, ...more: string[][]) => [
  ["member", VIEWER, role],
  ...more,
];

it.each([
  ["maintainers", member("owner"), true],
  ["maintainers", member("admin"), true],
  ["maintainers", member("member", ["grant", VIEWER, "maintainer"]), true],
  ["maintainers", member("member"), false],
  ["members", member("member"), true],
  ["members", member("guest"), false],
  [undefined, member("member"), true],
])("set to %s, with the list %j: %s", async (creation, roster, may) => {
  Object.assign(said, { creation, roster });
  expect((await connected()).mayCreate()).toBe(may);
});

it("follows a change of the setting", async () => {
  Object.assign(said, { creation: "maintainers", roster: member("member") });
  const creation = await connected();
  expect(creation.mayCreate()).toBe(false);
  creation.keepCreators(TEAM, "members");
  expect(creation.mayCreate()).toBe(true);
});
