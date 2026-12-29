// The web client's own repository routes. The Files page asks here; this
// worker signs a NIP-98 token for each repository involved (it alone holds
// the key) and passes the request to the repository server
// (server/files, next to the relay), which keeps the clones. Nothing of a
// repository is stored in the browser. Each route takes `community` (see
// community.ts); the repository server answers for that community's relay.
//   GET  /api/web/repo/blob?owner&dtag&oid&type   a file's bytes (byte ranges)
//   GET  /api/web/repo/dates?owner&dtag[&ref]     each file's created and last
//                                                 changed time
//   GET  /api/web/repo/snapshot?owner&dtag&ref    the repository at a branch
//                                                 or tag (the default branch
//                                                 reads through the host)
//   GET  /api/web/repo/refs?owner&dtag            its branches and tags
//   GET  /api/web/repo/history?owner&dtag[&path][&ref][&skip]
//                                                 the commits that touched a
//                                                 path, a page at a time
//   GET  /api/web/repo/change?owner&dtag&commit&path[&from][&files]
//                                                 what a commit did to a file,
//                                                 and the file, or every file,
//                                                 as it was then
//   GET  /api/web/repo/search?owner&dtag&commit&q  files with some text, and
//                                                 the lines that have it
//   GET  /api/web/repo/search/lines?owner&dtag&commit&q&path[&path…][&all]
//                                                 those lines in other files,
//                                                 or more of them
//   GET  /api/web/repo/undo?owner&dtag&commit[&ref]
//                                                 what undoing a commit would
//                                                 change
//   POST /api/web/repo/branch {owner, dtag, name[, from]}
//   POST /api/web/repo/branch/delete {owner, dtag, name, commit}
//                                                 starts or deletes a branch
//                                                 as the user; the relay
//                                                 decides whether they may
//   GET  /api/web/repo/watch?owner&dtag           new heads as pushes land
//   GET  /api/web/repo/archive/list?owner&dtag&oid&name   an archive's entries
//   GET  /api/web/repo/archive/entry?owner&dtag&oid&name&entry&type[&download]
//                                                 one of its files
//   GET  /api/web/repo/sqlite?owner&dtag&oid&name&q[&job]
//                                                 what `q` asks of a SQLite
//                                                 database
//   POST /api/web/repo/sqlite/stop?job            gives up on it, or on a
//                                                 Folder's
//   GET  /api/web/repo/capabilities               the archive formats the
//                                                 server opens
//   GET  /api/web/repo/compare?owner&dtag&commit  a review's commit against
//                                                 the branch: its commits,
//                                                 the whole diff, conflicts
//   POST /api/web/repo/merge {owner, dtag, commit, head, method, message, name}
//                                                 merges it into the branch
//                                                 as the user, whose token
//                                                 pushes it; the commit is by
//                                                 `name` and `<npub>@buzz`
//   POST /api/web/repo/save?owner&dtag&folder&name&sidecar&author[&message]
//        body: the sidecar's bytes, then the file's   adds a file and its
//                                                 `.json` sidecar to the
//                                                 branch as the user, whose
//                                                 token pushes it
//   POST /api/web/repo/commit?owner&dtag&plan[&job]
//        body: `plan` bytes of JSON {changes, at, message, name[, ref]
//        [, branch]}, then the changed files'     files changed, added and
//        bytes in turn; or `undo`, a commit, for  removed, or a commit undone,
//        `changes`                                as one commit by the user, on
//                                                 its branch or a new one
//   GET  /api/web/repo/commit/progress?job        the bytes of it the server
//                                                 has taken
//   POST /api/web/repo/commit/cancel?job          stops it before it is made
//   POST /api/web/repo/delete {dtag[, owner]}     deletes one of the user's
//                                                 repositories, or one of
//                                                 `owner`, an agent the relay
//                                                 has them as the owner of
//                                                 (kind 5 naming its
//                                                 announcement; the relay
//                                                 erases the rest). Upstream's
//                                                 broker signs no such kind 5.
//   POST /api/web/repo/protect {dtag, tags}       swaps the rule that kept
//                                                 every branch of one of the
//                                                 user's repositories from
//                                                 being deleted for the one
//                                                 new repositories get
//   POST /api/web/repo/item {kind, content, tags}  a task (1621), a review
//                                                 (1618), its status
//                                                 (1630–1633) or a comment (a
//                                                 kind 1 note rooted on a task
//                                                 or review, as 0.X wrote
//                                                 them), as the user
//   POST /api/web/repo/announce {dtag, channelId, name?, tags?}
//                                                 announces one of the user's
//                                                 repositories (kind 30617)
//                                                 for channelId: a new one
//                                                 with name, or moves one by
//                                                 its current tags. Its
//                                                 members then have access.
//                                                 A move is a governed bind
//                                                 (kind 9060) first: the relay
//                                                 refuses a re-announcement
//                                                 naming another channel.
import { bytesToHex } from "@noble/hashes/utils.js";
import { finalizeEvent, getPublicKey, nip19 } from "nostr-tools";
import { entityDtag, entityHex } from "../../src/features/repos/routes.ts";
import type { BrokerRequest, BrokerResponse } from "./bridge.ts";
import type { Community } from "./community.ts";
import { publishSigned, watchRepository } from "./relay-socket.ts";
import { repositoryToken, repositoryUrl } from "./replacements/project-git.ts";

