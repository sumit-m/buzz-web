// The folder server's access rules: who reads, who writes, who owns, and that
// a path can't leave its Folder. The relay's membership answer is stubbed;
// files are real, in a temporary root.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

const RELAY = "https://community.example";
const CHANNEL = "11111111-1111-1111-1111-111111111111";
const ELSEWHERE = "22222222-2222-2222-2222-222222222222";
const ALICE = "a".repeat(64);
const BOB = "b".repeat(64);
const GUEST = "c".repeat(64);
const STRANGER = "d".repeat(64);
const MAINTAINER = "e".repeat(64);
const ROLES: Record<string, string | undefined> = {
  [ALICE]: "member",
  [BOB]: "member",
  [GUEST]: "guest",
  [MAINTAINER]: "member",
};
/** Whether CHANNEL was deleted. */
let gone = false;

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
    const [asked] = JSON.parse(String(init?.body));
    const content = JSON.stringify({
      viewer,
      may_create: viewer !== BOB,
      channels: [
        ...(gone ? [] : [{ id: CHANNEL, role, archived: false }]),
        { id: ELSEWHERE, role: "member", archived: false },
      ],
      ...(asked.folders
        ? {
            maintains: viewer === MAINTAINER,
            gone_channels: gone ? [CHANNEL] : [],
          }
        : {}),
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

it("sends a file exactly as long as announced while an agent still writes it", async () => {
  const path = join(root, "srv", "community.example", "data", "growing.bin");
  const first = Buffer.alloc(16 * 1024 * 1024, 1);
  writeFileSync(path, first);
  // Every byte the server puts on the connection, read slowly, so it is
  // still mid-file when the agent appends: any byte past the announced
  // length would be read as the start of the next response.
  const token = Buffer.from(
    JSON.stringify({
      pubkey: ALICE,
      tags: [["u", `${RELAY}/query`]],
      n: signed++,
    }),
  ).toString("base64");
  const socket = connect(Number(new URL(base).port), "127.0.0.1");
  socket.write(
    "GET /buzz-files/folder/blob?folder=data&path=growing.bin HTTP/1.1\r\n" +
      `host: folders.test\r\nauthorization: Nostr ${token}\r\nconnection: close\r\n\r\n`,
  );
  const chunks: Buffer[] = [];
  let appended = false;
  await new Promise<void>((done) => {
    socket.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
      if (appended) return;
      appended = true;
      socket.pause();
      appendFileSync(path, Buffer.alloc(16 * 1024 * 1024, 2));
      setTimeout(() => socket.resume(), 50);
    });
    socket.on("close", () => done());
  });
  const all = Buffer.concat(chunks);
  const head = all.indexOf("\r\n\r\n") + 4;
  const length = Number(
    /content-length: (\d+)/i.exec(all.subarray(0, head).toString())?.[1],
  );
  expect(length).toBe(first.length);
  expect(all.length - head).toBe(length);
  expect(all.subarray(head).equals(first)).toBe(true);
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
    (await as(BOB)("POST", `folders/create?name=mine&channel=${CHANNEL}`))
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

it("lets its creator and who maintains the community move and delete the whole Folder, from inside its channel", async () => {
  const bind = (who: string, channel: string) =>
    as(who)("POST", `folders/bind?folder=data&channel=${channel}`);
  const movable = async (who: string) =>
    (await (await as(who)("GET", "folders")).json()).folders[0].movable;
  expect((await bind(BOB, ELSEWHERE)).status).toBe(403);
  expect(await movable(BOB)).toBeUndefined();
  for (const who of [ALICE, MAINTAINER]) {
    expect(await movable(who)).toBe(true);
    expect((await bind(who, ELSEWHERE)).status).toBe(200);
    expect((await bind(who, CHANNEL)).status).toBe(200);
    ROLES[who] = "guest";
    expect((await bind(who, ELSEWHERE)).status).toBe(403);
    expect(await movable(who)).toBeUndefined();
    ROLES[who] = "member";
  }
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

it("keeps the Folders of a deleted channel for those who may move them", async () => {
  await as(ALICE)("POST", `folders/create?name=left&channel=${CHANNEL}`);
  gone = true;
  const listed = async (who: string, route = "folders?summary=1") =>
    (await (await as(who)("GET", route)).json()).folders;
  expect(await listed(BOB)).toEqual([]);
  expect(await listed(ALICE, "folders")).toEqual([]);
  expect((await as(BOB)("POST", "folders/delete?folder=left")).status).toBe(
    404,
  );
  for (const who of [ALICE, MAINTAINER]) {
    expect(await listed(who)).toMatchObject([
      { name: "left", gone: true, movable: true, writable: false },
    ]);
    expect((await as(who)("GET", "folder/list?folder=left&path=")).status).toBe(
      404,
    );
  }
  expect(
    (
      await as(MAINTAINER)(
        "POST",
        `folders/bind?folder=left&channel=${ELSEWHERE}`,
      )
    ).status,
  ).toBe(200);
  expect((await as(BOB)("GET", "folder/list?folder=left&path=")).status).toBe(
    200,
  );
  gone = false;
  expect((await as(ALICE)("POST", "folders/delete?folder=left")).status).toBe(
    200,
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

it("offers the skills folder to move to, and no other dot folder", async () => {
  await as(ALICE)("POST", `folders/create?name=skilled&channel=${CHANNEL}`);
  for (const path of [".agents/skills/titles/SKILL.md", ".cache/x/a.txt"]) {
    await as(ALICE)(
      "POST",
      "folder/upload?folder=skilled&path=&name=new.md",
      "x",
    );
    await as(ALICE)(
      "POST",
      `folder/move?folder=skilled&from=new.md&to=${path}&create`,
    );
  }
  const { dirs } = await (
    await as(ALICE)("GET", "folder/dirs?folder=skilled")
  ).json();
  expect(dirs).toEqual([".agents", ".agents/skills", ".agents/skills/titles"]);
});

it("moves, renames and deletes a generated image with its details file", async () => {
  const alice = () => as(ALICE);
  const upload = (name: string, body: string) =>
    alice()("POST", `folder/upload?folder=shared&path=&name=${name}`, body);
  const summary = async () =>
    (
      (await (await alice()("GET", "folders?summary=1")).json()) as {
        folders: {
          name: string;
          summary: {
            files: number;
            media: number;
            preview: { path: string }[];
          };
        }[];
      }
    ).folders.find((folder) => folder.name === "shared")?.summary;
  const empty = await summary();
  await upload("fox.png", "png");
  await upload("fox.json", "{}");
  // The list counts the picture, not its details file, and previews it.
  expect(await summary()).toMatchObject({
    files: (empty?.files ?? 0) + 1,
    media: (empty?.media ?? 0) + 1,
    preview: [{ path: "fox.png" }],
  });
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

it("never reads, lists or writes through a folder swapped for a link while it works", async () => {
  const data = join(root, "srv", "community.example", "shared");
  const outside = mkdtempSync(join(tmpdir(), "buzz-outside-"));
  writeFileSync(join(outside, "secret.txt"), "OUTSIDE");
  mkdirSync(join(data, "real"));
  writeFileSync(join(data, "real", "secret.txt"), "inside");
  symlinkSync(join(data, "real", "secret.txt"), join(data, "inner.txt"));
  symlinkSync(outside, join(data, "link"));
  const bob = as(BOB);
  // A link that stays inside the Folder is followed.
  expect(
    await (await bob("GET", "folder/blob?folder=shared&path=inner.txt")).text(),
  ).toBe("inside");
  // `swap` is the real folder, then the link out, over and over; it stops
  // by itself when this test's process is gone or after a minute, so a
  // killed run leaves no loop behind.
  const swapper = spawn(process.execPath, [
    "-e",
    `const { renameSync } = require("node:fs");
     const [dir, real, link] = process.argv.slice(1).map((n) => dir_ + n);
     const parent = process.ppid;
     const until = Date.now() + 60_000;
     const gone = () => { try { process.kill(parent, 0); return false; } catch { return true; } };
     for (let i = 0; ; i++) {
       if (i % 1000 === 0 && (gone() || Date.now() > until)) process.exit();
       try { renameSync(real, dir); renameSync(dir, real); } catch {}
       try { renameSync(link, dir); renameSync(dir, link); } catch {}
     }`.replace("dir_ + n", `${JSON.stringify(`${data}/`)} + n`),
    "swap",
    "real",
    "link",
  ]);
  try {
    const seen = new Set<string>();
    for (let round = 0; round < 60; round++) {
      const answers = await Promise.all(
        Array.from({ length: 10 }, async (_, at) => {
          const asked =
            at % 2
              ? bob("GET", "folder/blob?folder=shared&path=swap/secret.txt")
              : bob("GET", "folder/list?folder=shared&path=swap");
          // A request that meets the folder mid-swap may fail; only what
          // it answers matters.
          return Promise.race([
            asked.then((answer) => answer.text()).catch(() => ""),
            new Promise<string>((done) => setTimeout(() => done(""), 2000)),
          ]);
        }),
      );
      for (const answer of answers) seen.add(answer);
      await Promise.race([
        bob(
          "POST",
          `folder/upload?folder=shared&path=swap&name=up-${round}.txt`,
          "x",
        ).catch(() => {}),
        new Promise((done) => setTimeout(done, 2000)),
      ]);
    }
    expect([...seen].some((answer) => answer.includes("OUTSIDE"))).toBe(false);
    expect(
      [...seen].some(
        (answer) => answer.includes("secret.txt") || answer === "inside",
      ),
    ).toBe(true);
  } finally {
    swapper.kill();
    await new Promise((done) => swapper.once("exit", done));
  }
  expect(readdirSync(outside)).toEqual(["secret.txt"]);
  rmSync(outside, { recursive: true, force: true });
}, 30_000);

it("saves over a file only while it is what was opened, and keeps a script a script", async () => {
  const alice = () => as(ALICE);
  await alice()("POST", `folders/create?name=edited&channel=${CHANNEL}`);
  const save = (query: string, body: string) =>
    alice()("POST", `folder/upload?folder=edited&${query}`, body);
  const hash = (text: string) =>
    createHash("sha256").update(text).digest("hex");
  const folder = join(root, "srv", "community.example", "edited");
  const at = join(folder, "run.sh");
  await save("path=&name=run.sh", "one");
  chmodSync(at, 0o770);

  expect(
    (await save(`path=&name=run.sh&was=${hash("one")}`, "two")).status,
  ).toBe(200);
  expect(readFileSync(at, "utf8")).toBe("two");
  expect(statSync(at).mode & 0o110).toBe(0o110);

  const late = await save(`path=&name=run.sh&was=${hash("one")}`, "three");
  expect(late.status).toBe(409);
  expect(await late.text()).toMatch(/changed since/);
  expect(readFileSync(at, "utf8")).toBe("two");
  const gone = await save(`path=&name=gone.sh&was=${hash("one")}`, "x");
  expect(await gone.text()).toMatch(/changed since/);

  expect((await save("path=docs/new&name=a.md", "a")).status).toBe(404);
  expect((await save("path=docs/new&name=a.md&create", "a")).status).toBe(200);
  expect(readFileSync(join(folder, "docs/new/a.md"), "utf8")).toBe("a");
  expect((await save("path=docs/new&name=a.md&create", "b")).status).toBe(409);
});

it("deletes only what the member saw, a folder with everything in it", async () => {
  const alice = as(ALICE);
  await alice("POST", `folders/create?name=seen&channel=${CHANNEL}`);
  const save = (path: string, name: string, body: string) =>
    alice(
      "POST",
      `folder/upload?folder=seen&path=${path}&name=${name}&replace&create`,
      body,
    );
  const remove = async (path: string, was: string) =>
    (
      await alice(
        "POST",
        `folder/delete?${new URLSearchParams({ folder: "seen", path, was })}`,
      )
    ).status;
  const version = async (path: string) =>
    (await (await alice("GET", `folder/count?folder=seen&path=${path}`)).json())
      .version;
  const listed = async (name: string) => {
    const { entries } = await (
      await alice("GET", "folder/list?folder=seen&path=")
    ).json();
    const found = entries.find(
      (entry: { name: string }) => entry.name === name,
    );
    return `${found.size}@${found.modified}`;
  };

  await save("", "a.txt", "one");
  const seen = await listed("a.txt");
  expect(await version("a.txt")).toBe(seen);
  await save("", "a.txt", "other");
  expect(await remove("a.txt", seen)).toBe(409);
  expect(await remove("a.txt", await listed("a.txt"))).toBe(200);
  expect(await remove("a.txt", seen)).toBe(404);

  await save("box/in", "b.txt", "b");
  const before = await version("box");
  await save("box/in", "c.txt", "c");
  expect(await remove("box", before)).toBe(409);
  const after = await version("box");
  await alice("POST", "folder/mkdir?folder=seen&path=box/empty");
  expect(await remove("box", after)).toBe(409);
  expect(await remove("box", await version("box"))).toBe(200);
});
