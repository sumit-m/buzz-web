// Moving a repository is a governed bind (kind 9060) on the relay's current
// head, then the announcement again: the relay refuses a re-announcement
// naming another channel.
import { generateSecretKey, getPublicKey } from "nostr-tools";
import { afterEach, expect, it, vi } from "vitest";

const published: { kind: number; tags: string[][]; content: string }[] = [];
let refuseFirstBind = false;
vi.mock("./relay-socket.ts", () => ({
  watchRepository: vi.fn(),
  publishSigned: vi.fn(
    async (
      _relay: string,
      t: { kind: number; tags: string[][]; content: string },
    ) => {
      if (t.kind === 9060 && refuseFirstBind) {
        refuseFirstBind = false;
        throw new Error("conflict: prev no longer names the head");
      }
      published.push(t);
      return "id";
    },
  ),
}));

const { REPO_ROUTES, repoFiles } = await import("./repo-files");

const key = generateSecretKey();
const owner = getPublicKey(key);
const community = "11111111-2222-4333-8444-555555555555";
const from = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const to = "ffffffff-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const context = {
  community: {
    origin: "https://community.example",
    socket: "wss://community.example",
  },
  key,
};
const move = (of = owner) =>
  repoFiles(context, {
    method: "POST",
    url: `${REPO_ROUTES}move`,
    headers: {},
    body: new Response(
      JSON.stringify({ owner: of, dtag: "art", channelId: to }),
    ).body,
  });
/** The relay's answers by what is asked; `heads` in turn. */
function relay(heads: (string | null)[], orphan?: { owner: string }) {
  const asked: { filter: Record<string, unknown>; auth: string }[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const [filter] = JSON.parse(String(init.body));
    const header = new Headers(init.headers).get("authorization") ?? "";
    asked.push({ filter, auth: JSON.parse(atob(header.slice(6))).id });
    if (filter.repository_homes)
      return Response.json({
        community_id: community,
        repositories: orphan
          ? [{ ...orphan, dtag: "art", channel: null, head: null }]
          : [],
      });
    if (filter.kinds)
      return Response.json([
        {
          content: "",
          tags: [
            ["d", "art"],
            ["buzz-channel", from],
            ["name", "Art"],
          ],
        },
      ]);
    if (!heads.length) return new Response("{}", { status: 403 });
    const head = heads.shift();
    return Response.json({
      community_id: community,
      head: head ? { id: head } : null,
    });
  });
  return asked;
}

afterEach(() => {
  published.length = 0;
  vi.unstubAllGlobals();
});

it("binds the repository on the relay's head, then announces it in the new channel", async () => {
  const asked = relay([null, "a".repeat(64)]);
  refuseFirstBind = true;

  expect((await move()).status).toBe(200);

  const document = `bind:30617:${owner}:art`;
  const reads = asked.filter(({ filter }) => filter.governance_head);
  expect(reads.map(({ filter }) => filter.document)).toEqual([
    document,
    document,
  ]);
  // The read again is signed afresh, or the relay refuses it as a replay.
  expect(new Set(reads.map(({ auth }) => auth)).size).toBe(2);
  const [bind, announcement] = published;
  expect(bind).toMatchObject({
    kind: 9060,
    tags: [
      ["community", community],
      ["d", document],
      ["prev", "a".repeat(64)],
    ],
  });
  expect(JSON.parse(bind?.content ?? "")).toEqual({
    version: 1,
    body: { type: "bind", channel: to },
  });
  expect(announcement).toMatchObject({
    kind: 30617,
    tags: [
      ["d", "art"],
      ["buzz-channel", to],
      ["name", "Art"],
    ],
  });
});

it("moves someone else's repository out of a deleted channel", async () => {
  const other = "d".repeat(64);
  relay([], { owner: other });
  expect((await move(other)).status).toBe(200);
  expect(published).toHaveLength(1);
  expect(published[0]).toMatchObject({
    kind: 9060,
    tags: [
      ["community", community],
      ["d", `bind:30617:${other}:art`],
      ["prev", "absent"],
    ],
  });
  relay([]);
  expect((await move(other)).status).toBe(409);
});

it("swaps only the rule that locked every branch, keeping the other tags", async () => {
  const tags = [
    ["d", "art"],
    ["name", "Art"],
    ["buzz-channel", from],
    ["buzz-protect", "refs/heads/**", "no-force-push", "no-delete"],
    ["buzz-protect", "refs/tags/*", "no-delete"],
  ];
  const protect = (sent: string[][]) =>
    repoFiles(context, {
      method: "POST",
      url: `${REPO_ROUTES}protect`,
      headers: {},
      body: new Response(
        JSON.stringify({ dtag: "art", tags: sent, branch: "main" }),
      ).body,
    });
  expect((await protect(tags)).status).toBe(200);
  expect(published).toEqual([
    {
      kind: 30617,
      created_at: expect.any(Number),
      content: "",
      tags: [
        ["d", "art"],
        ["name", "Art"],
        ["buzz-channel", from],
        ["buzz-protect", "refs/heads/**", "no-force-push"],
        ["buzz-protect", "refs/heads/main", "no-delete"],
        ["buzz-protect", "refs/tags/*", "no-delete"],
      ],
    },
  ]);
  published.length = 0;
  expect((await protect(tags.slice(0, 3))).status).toBe(409);
  expect(published).toEqual([]);
});

it("deletes an owned agent's repository by naming the agent in the deletion", async () => {
  const agent = "c".repeat(64);
  const answer = await repoFiles(context, {
    method: "POST",
    url: `${REPO_ROUTES}delete`,
    headers: {},
    body: new Response(JSON.stringify({ dtag: "art", owner: agent })).body,
  });
  expect(answer.status).toBe(200);
  expect(published.map(({ kind, tags }) => ({ kind, tags }))).toEqual([
    {
      kind: 5,
      tags: [
        ["a", `30617:${agent}:art`],
        ["k", "30617"],
      ],
    },
  ]);
});

it("passes a save on as the user, the commit by their npub", async () => {
  const sent: { url: URL; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push({ url: new URL(url), init });
    return Response.json({ path: "art/boat.png" });
  });
  const response = await repoFiles(context, {
    method: "POST",
    url: `${REPO_ROUTES}save?community=x&owner=${owner}&dtag=art&folder=art%2F&name=boat.png&sidecar=2&author=Asha&email=someone%40example.org`,
    headers: {},
    body: new Response("{}image").body,
  });

  expect(response.status).toBe(200);
  const [{ url, init } = { url: new URL("x:"), init: {} }] = sent;
  expect(url.pathname).toBe("/buzz-files/save");
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    owner,
    dtag: "art",
    folder: "art/",
    name: "boat.png",
    sidecar: "2",
    author: "Asha",
  });
  expect(url.searchParams.get("email")).toMatch(/^npub1[a-z0-9]+@buzz$/);
  expect(await new Response(init.body as Blob).text()).toBe("{}image");
  const signed = JSON.parse(
    atob((new Headers(init.headers).get("authorization") ?? "").slice(6)),
  );
  expect(signed.pubkey).toBe(owner);
});