export const REPO_ROUTES = "/api/web/repo/";

type Context = { community: Community; key: Uint8Array };

const json = (status: number, value: unknown): BrokerResponse => ({
  status,
  statusText: "",
  headers: [
    ["content-type", "application/json"],
    ["cache-control", "no-store"],
  ],
  body: new Response(JSON.stringify(value)).body,
});

function coordinate(owner: unknown, dtag: unknown) {
  if (
    typeof owner !== "string" ||
    !entityHex.test(owner) ||
    typeof dtag !== "string" ||
    !entityDtag(dtag)
  )
    throw Object.assign(new Error("Invalid repository"), { status: 400 });
  return { owner: owner.toLowerCase(), dtag };
}

const token = ({ community, key }: Context, owner: string, dtag: string) =>
  repositoryToken(repositoryUrl(community.origin, owner, dtag), key);

/** The server's answer, passed on with the headers the page needs. */
function passOn(response: Response): BrokerResponse {
  const keep = [
    "content-type",
    "content-length",
    "content-range",
    "content-disposition",
    "accept-ranges",
    "cache-control",
    "x-content-type-options",
  ];
  return {
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers].filter(([name]) => keep.includes(name)),
    body: response.body,
  };
}

async function read(
  context: Context,
  request: BrokerRequest,
  route:
    | "blob"
    | "dates"
    | "compare"
    | "snapshot"
    | "refs"
    | "history"
    | "change"
    | "undo"
    | "search"
    | "search/lines"
    | "archive/list"
    | "archive/entry"
    | "sqlite",
) {
  const query = new URL(request.url, "https://web.invalid").searchParams;
  query.delete("community");
  const { owner, dtag } = coordinate(query.get("owner"), query.get("dtag"));
  const range = Object.entries(request.headers).find(
    ([name]) => name.toLowerCase() === "range",
  )?.[1];
  return passOn(
    await fetch(`${context.community.origin}/buzz-files/${route}?${query}`, {
      headers: {
        Authorization: `Nostr ${token(context, owner, dtag)}`,
        ...(range ? { Range: range } : {}),
      },
      redirect: "error",
    }),
  );
}

/** How far a commit's upload is, its Cancel, or a database query's Stop (a
 * Folder's too); its id is the secret. */
async function job(
  context: Context,
  request: BrokerRequest,
  route: "commit/progress" | "commit/cancel" | "sqlite/stop",
) {
  const id =
    new URL(request.url, "https://web.invalid").searchParams.get("job") ?? "";
  return passOn(
    await fetch(
      `${context.community.origin}/buzz-files/${route}?${new URLSearchParams({ job: id })}`,
      { method: request.method, redirect: "error" },
    ),
  );
}

