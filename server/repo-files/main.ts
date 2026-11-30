// The web client's repository reads and writes, run on the server next to
// the relay so no browser keeps a copy of a repository.
//
// Started by systemd on the first request (socket activation) and gone after
// IDLE minutes without one, taking its clones with it. Clones are bare and
// shallow (101 commits, as upstream's reader), kept in a cache folder while in
// use: at most MAX_CLONES, each removed IDLE minutes after its last request,
// and all of them at start and exit.
//
// Access stays the relay's decision: every request carries the user's NIP-98
// token for that repository, which this process hands to the relay with each
// git call. A cached clone is served only for a token the relay has accepted
// in the last TOKEN_MS (checked with a cheap `ls-remote`, which also shows a
// push). The process holds no key and signs nothing.
//
//   GET  /repo-files/snapshot?owner&dtag[&commit][&path]  upstream's snapshot
//   GET  /repo-files/blob?owner&dtag&oid&type             a file's bytes
//   GET  /repo-files/dates?owner&dtag                     each file's dates
//                                                         and last commit
//   POST /repo-files/commit  multipart: plan, tokens, files  one commit, pushed
//   GET  /repo-files/health
//   /repo-files/folders, /repo-files/folder/…  Folders (folders.ts): shared,
//                            unversioned directories bound to a channel
//
// One process serves every community on this server. The request's Host
// picks the relay, from BUZZ_RELAY_URLS (comma-separated origins; or
// BUZZ_RELAY_URL for one); any other host is refused. Pages of those
// communities may call across them (a page switches community in place), so
// their origins get CORS.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { readGitSnapshot } from "../../browser-host/project-git.mjs";
import { folders } from "./folders";
import { byteRange } from "./range";
import { parseGitRead } from "../../src/features/repos/git.ts";
import {
  entityDtag,
  entityHex,
  gitHash,
} from "../../src/features/repos/routes.ts";

const env = process.env;
const RELAY_LIST = (env.BUZZ_RELAY_URLS ?? env.BUZZ_RELAY_URL ?? "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);
const ROOT =
  env.BUZZ_REPO_FILES_DIR ?? join(homedir(), ".cache", "buzz-repo-files");
const IDLE_MS = Number(env.BUZZ_REPO_FILES_IDLE_MINUTES ?? 120) * 60_000;
const MAX_CLONES = Number(env.BUZZ_REPO_FILES_MAX_CLONES ?? 8);
const TOKEN_MS = 50_000;
const MAX_BYTES = 1024 * 1024 * 1024;
const TYPES =
  /^(image|video|audio)\/[\w.+-]+$|^(application\/json|text\/plain|application\/octet-stream)$/;

if (
  !RELAY_LIST.length ||
  RELAY_LIST.some((origin) => !/^https?:\/\/[^/]+$/.test(origin))
) {
  console.error(
    "repo-files: set BUZZ_RELAY_URLS (or BUZZ_RELAY_URL) to the relays' origins",
  );
  process.exit(2);
}
/** Each relay by the Host its requests arrive with. */
const RELAYS = new Map(
  RELAY_LIST.map((origin) => [new URL(origin).host, origin]),
);
const ORIGINS = new Set(RELAYS.values());

const failure = (message: string, status: number) =>
  Object.assign(new Error(message), { status });

type Clone = {
  url: string;
  dir: string;
  queue: Promise<unknown>;
  /** The remote branch head this clone last fetched, null for an empty repo. */
  head: string | null | undefined;
  branch: string;
  used: number;
  /** Tokens the relay accepted for this repository, by when. */
  tokens: Map<string, number>;
};

const clones = new Map<string, Clone>();
let inFlight = 0;
let lastRequest = Date.now();

function gitEnv(token: string | undefined) {
  const settings: Record<string, string> = {
    "http.followRedirects": "false",
    "credential.helper": "",
    "core.hooksPath": "/dev/null",
    "protocol.allow": "never",
    "protocol.http.allow": "always",
    "protocol.https.allow": "always",
    "fetch.fsckObjects": "true",
    "transfer.fsckObjects": "true",
    "core.quotePath": "false",
    ...(token ? { "http.extraHeader": `Authorization: Nostr ${token}` } : {}),
  };
  const result: NodeJS.ProcessEnv = Object.fromEntries(
    Object.entries(env).filter(([name]) => !name.startsWith("GIT_")),
  );
  // Our own CA for a local relay (`tls internal`), when the host names one.
  if (env.BUZZ_REPO_FILES_CA) result.GIT_SSL_CAINFO = env.BUZZ_REPO_FILES_CA;
  Object.assign(result, {
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_COUNT: String(Object.keys(settings).length),
  });
  Object.entries(settings).forEach(([name, value], index) => {
    result[`GIT_CONFIG_KEY_${index}`] = name;
    result[`GIT_CONFIG_VALUE_${index}`] = value;
  });
  return result;
}

function git(
  dir: string,
  args: string[],
  {
    token,
    input,
    extraEnv,
  }: { token?: string; input?: Uint8Array; extraEnv?: NodeJS.ProcessEnv } = {},
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "git",
      args,
      {
        cwd: dir,
        env: { ...gitEnv(token), ...extraEnv },
        maxBuffer: MAX_BYTES,
        encoding: "buffer",
      },
      (error, stdout, stderr) => {
        // Never return argv or stderr to a client: they can carry the token.
        if (error) {
          const detail = stderr
            .toString("utf8")
            .replace(/Nostr \S+/g, "Nostr …");
          reject(
            Object.assign(failure("Repository command failed", 502), {
              detail,
            }),
          );
        } else resolve(stdout);
      },
    );
    if (input) child.stdin?.end(input);
  });
}

