// The folder server's access rules: who reads, who writes, who owns, and that
// a path can't leave its Folder. The relay's membership answer is stubbed;
// files are real, in a temporary root.
import {
  existsSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

const RELAY = "https://community.example";
const CHANNEL = "11111111-1111-1111-1111-111111111111";
const ALICE = "a".repeat(64);
const BOB = "b".repeat(64);
const GUEST = "c".repeat(64);
const STRANGER = "d".repeat(64);
const ROLES: Record<string, string | undefined> = {
  [ALICE]: "member",
  [BOB]: "member",
  [GUEST]: "guest",
};

const root = mkdtempSync(join(tmpdir(), "buzz-folders-"));
process.env.BUZZ_FOLDERS = join(root, "folders.json");
process.env.BUZZ_FOLDERS_ROOT = join(root, "srv");
const { folders } = await import("./folders");

const realFetch = globalThis.fetch;
const used = new Set<string>();
let server: Server;
let base = "";

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (!String(url).startsWith(RELAY)) return realFetch(url, init);
    const token = String(new Headers(init?.headers).get("authorization"));
    // As the relay, a token is taken once.
    if (used.has(token)) return new Response("{}", { status: 401 });
    used.add(token);
    const viewer = JSON.parse(
      Buffer.from(token.replace("Nostr ", ""), "base64").toString(),
    ).pubkey as string;
    const role = ROLES[viewer];
    if (!role) return new Response("{}", { status: 403 });
    const content = JSON.stringify({
      viewer,
      channels: [{ id: CHANNEL, role, archived: false }],
    });
    return Response.json({ event: { kind: 39008, content } });
  });
  server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://folders.test");
    try {
      if (
        !(await folders(
          `${request.method} ${url.pathname}`,
          RELAY,
          url.searchParams,
          request,
          response,
        ))
      )
        response.writeHead(404).end();
    } catch (error) {
      const status = (error as { status?: number }).status ?? 500;
      response.writeHead(status).end((error as Error).message);
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});

afterAll(() => {
  server.close();
  vi.unstubAllGlobals();
  rmSync(root, { recursive: true, force: true });
});

let signed = 0;
/** A request as `viewer`, each with a token of its own. */
function as(viewer: string) {
  const token = Buffer.from(
    JSON.stringify({
      pubkey: viewer,
      tags: [["u", `${RELAY}/query`]],
      n: signed++,
    }),
  ).toString("base64");
  return (method: "GET" | "POST", route: string, body?: string) =>
    realFetch(`${base}/buzz-files/${route}`, {
      method,
      headers: { authorization: `Nostr ${token}` },
      ...(body === undefined ? {} : { body }),
    });
}

it("lets a member make a Folder they own, and its channel's members use it", async () => {
  const made = await as(ALICE)(
    "POST",
    `folders/create?name=data&channel=${CHANNEL}`,
  );
  expect(made.status).toBe(200);
  expect(await made.json()).toMatchObject({ name: "data", owner: ALICE });

  const listed = await (await as(BOB)("GET", "folders")).json();
  expect(listed.folders).toEqual([
    { name: "data", channel: CHANNEL, owner: ALICE, writable: true },
  ]);
  expect(
    (await as(BOB)("POST", "folder/upload?folder=data&path=&name=a.txt", "hi"))
      .status,
  ).toBe(200);
  const read = await as(ALICE)("GET", "folder/blob?folder=data&path=a.txt");
  expect(await read.text()).toBe("hi");
  for (const [asked, served] of [
    ["text/plain", "text/plain"],
    ["text/html", "application/octet-stream"],
    ["image/x%2Bxml", "application/octet-stream"],
  ])
    expect(
      (
        await as(ALICE)(
          "GET",
          `folder/blob?folder=data&path=a.txt&type=${asked}`,
        )
      ).headers.get("content-type"),
    ).toBe(served);
});

it("lets a guest read but not change a Folder, and keeps strangers out", async () => {
  expect((await as(GUEST)("GET", "folder/list?folder=data&path=")).status).toBe(
    200,
  );
  expect(
    (await as(GUEST)("POST", "folder/upload?folder=data&path=&name=b.txt", "x"))
      .status,
  ).toBe(403);
  expect(
    (await as(GUEST)("POST", `folders/create?name=mine&channel=${CHANNEL}`))
      .status,
  ).toBe(403);
  expect((await as(STRANGER)("GET", "folders")).status).toBe(403);
});