/** The server's archive formats; asked without a token. */
async function capabilities(context: Context) {
  return passOn(
    await fetch(`${context.community.origin}/buzz-files/capabilities`, {
      redirect: "error",
    }),
  );
}

function watch(context: Context, request: BrokerRequest): BrokerResponse {
  const query = new URL(request.url, "https://web.invalid").searchParams;
  const { dtag } = coordinate(query.get("owner"), query.get("dtag"));
  return {
    status: 200,
    statusText: "",
    headers: [
      ["content-type", "text/plain; charset=utf-8"],
      ["cache-control", "no-store"],
    ],
    body: watchRepository(context.community.socket, dtag),
  };
}

async function remove(context: Context, request: BrokerRequest) {
  let dtag: unknown;
  let owner: unknown;
  try {
    ({ dtag, owner } = await new Response(request.body).json());
  } catch {
    return json(400, { error: "Invalid request" });
  }
  const repository = coordinate(owner ?? getPublicKey(context.key), dtag);
  try {
    const id = await publishSigned(context.community.socket, {
      kind: 5,
      created_at: Math.floor(Date.now() / 1000),
      content: "",
      tags: [
        ["a", `30617:${repository.owner}:${repository.dtag}`],
        ["k", "30617"],
      ],
    });
    return json(200, { id });
  } catch (error) {
    return json(409, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

const CHANNEL =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isTags = (value: unknown): value is string[][] =>
  Array.isArray(value) &&
  value.length <= 100 &&
  value.every(
    (tag) =>
      Array.isArray(tag) &&
      tag.length > 0 &&
      tag.every((part) => typeof part === "string" && part.length <= 4096),
  );

const EVERY_BRANCH = "refs/heads/**";
/** What repositories were announced with before: no branch could be
 * deleted by anyone. */
const LOCKED = ["buzz-protect", EVERY_BRANCH, "no-force-push", "no-delete"];
/** Members push; no one rewrites a branch or deletes the default one. Any
 * other branch falls to the relay's own rule for a delete: channel admins. */
const protection = (branch: string) => [
  ["buzz-protect", EVERY_BRANCH, "no-force-push"],
  ["buzz-protect", `refs/heads/${branch}`, "no-delete"],
];
const sameTag = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((part, index) => part === b[index]);

/** The announcement's tags with `channelId` its only binding, where the first
 * was (the relay reads only the first). A new one is protected by
 * `protection` for `main`, the branch the relay starts a repository on. */
function announcementTags(
  dtag: string,
  channelId: string,
  name: unknown,
  tags: unknown,
) {
  const binding = ["buzz-channel", channelId];
  if (tags === undefined) {
    if (typeof name !== "string" || !name.trim() || name.length > 100)
      throw Object.assign(new Error("Invalid name"), { status: 400 });
    return [["d", dtag], ["name", name.trim()], binding, ...protection("main")];
  }
  if (
    !isTags(tags) ||
    tags.filter((tag) => tag[0] === "d").length !== 1 ||
    tags.find((tag) => tag[0] === "d")?.[1] !== dtag
  )
    throw Object.assign(new Error("Invalid announcement"), { status: 400 });
  const at = tags.findIndex((tag) => tag[0] === "buzz-channel");
  const rest = tags.filter((tag) => tag[0] !== "buzz-channel");
  rest.splice(at < 0 ? rest.length : at, 0, binding);
  return rest;
}

/** The relay's current head of governance document `document`, and the
 * community it answers for (a governance command must name it). */
async function governanceHead(context: Context, document: string) {
  const url = `${context.community.origin}/query`;
  const body = JSON.stringify([{ governance_head: 1, document }]);
  const payload = bytesToHex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)),
    ),
  );
  const auth = finalizeEvent(
    {
      kind: 27235,
      created_at: Math.floor(Date.now() / 1000),
      content: "",
      // A retry within the same second would otherwise sign the same
      // event, which the relay refuses as a replay.
      tags: [
        ["u", url],
        ["method", "POST"],
        ["payload", payload],
        ["nonce", bytesToHex(crypto.getRandomValues(new Uint8Array(8)))],
      ],
    },
    context.key,
  );
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Nostr ${btoa(JSON.stringify(auth))}`,
      "content-type": "application/json",
    },
    body,
  });
  if (!response.ok)
    throw Object.assign(
      new Error(`The relay refused the binding read (${response.status})`),
      { status: 409 },
    );
  const answer = (await response.json()) as {
    community_id?: unknown;
    head?: { id?: unknown } | null;
  };
  if (typeof answer.community_id !== "string")
    throw Object.assign(new Error("Unexpected binding read"), { status: 502 });
  return {
    community: answer.community_id,
    prev: typeof answer.head?.id === "string" ? answer.head.id : "absent",
  };
}

/** Moves the user's repository `dtag` to `channelId` with a governed bind,
 * read again once if another change took the head first. */
async function bind(context: Context, dtag: string, channelId: string) {
  const document = `bind:30617:${getPublicKey(context.key)}:${dtag}`;
  for (let attempt = 0; ; attempt++) {
    const { community, prev } = await governanceHead(context, document);
    try {
      await publishSigned(context.community.socket, {
        kind: 9060,
        created_at: Math.floor(Date.now() / 1000),
        content: JSON.stringify({
          version: 1,
          body: { type: "bind", channel: channelId },
        }),
        tags: [
          ["community", community],
          ["d", document],
          ["prev", prev],
        ],
      });
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (attempt > 0 || !message.startsWith("conflict:")) throw error;
    }
  }
}

async function announce(context: Context, request: BrokerRequest) {
  let body: Record<string, unknown>;
  try {
    body = await new Response(request.body).json();
  } catch {
    return json(400, { error: "Invalid request" });
  }
  const { dtag } = coordinate(getPublicKey(context.key), body.dtag);
  if (typeof body.channelId !== "string" || !CHANNEL.test(body.channelId))
    return json(400, { error: "Invalid channel" });
  if (body.tags === undefined && dtag.toLowerCase().endsWith(".git"))
    return json(400, { error: "A name cannot end in .git." });
  const tags = announcementTags(dtag, body.channelId, body.name, body.tags);
  try {
    if (body.tags !== undefined) await bind(context, dtag, body.channelId);
    const id = await publishSigned(context.community.socket, {
      kind: 30617,
      created_at: Math.floor(Date.now() / 1000),
      content: "",
      tags,
    });
    return json(200, { id });
  } catch (error) {
    return json(409, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

const BRANCH_NAME = /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/;

/** Re-announces the user's repository `dtag` with `protection` in place of
 * the rule that locked every branch; every other tag stays as it was. */
async function protect(context: Context, request: BrokerRequest) {
  let body: Record<string, unknown>;
  try {
    body = await new Response(request.body).json();
  } catch {
    return json(400, { error: "Invalid request" });
  }
  const { dtag } = coordinate(getPublicKey(context.key), body.dtag);
  const { tags, branch } = body;
  if (
    !isTags(tags) ||
    tags.filter((tag) => tag[0] === "d").length !== 1 ||
    tags.find((tag) => tag[0] === "d")?.[1] !== dtag ||
    typeof branch !== "string" ||
    branch.length > 200 ||
    !BRANCH_NAME.test(branch)
  )
    return json(400, { error: "Invalid announcement" });
  const at = tags.findIndex((tag) => sameTag(tag, LOCKED));
  if (at < 0) return json(409, { error: "The rule has already changed." });
  const next = tags.filter((tag) => !sameTag(tag, LOCKED));
  next.splice(at, 0, ...protection(branch));
  try {
    const id = await publishSigned(context.community.socket, {
      kind: 30617,
      created_at: Math.floor(Date.now() / 1000),
      content: "",
      tags: next,
    });
    return json(200, { id });
  } catch (error) {
    return json(409, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

const ITEM_KINDS = new Set([1621, 1618, 1, 1630, 1631, 1632, 1633]);
const REPO_ADDRESS = /^30617:[0-9a-f]{64}:[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,63}$/;
const EVENT_ID = /^[0-9a-f]{64}$/;

const COMMIT = /^[0-9a-f]{40,64}$/;

/** A task, a review, a status or a comment, signed as the user; the relay
 * checks who may set a status. Each must name what it belongs to, and a
 * review the commit it proposes. */
async function item(context: Context, request: BrokerRequest) {
  let body: Record<string, unknown>;
  try {
    body = await new Response(request.body).json();
  } catch {
    return json(400, { error: "Invalid request" });
  }
  const { kind, content, tags } = body;
  if (
    typeof kind !== "number" ||
    !ITEM_KINDS.has(kind) ||
    typeof content !== "string" ||
    content.length > 64 * 1024 ||
    !isTags(tags)
  )
    return json(400, { error: "Invalid item" });
  const names = (name: string) => tags.filter((tag) => tag[0] === name);
  const anchored =
    names("a").some((tag) => REPO_ADDRESS.test(tag[1] ?? "")) &&
    (kind === 1621 ||
      (kind === 1618 && names("c").some((tag) => COMMIT.test(tag[1] ?? ""))) ||
      names("e").some(
        (tag) => EVENT_ID.test(tag[1] ?? "") && tag[3] === "root",
      ));
  if (!anchored) return json(400, { error: "The item names no repository" });
  try {
    const id = await publishSigned(context.community.socket, {
      kind,
      created_at: Math.floor(Date.now() / 1000),
      content,
      tags,
    });
    return json(200, { id });
  } catch (error) {
    return json(409, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** A write the repository server makes as the user: `fields` of the
 * request's body, passed on with their token. */
async function write(
  context: Context,
  request: BrokerRequest,
  route: "merge" | "branch" | "branch/delete",
  fields: readonly string[],
  extra: Record<string, string> = {},
) {
  let body: Record<string, unknown>;
  try {
    body = await new Response(request.body).json();
  } catch {
    return json(400, { error: "Invalid request" });
  }
  const { owner, dtag } = coordinate(body.owner, body.dtag);
  return passOn(
    await fetch(`${context.community.origin}/buzz-files/${route}`, {
      method: "POST",
      headers: {
        Authorization: `Nostr ${token(context, owner, dtag)}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        owner,
        dtag,
        ...Object.fromEntries(fields.map((name) => [name, body[name]])),
        ...extra,
      }),
      redirect: "error",
    }),
  );
}