/** The repository a token was signed for, checked before the relay sees it. */
function tokenFor(header: string | undefined, url: string) {
  const token = header?.match(/^Nostr ([A-Za-z0-9+/=]+)$/)?.[1];
  if (!token) throw failure("Sign-in required", 401);
  let event: { tags?: string[][]; created_at?: number };
  try {
    event = JSON.parse(Buffer.from(token, "base64").toString("utf8"));
  } catch {
    throw failure("Sign-in required", 401);
  }
  if (event.tags?.find(([name]) => name === "u")?.[1] !== url)
    throw failure("The sign-in is for another repository", 403);
  return token;
}

function coordinate(owner: unknown, dtag: unknown) {
  if (
    typeof owner !== "string" ||
    !entityHex.test(owner) ||
    typeof dtag !== "string" ||
    !entityDtag(dtag)
  )
    throw failure("Invalid repository", 400);
  return { owner: owner.toLowerCase(), dtag };
}

/** The relay a request is for, by its Host. */
function relayFor(request: IncomingMessage) {
  const relay = RELAYS.get((request.headers.host ?? "").toLowerCase());
  if (!relay) throw failure("Unknown community", 404);
  return relay;
}

function clone(relay: string, owner: string, dtag: string): Clone {
  const url = `${relay}/git/${owner}/${dtag}.git`;
  let entry = clones.get(url);
  if (!entry) {
    entry = {
      url,
      dir: join(
        ROOT,
        `${new URL(relay).host.replace(/[^\w.-]/g, "_")}-${owner}-${dtag}`,
      ),
      queue: Promise.resolve(),
      head: undefined,
      branch: "main",
      used: Date.now(),
      tokens: new Map(),
    };
    clones.set(url, entry);
    void evictBeyondLimit();
  }
  entry.used = Date.now();
  return entry;
}

/** Runs `use` once the clone's earlier work is done, one at a time. */
function exclusive<T>(entry: Clone, use: () => Promise<T>): Promise<T> {
  const run = entry.queue.then(use);
  entry.queue = run.catch(() => {});
  return run;
}

const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );

/** Checks the token with the relay (and so the user's access) unless it was
 * accepted moments ago, and fetches what's new when the branch moved. A
 * `latest` read always asks the relay for the branch head (one cheap request
 * on the same host), so a read right after a push sees it; a file read, by
 * blob id, needs no such check. */
async function ready(entry: Clone, token: string, latest: boolean) {
  const accepted = entry.tokens.get(token);
  const fresh = accepted !== undefined && Date.now() - accepted < TOKEN_MS;
  const cloned = entry.head !== undefined && (await exists(entry.dir));
  if (fresh && cloned && !latest) return;
  await mkdir(ROOT, { recursive: true });
  const refs = (
    await git(ROOT, ["ls-remote", "--symref", "--", entry.url], { token })
  ).toString("utf8");
  entry.tokens.set(token, Date.now());
  for (const [key, at] of entry.tokens)
    if (Date.now() - at > TOKEN_MS) entry.tokens.delete(key);
  if (!refs.trim()) {
    entry.head = null;
    return;
  }
  const branch = refs.match(/^ref: refs\/heads\/(\S+)\tHEAD$/m)?.[1];
  const remote = refs.match(/^([0-9a-f]{40,64})\tHEAD$/m)?.[1];
  if (branch) entry.branch = branch;
  if (!cloned) {
    await rm(entry.dir, { recursive: true, force: true });
    await mkdir(entry.dir, { recursive: true });
    await git(entry.dir, [
      "init",
      "--bare",
      ...(/^[a-f0-9]{64}\t/m.test(refs) ? ["--object-format=sha256"] : []),
    ]);
  }
  if (!cloned || remote !== entry.head) {
    await git(
      entry.dir,
      ["fetch", "--no-tags", "--depth=101", "--", entry.url, "HEAD"],
      { token },
    );
    entry.head = (
      await git(entry.dir, ["rev-parse", "--verify", "FETCH_HEAD^{commit}"])
    )
      .toString()
      .trim();
    await git(entry.dir, ["update-ref", "refs/buzz/head", entry.head]);
  }
}

