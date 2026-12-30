// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import type { RelayData } from "../../src/features/relay/service";

const RELAY = "a".repeat(64);
const VIEWER = "b".repeat(64);
const CLIENTS = "https://clients.example";
const TEAM = "https://team.example";

type Live = (batch: { events: { kind: number }[] }) => void;

/** A relay whose member list says what `roles` says for the open community. */
function relayWith(roles: Record<string, string>) {
  let open = CLIENTS;
  let status = "connecting";
  let live: Live | undefined;
  const listeners = new Set<() => void>();
  const changed = () => {
    for (const listener of listeners) listener();
  };
  const relay = {
    snapshot: () => ({
      status,
      generation: 1,
      scope: status === "ready" ? `${VIEWER}@${open}` : undefined,
      viewer: VIEWER,
      session: {
        relayAuthor: RELAY,
        read: async () => [
          {
            id: "1",
            kind: 13534,
            pubkey: RELAY,
            created_at: 1,
            content: "",
            sig: "",
            tags: [["member", VIEWER, roles[open]]],
          },
        ],
        subscribeLive: (listener: Live) => {
          live = listener;
          return () => {
            live = undefined;
          };
        },
      },
    }),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    selected: () => open,
  } as unknown as RelayData;
  return {
    relay,
    connect() {
      status = "ready";
      changed();
    },
    go(community: string) {
      open = community;
      changed();
    },
    listChanged: () => live?.({ events: [{ kind: 13534 }] }),
  };
}

const settled = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

it("runs only the reader's plugins in the community where one is a guest", async () => {
  const guest = await import("./guest");
  const roles = { [CLIENTS]: "guest", [TEAM]: "member" };
  const host = relayWith(roles);
  guest.watchGuest(host.relay);
  expect(guest.isGuest()).toBe(false);
  host.connect();
  await settled();
  expect(guest.isGuest()).toBe(true);
  expect(guest.runsForReader("buzz.channels")).toBe(true);
  expect(guest.runsForReader("buzz.agents")).toBe(false);
  expect(guest.runsForReader("added.later")).toBe(false);
  expect(guest.settingShownToReader("profile")).toBe(true);
  expect(guest.settingShownToReader("plugins")).toBe(false);

  host.go(TEAM);
  await settled();
  expect(guest.isGuest()).toBe(false);
  expect(guest.runsForReader("buzz.agents")).toBe(true);
  host.go(CLIENTS);
  expect(guest.isGuest()).toBe(true);
});

it("follows a change of role, and starts as a guest again after a reload", async () => {
  const guest = await import("./guest");
  const roles = { [CLIENTS]: "guest" };
  const host = relayWith(roles);
  guest.watchGuest(host.relay);
  host.connect();
  await settled();

  vi.resetModules();
  const reloaded = await import("./guest");
  const again = relayWith(roles);
  reloaded.watchGuest(again.relay);
  expect(reloaded.isGuest()).toBe(true);

  again.connect();
  await settled();
  roles[CLIENTS] = "member";
  again.listChanged();
  await settled();
  expect(reloaded.isGuest()).toBe(false);
});