/** A review merged into its repository's branch, by the user. */
const merge = (context: Context, request: BrokerRequest) =>
  write(
    context,
    request,
    "merge",
    ["commit", "head", "method", "message", "name"],
    { email: `${nip19.npubEncode(getPublicKey(context.key))}@buzz` },
  );

/** A write whose body goes on as it came, with the `params` the page gave;
 * the commit it makes is by `<npub>@buzz`. */
async function sendBytes(
  context: Context,
  request: BrokerRequest,
  route: "save" | "commit",
  params: readonly string[],
) {
  const asked = new URLSearchParams(request.url.split("?")[1] ?? "");
  const { owner, dtag } = coordinate(asked.get("owner"), asked.get("dtag"));
  const query = new URLSearchParams({
    owner,
    dtag,
    email: `${nip19.npubEncode(getPublicKey(context.key))}@buzz`,
  });
  for (const name of params) {
    const value = asked.get(name);
    if (value !== null) query.set(name, value);
  }
  return passOn(
    await fetch(`${context.community.origin}/buzz-files/${route}?${query}`, {
      method: "POST",
      headers: {
        Authorization: `Nostr ${token(context, owner, dtag)}`,
        "content-type": "application/octet-stream",
      },
      body: await new Response(request.body).blob(),
      redirect: "error",
    }),
  );
}