const hasObject = (entry: Clone, oid: string) =>
  git(entry.dir, ["cat-file", "-e", oid]).then(
    () => true,
    () => false,
  );

async function snapshot(
  relay: string,
  query: URLSearchParams,
  header: string | undefined,
) {
  const read = parseGitRead({
    owner: query.get("owner"),
    dtag: query.get("dtag"),
    ...(query.get("commit") ? { commit: query.get("commit") } : {}),
    ...(query.get("path") ? { path: query.get("path") } : {}),
  });
  const entry = clone(relay, read.owner, read.dtag);
  const token = tokenFor(header, entry.url);
  return exclusive(entry, async () => {
    await ready(entry, token, true);
    if (entry.head === null) {
      if (read.commit || read.path)
        throw failure("Repository revision or file not found", 404);
      return {
        head: null,
        commits: [],
        files: [],
        readme: null,
        file: null,
        diff: null,
      };
    }
    let head = entry.head as string;
    if (read.commit) {
      if (!(await hasObject(entry, read.commit)))
        await git(
          entry.dir,
          ["fetch", "--no-tags", "--depth=1", "--", entry.url, read.commit],
          {
            token,
          },
        ).catch(() => {
          throw failure("Repository revision or file not found", 404);
        });
      head = read.commit;
    }
    // Upstream's reader reads the commit FETCH_HEAD names.
    await writeFile(join(entry.dir, "FETCH_HEAD"), `${head}\n`);
    return readGitSnapshot((...args: string[]) => git(entry.dir, args), read);
  });
}

async function blob(
  relay: string,
  query: URLSearchParams,
  request: IncomingMessage,
  response: ServerResponse,
) {
  const { owner, dtag } = coordinate(query.get("owner"), query.get("dtag"));
  const oid = (query.get("oid") ?? "").toLowerCase();
  const type = query.get("type") ?? "application/octet-stream";
  if (!gitHash.test(oid) || !TYPES.test(type))
    throw failure("Invalid file", 400);
  const entry = clone(relay, owner, dtag);
  const token = tokenFor(request.headers.authorization, entry.url);
  const bytes = await exclusive(entry, async () => {
    // A blob is the same whenever it is read: no sync needed if the clone has it.
    await ready(entry, token, false);
    if (!(await hasObject(entry, oid))) await ready(entry, token, true);
    if (!(await hasObject(entry, oid))) throw failure("File not found", 404);
    return git(entry.dir, ["cat-file", "blob", oid]);
  });
  const headers = {
    "content-type": type,
    "cache-control": "private, max-age=31536000, immutable",
    "accept-ranges": "bytes",
    "x-content-type-options": "nosniff",
  };
  const range = byteRange(request.headers.range, bytes.byteLength);
  if (range) {
    response.writeHead(206, {
      ...headers,
      "content-range": `bytes ${range.start}-${range.end}/${bytes.byteLength}`,
      "content-length": range.end - range.start + 1,
    });
    response.end(bytes.subarray(range.start, range.end + 1));
    return;
  }
  response.writeHead(200, { ...headers, "content-length": bytes.byteLength });
  response.end(bytes);
}

/** Each file's first and latest commit time in the clone's history (up to 100
 * commits; a file older than that dates from the oldest one), and its latest
 * commit's subject and author. */