it("refuses paths that leave the Folder", async () => {
  symlinkSync("/etc", join(root, "srv", "community.example", "data", "out"));
  expect(
    (await as(BOB)("GET", "folder/list?folder=data&path=../..")).status,
  ).toBe(400);
  expect(
    (await as(BOB)("GET", "folder/blob?folder=data&path=out/passwd")).status,
  ).toBe(404);
  expect(
    (await as(BOB)("POST", "folder/move?folder=data&from=a.txt&to=../a.txt"))
      .status,
  ).toBe(400);
});

it("lets only the owner rebind or delete the whole Folder", async () => {
  expect(
    (await as(BOB)("POST", `folders/bind?folder=data&channel=${CHANNEL}`))
      .status,
  ).toBe(403);
  expect((await as(BOB)("POST", "folders/delete?folder=data")).status).toBe(
    403,
  );
  expect((await as(ALICE)("POST", "folders/delete?folder=data")).status).toBe(
    200,
  );
  expect((await (await as(BOB)("GET", "folders")).json()).folders).toEqual([]);
  expect((await as(BOB)("GET", "folder/list?folder=data&path=")).status).toBe(
    404,
  );
});

it("answers requests sent together with one token", async () => {
  await as(ALICE)("POST", `folders/create?name=shared&channel=${CHANNEL}`);
  const bob = as(BOB);
  const answers = await Promise.all([
    bob("GET", "folders"),
    bob("GET", "folder/list?folder=shared&path="),
    bob("GET", "folder/dirs?folder=shared"),
  ]);
  expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200]);
});

it("moves, renames and deletes a generated image with its details file", async () => {
  const alice = () => as(ALICE);
  const upload = (name: string, body: string) =>
    alice()("POST", `folder/upload?folder=shared&path=&name=${name}`, body);
  await upload("fox.png", "png");
  await upload("fox.json", "{}");
  const names = async (path: string) =>
    (
      (await (
        await alice()("GET", `folder/list?folder=shared&path=${path}`)
      ).json()) as { entries: { name: string }[] }
    ).entries
      .map((entry) => entry.name)
      .sort();

  expect(
    (
      await alice()(
        "POST",
        "folder/move?folder=shared&from=fox.png&to=art/fox.png&create",
      )
    ).status,
  ).toBe(200);
  expect(await names("art")).toEqual(["fox.json", "fox.png"]);
  expect(await names("")).toEqual(["art"]);

  await alice()(
    "POST",
    "folder/move?folder=shared&from=art/fox.png&to=art/cat.png",
  );
  expect(await names("art")).toEqual(["cat.json", "cat.png"]);

  await alice()("POST", "folder/delete?folder=shared&path=art/cat.png");
  expect(await names("art")).toEqual([]);
});

it("deletes a link, not the file it points to", async () => {
  const shared = join(root, "srv", "community.example", "shared");
  await as(ALICE)(
    "POST",
    "folder/upload?folder=shared&path=&name=keep.txt",
    "x",
  );
  symlinkSync(join(shared, "keep.txt"), join(shared, "link.txt"));
  expect(
    (await as(ALICE)("POST", "folder/delete?folder=shared&path=link.txt"))
      .status,
  ).toBe(200);
  expect(existsSync(join(shared, "keep.txt"))).toBe(true);
  expect(existsSync(join(shared, "link.txt"))).toBe(false);
});

it("clears an upload left by a killed server, and an unreadable archive leaves no folder", async () => {
  const shared = join(root, "srv", "community.example", "shared");
  const stale = join(shared, ".buzz-upload-stale");
  const fresh = join(shared, ".buzz-upload-fresh");
  writeFileSync(stale, "x");
  writeFileSync(fresh, "x");
  const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  utimesSync(stale, old, old);
  await as(ALICE)("GET", "folder/list?folder=shared&path=");
  await vi.waitFor(() => expect(existsSync(stale)).toBe(false));
  expect(existsSync(fresh)).toBe(true);

  await as(ALICE)(
    "POST",
    "folder/upload?folder=shared&path=&name=broken.zip",
    "not an archive",
  );
  const extract = await as(ALICE)(
    "POST",
    "folder/archive/extract?folder=shared&path=broken.zip&to=new&job=job-broken-1",
  );
  await extract.text();
  expect(existsSync(join(shared, "broken"))).toBe(false);
});
