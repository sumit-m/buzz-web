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
const move = () =>
  repoFiles(
    {
      community: {
        origin: "https://community.example",
        socket: "wss://community.example",
      },
      key,
    },
    {
      method: "POST",
      url: `${REPO_ROUTES}announce`,
      headers: {},
      body: new Response(
        JSON.stringify({
          dtag: "art",
          channelId: to,
          tags: [
            ["d", "art"],
            ["name", "Art"],
            ["buzz-channel", from],
          ],
        }),
      ).body,
    },
  );

afterEach(() => {
  published.length = 0;
  vi.unstubAllGlobals();
});

it("binds the repository on the relay's head, then announces it in the new channel", async () => {
  const heads = ["absent-read", "a".repeat(64)];
  const queried: unknown[] = [];
  const auths: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    queried.push(JSON.parse(String(init.body)));
    const header = new Headers(init.headers).get("authorization") ?? "";
    auths.push(JSON.parse(atob(header.replace("Nostr ", ""))).id);
    const head = heads.shift();
    return Response.json({
      governance_head: 1,
      community_id: community,
      head: head === "absent-read" ? null : { id: head },
    });
  });
  refuseFirstBind = true;

  const response = await move();

  expect(response.status).toBe(200);
  const document = `bind:30617:${owner}:art`;
  expect(queried).toEqual([
    [{ governance_head: 1, document }],
    [{ governance_head: 1, document }],
  ]);
  // The read again is signed afresh, or the relay refuses it as a replay.
  expect(new Set(auths).size).toBe(2);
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
  expect(announcement?.kind).toBe(30617);
  expect(announcement?.tags).toContainEqual(["buzz-channel", to]);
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
    repoFiles(
      {
        community: {
          origin: "https://community.example",
          socket: "wss://community.example",
        },
        key,
      },
      {
        method: "POST",
        url: `${REPO_ROUTES}protect`,
        headers: {},
        body: new Response(
          JSON.stringify({ dtag: "art", tags: sent, branch: "main" }),
        ).body,
      },
    );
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
  const answer = await repoFiles(
    {
      community: {
        origin: "https://community.example",
        socket: "wss://community.example",
      },
      key,
    },
    {
      method: "POST",
      url: `${REPO_ROUTES}delete`,
      headers: {},
      body: new Response(JSON.stringify({ dtag: "art", owner: agent })).body,
    },
  );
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
  const response = await repoFiles(
    {
      community: {
        origin: "https://community.example",
        socket: "wss://community.example",
      },
      key,
    },
    {
      method: "POST",
      url: `${REPO_ROUTES}save?community=x&owner=${owner}&dtag=art&folder=art%2F&name=boat.png&sidecar=2&author=Asha&email=someone%40example.org`,
      headers: {},
      body: new Response("{}image").body,
    },
  );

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