async function dates(
  relay: string,
  query: URLSearchParams,
  header: string | undefined,
) {
  const { owner, dtag } = coordinate(query.get("owner"), query.get("dtag"));
  const entry = clone(relay, owner, dtag);
  const token = tokenFor(header, entry.url);
  return exclusive(entry, async () => {
    await ready(entry, token, true);
    if (!entry.head) return { head: entry.head ?? null, dates: {}, last: {} };
    const changes = async (filter: string[]) => {
      const out = (
        await git(entry.dir, [
          "log",
          "-100",
          "--format=%x01%ct%x02%an%x02%s",
          "--name-only",
          "--no-renames",
          "-z",
          ...filter,
          entry.head as string,
          "--",
        ])
      ).toString("utf8");
      const found: [string, number, string, string][] = [];
      let at = 0;
      let author = "";
      let subject = "";
      for (const part of out.split("\0")) {
        for (const piece of part.split("\n")) {
          if (piece.startsWith("\x01")) {
            const [time = "0", name = "", text = ""] = piece
              .slice(1)
              .split("\x02");
            at = Number(time);
            author = name;
            subject = text;
          } else if (piece) found.push([piece, at, subject, author]);
        }
      }
      return found;
    };
    const result: Record<string, [number, number]> = {};
    // Each file's latest commit: its subject and author.
    const last: Record<string, [string, string]> = {};
    for (const [path, at, subject, author] of await changes([])) {
      const known = result[path];
      if (!known) {
        result[path] = [at, at];
        last[path] = [subject, author];
      }
    }
    for (const [path, at] of await changes(["--diff-filter=A"])) {
      const known = result[path];
      if (known) known[0] = at;
    }
    return { head: entry.head, dates: result, last };
  });
}

function repoPath(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 4096 ||
    // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting them
    /[\u0000-\u001f\u007f]/.test(value) ||
    value.split("/").some((part) => !part || part === "." || part === "..") ||
    value.split("/")[0] === ".git"
  )
    throw failure("Invalid repository path", 400);
  return value;
}

type Plan = {
  owner: string;
  dtag: string;
  renames: { from: string; to: string }[];
  adds: {
    path: string;
    file?: string;
    from?: { owner: string; dtag: string; path: string };
    optional?: boolean;
  }[];
  deletes: string[];
  message: string;
  author: string;
  email: string;
};

function parsePlan(raw: unknown): Plan {
  if (!raw || typeof raw !== "object") throw failure("Invalid commit", 400);
  const plan = raw as Record<string, unknown>;
  const list = (value: unknown) => (Array.isArray(value) ? value : []);
  const text = (value: unknown, max: number) =>
    typeof value === "string" ? value.trim().slice(0, max) : "";
  const result: Plan = {
    ...coordinate(plan.owner, plan.dtag),
    renames: list(plan.renames).map(
      (item: { from?: unknown; to?: unknown }) => ({
        from: repoPath(item?.from),
        to: repoPath(item?.to),
      }),
    ),
    adds: list(plan.adds).map((item: Record<string, unknown>) => {
      const from = item?.from as Record<string, unknown> | undefined;
      return {
        path: repoPath(item?.path),
        ...(typeof item?.file === "string" ? { file: item.file } : {}),
        ...(from
          ? {
              from: {
                ...coordinate(from.owner, from.dtag),
                path: repoPath(from.path),
              },
            }
          : {}),
        ...(item?.optional === true ? { optional: true } : {}),
      };
    }),
    deletes: list(plan.deletes).map(repoPath),
    message: text(plan.message, 2000),
    author: text(plan.author, 100) || "Buzz",
    email: text(plan.email, 200) || "buzz@localhost",
  };
  if (!result.message) throw failure("A commit needs a message", 400);
  if (result.adds.some((add) => !add.file === !add.from))
    throw failure("Each added file needs bytes or a source", 400);
  if (!result.renames.length && !result.adds.length && !result.deletes.length)
    throw failure("Nothing to commit", 400);
  return result;
}

async function readBody(request: IncomingMessage) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > MAX_BYTES) throw failure("Too large", 413);
    parts.push(part);
  }
  return Buffer.concat(parts);
}