/** Answers a /api/web/repo/ request. */
export async function repoFiles(
  context: Context,
  request: BrokerRequest,
): Promise<BrokerResponse> {
  const path = request.url.split("?")[0];
  try {
    if (path === `${REPO_ROUTES}blob` && request.method === "GET")
      return await read(context, request, "blob");
    if (path === `${REPO_ROUTES}dates` && request.method === "GET")
      return await read(context, request, "dates");
    if (path === `${REPO_ROUTES}compare` && request.method === "GET")
      return await read(context, request, "compare");
    if (path === `${REPO_ROUTES}snapshot` && request.method === "GET")
      return await read(context, request, "snapshot");
    if (path === `${REPO_ROUTES}refs` && request.method === "GET")
      return await read(context, request, "refs");
    if (path === `${REPO_ROUTES}history` && request.method === "GET")
      return await read(context, request, "history");
    if (path === `${REPO_ROUTES}change` && request.method === "GET")
      return await read(context, request, "change");
    if (path === `${REPO_ROUTES}search` && request.method === "GET")
      return await read(context, request, "search");
    if (path === `${REPO_ROUTES}search/lines` && request.method === "GET")
      return await read(context, request, "search/lines");
    if (path === `${REPO_ROUTES}undo` && request.method === "GET")
      return await read(context, request, "undo");
    if (path === `${REPO_ROUTES}merge` && request.method === "POST")
      return await merge(context, request);
    if (path === `${REPO_ROUTES}branch` && request.method === "POST")
      return await write(context, request, "branch", ["name", "from"]);
    if (path === `${REPO_ROUTES}branch/delete` && request.method === "POST")
      return await write(context, request, "branch/delete", ["name", "commit"]);
    if (path === `${REPO_ROUTES}save` && request.method === "POST")
      return await sendBytes(context, request, "save", [
        "folder",
        "name",
        "sidecar",
        "author",
        "message",
      ]);
    if (path === `${REPO_ROUTES}commit` && request.method === "POST")
      return await sendBytes(context, request, "commit", ["plan", "job"]);
    if (path === `${REPO_ROUTES}commit/progress` && request.method === "GET")
      return await job(context, request, "commit/progress");
    if (path === `${REPO_ROUTES}commit/cancel` && request.method === "POST")
      return await job(context, request, "commit/cancel");
    if (path === `${REPO_ROUTES}protect` && request.method === "POST")
      return await protect(context, request);
    if (path === `${REPO_ROUTES}archive/list` && request.method === "GET")
      return await read(context, request, "archive/list");
    if (path === `${REPO_ROUTES}archive/entry` && request.method === "GET")
      return await read(context, request, "archive/entry");
    if (path === `${REPO_ROUTES}sqlite` && request.method === "GET")
      return await read(context, request, "sqlite");
    if (path === `${REPO_ROUTES}sqlite/stop` && request.method === "POST")
      return await job(context, request, "sqlite/stop");
    if (path === `${REPO_ROUTES}capabilities` && request.method === "GET")
      return await capabilities(context);
    if (path === `${REPO_ROUTES}watch` && request.method === "GET")
      return watch(context, request);
    if (path === `${REPO_ROUTES}item` && request.method === "POST")
      return await item(context, request);
    if (path === `${REPO_ROUTES}announce` && request.method === "POST")
      return await announce(context, request);
    if (path === `${REPO_ROUTES}delete` && request.method === "POST")
      return await remove(context, request);
    return json(404, { error: "Unknown repository route" });
  } catch (error) {
    const status = (error as { status?: number }).status;
    console.warn(`${request.method} ${path} failed:`, error);
    return json(status ?? 502, {
      error: status
        ? (error as Error).message
        : "Unable to reach the repository server.",
    });
  }
}
