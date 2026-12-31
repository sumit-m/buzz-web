// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { RegisteredPage } from "../../src/features/pages/service";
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
  expect(guest.runsForReader("sumit-m.buzz-tasks")).toBe(true);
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

it("lists no page of what a guest has in channels only, and opens Files", async () => {
  const guest = await import("./guest");
  const host = relayWith({ [CLIENTS]: "guest" });
  guest.watchGuest(host.relay);
  const pages = ["buzz.channels", "buzz-web.files", "sumit-m.buzz-tasks"].map(
    (pluginId) => ({ pluginId }) as RegisteredPage,
  );
  const { result } = renderHook(() => guest.useReaderPages(pages));
  expect(result.current).toBe(pages);
  await act(async () => {
    host.connect();
    await settled();
  });
  expect(result.current).toEqual(pages.slice(0, 2));
  expect(pages.map(guest.pageListedForReader)).toEqual([true, false, false]);
});

it("lets the community's managers make agents, not its members", async () => {
  const guest = await import("./guest");
  const roles = { [CLIENTS]: "member" };
  const host = relayWith(roles);
  guest.watchGuest(host.relay);
  const { result } = renderHook(() => guest.useMakesAgents());
  expect(result.current).toBe(true);
  host.connect();
  await act(settled);
  expect(result.current).toBe(false);
  roles[CLIENTS] = "admin";
  host.listChanged();
  await act(settled);
  expect(result.current).toBe(true);
});

it("goes by the channel's role in a channel, whatever the community's", async () => {
  const guest = await import("./guest");
  const inside = { pubkey: VIEWER, joined: true };
  const raised = { viewerRole: "member", viewerMembership: inside } as const;
  const reading = { viewerRole: "guest", viewerMembership: inside } as const;
  const outside = { viewerMembership: { pubkey: VIEWER, joined: false } };
  const both = () => {
    expect([raised, reading].map(guest.isChannelGuest)).toEqual([false, true]);
    expect([raised, reading, outside].map(guest.hidesPeople)).toEqual([
      false,
      true,
      true,
    ]);
  };
  both();
  expect(guest.isChannelGuest(outside)).toBe(false);

  const host = relayWith({ [CLIENTS]: "guest" });
  guest.watchGuest(host.relay);
  host.connect();
  await settled();
  both();
  expect(guest.isChannelGuest(outside)).toBe(true);
});