async function commit(relay: string, request: IncomingMessage) {
  const body = await readBody(request);
  const form = await new Response(body, {
    headers: { "content-type": request.headers["content-type"] ?? "" },
  })
    .formData()
    .catch(() => {
      throw failure("Invalid commit", 400);
    });
  const plan = parsePlan(JSON.parse(String(form.get("plan") ?? "null")));
  const tokens = JSON.parse(String(form.get("tokens") ?? "{}")) as Record<
    string,
    string
  >;
  const signed = (entry: Clone, owner: string, dtag: string) => {
    const token = tokens[`${owner}/${dtag}`];
    return tokenFor(token ? `Nostr ${token}` : undefined, entry.url);
  };
  const target = clone(relay, plan.owner, plan.dtag);
  const token = signed(target, plan.owner, plan.dtag);
  const bytes = new Map<string, Buffer>();
  for (const add of plan.adds) {
    if (add.file) {
      const part = form.get(add.file);
      if (!(part instanceof Blob))
        throw failure(`Missing file for ${add.path}`, 400);
      bytes.set(add.path, Buffer.from(await part.arrayBuffer()));
    }
  }
  // Files from other repositories, read with their own tokens first.
  for (const add of plan.adds) {
    if (!add.from) continue;
    const source = clone(relay, add.from.owner, add.from.dtag);
    const sourceToken = signed(source, add.from.owner, add.from.dtag);
    const from = add.from.path;
    const read = await exclusive(source, async () => {
      await ready(source, sourceToken, true);
      if (!source.head) return null;
      return git(source.dir, [
        "cat-file",
        "blob",
        `${source.head}:${from}`,
      ]).catch(() => null);
    });
    if (read) bytes.set(add.path, read);
    else if (!add.optional)
      throw failure(`${from} is not in ${add.from.dtag}`, 404);
  }
  for (let attempt = 0; ; attempt++) {
    try {
      return await exclusive(target, () =>
        commitOnce(target, token, plan, bytes),
      );
    } catch (error) {
      if (attempt || !(error as { stale?: boolean }).stale) throw error;
    }
  }
}

async function commitOnce(
  entry: Clone,
  token: string,
  plan: Plan,
  bytes: Map<string, Buffer>,
) {
  await ready(entry, token, true);
  const head = entry.head ?? null;
  if (!head && plan.renames.length)
    throw failure("The repository is empty", 404);
  const index = join(entry.dir, `buzz-index-${randomUUID()}`);
  const withIndex = { extraEnv: { GIT_INDEX_FILE: index } };
  try {
    if (head) await git(entry.dir, ["read-tree", head], withIndex);
    const lines: string[] = [];
    for (const { from, to } of plan.renames) {
      const listed = (
        await git(entry.dir, ["ls-tree", "-z", head as string, "--", from])
      )
        .toString("utf8")
        .split("\0")[0];
      const match = listed?.match(/^(\d+) blob ([0-9a-f]+)\t/);
      if (!match) throw failure(`${from} is not in ${plan.dtag}`, 404);
      lines.push(
        `0 ${"0".repeat(match[2]?.length ?? 40)}\t${from}`,
        `${match[1]} ${match[2]}\t${to}`,
      );
    }
    for (const path of plan.deletes) lines.push(`0 ${"0".repeat(40)}\t${path}`);
    for (const add of plan.adds) {
      const data = bytes.get(add.path);
      if (!data) continue;
      const oid = (
        await git(entry.dir, ["hash-object", "-w", "--stdin"], { input: data })
      )
        .toString()
        .trim();
      lines.push(`100644 ${oid}\t${add.path}`);
    }
    await git(entry.dir, ["update-index", "-z", "--index-info"], {
      ...withIndex,
      input: Buffer.from(lines.map((line) => `${line}\0`).join("")),
    });
    const tree = (await git(entry.dir, ["write-tree"], withIndex))
      .toString()
      .trim();
    if (head) {
      const before = (await git(entry.dir, ["rev-parse", `${head}^{tree}`]))
        .toString()
        .trim();
      if (before === tree) return { commit: head, unchanged: true };
    }
    const person = { name: plan.author, email: plan.email };
    const commitId = (
      await git(
        entry.dir,
        [
          "commit-tree",
          tree,
          ...(head ? ["-p", head] : []),
          "-m",
          plan.message,
        ],
        {
          extraEnv: {
            GIT_AUTHOR_NAME: person.name,
            GIT_AUTHOR_EMAIL: person.email,
            GIT_COMMITTER_NAME: person.name,
            GIT_COMMITTER_EMAIL: person.email,
          },
        },
      )
    )
      .toString()
      .trim();
    try {
      await git(
        entry.dir,
        [
          "push",
          "--porcelain",
          "--",
          entry.url,
          `${commitId}:refs/heads/${entry.branch}`,
        ],
        {
          token,
        },
      );
    } catch (error) {
      const detail = String((error as { detail?: string }).detail ?? "");
      throw Object.assign(
        failure(
          `Push refused: ${
            detail
              .split("\n")
              .find((line) => /rejected|error|denied|refused/i.test(line))
              ?.trim() ?? "the relay refused it"
          }`,
          409,
        ),
        { stale: /fetch first|non-fast-forward|stale/i.test(detail) },
      );
    }
    entry.head = commitId;
    await git(entry.dir, ["update-ref", "refs/buzz/head", commitId]);
    return { commit: commitId };
  } finally {
    await rm(index, { force: true });
  }
}

async function remove(entry: Clone) {
  clones.delete(entry.url);
  await entry.queue;
  await rm(entry.dir, { recursive: true, force: true });
}

async function evictBeyondLimit() {
  const byAge = [...clones.values()].sort((a, b) => a.used - b.used);
  while (byAge.length > MAX_CLONES) {
    const oldest = byAge.shift();
    if (oldest) await remove(oldest);
  }
}

async function sweep() {
  for (const entry of [...clones.values()])
    if (Date.now() - entry.used > IDLE_MS) await remove(entry);
  // Nothing kept and nothing asked for a while: stop. systemd starts the
  // process again on the next request.
  if (
    !clones.size &&
    !inFlight &&
    Date.now() - lastRequest > Math.min(IDLE_MS, 10 * 60_000)
  )
    await stop(0);
}

/** Removes every clone, keeping ROOT itself: under systemd it can be a
 * cache folder the service may write in but not remove. */
async function clearRoot() {
  const names = await readdir(ROOT).catch(() => [] as string[]);
  await Promise.all(
    names.map((name) => rm(join(ROOT, name), { recursive: true, force: true })),
  );
}

async function stop(code: number) {
  await clearRoot().catch(() => {});
  process.exit(code);
}

function send(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(value));
}

const server = createServer(async (request, response) => {
  inFlight++;
  lastRequest = Date.now();
  const url = new URL(request.url ?? "/", "http://repo-files.invalid");
  const origin = request.headers.origin;
  if (origin && ORIGINS.has(origin)) {
    response.setHeader("access-control-allow-origin", origin);
    response.setHeader(
      "access-control-expose-headers",
      "content-length, content-range, accept-ranges",
    );
  }
  response.setHeader("vary", "origin");
  try {
    const route = `${request.method} ${url.pathname}`;
    if (request.method === "OPTIONS") {
      response.writeHead(204, {
        "access-control-allow-methods": "GET, POST",
        "access-control-allow-headers": "authorization, range, content-type",
        "access-control-max-age": "600",
      });
      response.end();
    } else if (route === "GET /repo-files/health")
      send(response, 200, { ok: true, clones: clones.size });
    else if (route === "GET /repo-files/snapshot")
      send(
        response,
        200,
        await snapshot(
          relayFor(request),
          url.searchParams,
          request.headers.authorization,
        ),
      );
    else if (route === "GET /repo-files/blob")
      await blob(relayFor(request), url.searchParams, request, response);
    else if (route === "GET /repo-files/dates")
      send(
        response,
        200,
        await dates(
          relayFor(request),
          url.searchParams,
          request.headers.authorization,
        ),
      );
    else if (route === "POST /repo-files/commit")
      send(response, 200, await commit(relayFor(request), request));
    else if (
      !(await folders(
        route,
        relayFor(request),
        url.searchParams,
        request,
        response,
      ))
    )
      send(response, 404, { error: "Unknown route" });
  } catch (error) {
    const status = (error as { status?: number }).status ?? 500;
    const detail = (error as { detail?: string }).detail;
    if (status >= 500 || detail)
      console.warn(
        `${request.method} ${url.pathname}: ${(error as Error).message}${detail ? ` — ${detail.trim().slice(0, 300)}` : ""}`,
      );
    if (!response.headersSent)
      send(response, status, {
        error:
          status === 500
            ? "The repository could not be read"
            : (error as Error).message,
      });
    else response.destroy();
  } finally {
    inFlight--;
    lastRequest = Date.now();
  }
});

await mkdir(ROOT, { recursive: true, mode: 0o700 });
await clearRoot();
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => void stop(0));
setInterval(() => void sweep(), 60_000).unref();
if (env.LISTEN_FDS === "1") server.listen({ fd: 3 });
else if (env.BUZZ_REPO_FILES_SOCKET) {
  await rm(env.BUZZ_REPO_FILES_SOCKET, { force: true });
  server.listen(env.BUZZ_REPO_FILES_SOCKET);
} else server.listen(Number(env.BUZZ_REPO_FILES_PORT ?? 8091), "127.0.0.1");
console.log(
  `repo-files: serving ${RELAY_LIST.join(", ")} repositories from ${ROOT}`,
);
