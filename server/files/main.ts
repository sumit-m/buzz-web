// The web client's repository reads and writes, run on the server next to
// the relay so no browser keeps a copy of a repository.
//
// Started by systemd on the first request (socket activation) and gone after
// IDLE minutes without one, taking its clones with it. Clones are bare and
// shallow (101 commits, as upstream's reader; a commit outside them, or at
// their cut-off, is fetched with its parents so its changes show), kept in a
// cache folder while in use: at most MAX_CLONES the relay has accepted a token for, each removed
// IDLE minutes after its last request, and all of them at start and exit.
//
// Access stays the relay's decision: every request carries the user's NIP-98
// token for that repository, which this process hands to the relay with each
// git call. A cached clone is served only for a token the relay has accepted
// in the last TOKEN_MS (checked with a cheap `ls-remote`, which also shows a
// push). The process holds no key and signs nothing.
//
//   GET  /buzz-files/snapshot?owner&dtag[&commit][&path][&ref]
//                                                     upstream's snapshot, of
//                                                     branch or tag `ref`
//                                                     when given
//   GET  /buzz-files/blob?owner&dtag&oid&type             a file's bytes
//   GET  /buzz-files/dates?owner&dtag[&ref]               each file's dates
//                                                         and last commit
//   GET  /buzz-files/history?owner&dtag[&path][&ref][&skip]
//                                                     the commits that touched
//                                                     a path, a page at a time
//                                                     (history.ts)
//   GET  /buzz-files/change?owner&dtag&commit&path[&from][&files]
//                                                     what a commit did to one
//                                                     file, the file as it was
//                                                     then, and with `files`
//                                                     every file then
//   GET  /buzz-files/search?owner&dtag&commit&q       files with some text,
//                                                     and the lines that have
//                                                     it in the first ones
//   GET  /buzz-files/search/lines?owner&dtag&commit&q&path[&path…][&all]
//                                                     those lines in others, or
//                                                     more of them (search.ts)
//   GET  /buzz-files/refs?owner&dtag                  branches and tags
//   POST /buzz-files/branch {owner, dtag, name[, from]}   starts a branch
//   POST /buzz-files/branch/delete {owner, dtag, name, commit}
//                                                     deletes one (refs.ts)
//   POST /buzz-files/save?owner&dtag&folder&name&sidecar&author&email[&message]
//        body: the sidecar's bytes, then the file's   a file added to the
//                                                     branch with its sidecar
//                                                     (save.ts)
//   POST /buzz-files/commit?owner&dtag&email&plan[&job]
//        body: `plan` bytes of JSON {changes, at,     files changed, added
//        message, name[, ref][, branch]}, then the    and removed as one
//        changed files' bytes in turn; a change is    commit, on the branch
//        {path, was} with the size of its bytes, or   shown or on a new one
//        its new path `to`, or `restore` {commit, path
//        [, before]}: the file as that commit left
//        it, or found it; or none of them for a
//        removal. `undo`, in place of `changes`, is a
//        commit to take back
//   GET  /buzz-files/undo?owner&dtag&commit[&ref]     what taking it back
//                                                     changes (undo.ts)
//   GET  /buzz-files/commit/progress?job              bytes taken so far
//   POST /buzz-files/commit/cancel?job                (uploads.ts)
//   GET  /buzz-files/archive/list?owner&dtag&oid&name  an archive's entries
//   GET  /buzz-files/archive/entry?owner&dtag&oid&name&entry&type[&download]
//                                                     one of its files
//                                                     (archives.ts; the blob
//                                                     is copied out of the
//                                                     clone, kept with it)
//   GET  /buzz-files/sqlite?owner&dtag&oid&name&q[&job]
//                                                     what `q`, JSON, asks of a
//                                                     SQLite database: its
//                                                     tables, a page of rows, a
//                                                     download (sqlite.ts)
//   GET  /buzz-files/media/sqlite?blob&q[&job]        the same of an upload of
//                                                     the relay's, with the
//                                                     token that reads it there
//   POST /buzz-files/sqlite/stop?job                  gives up on one
//   GET  /buzz-files/capabilities                     the archive formats
//                                                     this server opens
//   GET  /buzz-files/health
//   /buzz-files/folders, /buzz-files/folder/…  Folders (folders.ts): shared,
//                            unversioned directories bound to a channel
//
// One process serves every community on this server. The request's Host
// picks the relay, from BUZZ_RELAY_URLS (comma-separated origins; or
// BUZZ_RELAY_URL for one); any other host is refused. Pages of those
// communities may call across them (a page switches community in place), so
// their origins get CORS.
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  mkdir,
  open,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { readGitSnapshot } from "../../browser-host/project-git.mjs";
import { hasParents, keepHistory, shallowCommits } from "./commits";
import {
  archiveExtensions,
  listArchive,
  readEntry,
  sendEntry,
} from "./archives";
import { folders, member, TYPES } from "./folders";
import {
  branchRef,
  createBranch,
  deleteBranch,
  isRefName,
  listRefs,
  parseRefs,
  type Refs,
} from "./refs";
import { filesAt, readChange, readHistory } from "./history";
import { previewRoute } from "./preview";
import {
  buildMerge,
  compare,
  type Git,
  MERGE_METHODS,
  mergeBase,
  pushBranch,
} from "./review";
import { parseGitRead } from "../../src/features/repos/git.ts";
import {
  entityDtag,
  entityHex,
  gitHash,
} from "../../src/features/repos/routes.ts";
import { failure, reasonOf, send } from "./reply";
import { ROOT } from "./root";
import { signerOf } from "./turns";
import { addFiles, type Change, changeFiles, fileIn, savedPaths } from "./save";
import { findFiles, linesFound } from "./search";
import {
  answerDatabase,
  answerUpload,
  READ_SQLITE,
  stopReading,
} from "./sqlite";
import { runReader } from "./sqlite-reader.ts";
import { readUndo, undoCommit } from "./undo";
import {
  cancelUpload,
  JOB,
  takeUpload,
  uploadedBytes,
  wholeBody,
} from "./uploads";

// A reader of one SQLite database (sqlite.ts) is this same file, started again.
if (process.argv[2] === READ_SQLITE) runReader();

const env = process.env;
const RELAY_LIST = (env.BUZZ_RELAY_URLS ?? env.BUZZ_RELAY_URL ?? "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);
const IDLE_MS = Number(env.BUZZ_FILES_IDLE_MINUTES ?? 120) * 60_000;
const MAX_CLONES = Number(env.BUZZ_FILES_MAX_CLONES ?? 8);
const TOKEN_MS = 50_000;
const MAX_BYTES = 1024 * 1024 * 1024;
/** The largest file saved into a repository; it is held in memory. */
const MAX_SAVE = Number(env.BUZZ_FILES_MAX_SAVE_MB ?? 256) * 1024 * 1024;
/** Local git commands and `ls-remote`; a fetch has none (a first clone of a
 * large repository takes as long as it takes), only git's low-speed limit. */
const LOCAL_MS = 2 * 60_000;
const ASK_MS = 60_000;

if (
  !RELAY_LIST.length ||
  RELAY_LIST.some((origin) => !/^https?:\/\/[^/]+$/.test(origin))
) {
  console.error(
    "files: set BUZZ_RELAY_URLS (or BUZZ_RELAY_URL) to the relays' origins",
  );
  process.exit(2);
}
/** Each relay by the Host its requests arrive with. */
const RELAYS = new Map(
  RELAY_LIST.map((origin) => [new URL(origin).host, origin]),
);
const ORIGINS = new Set(RELAYS.values());

type Clone = {
  url: string;
  dir: string;
  queue: Promise<unknown>;
  /** The remote branch head this clone last fetched, null for an empty repo. */
  head: string | null | undefined;
  branch: string;
  /** The relay's branches and tags when it was last asked. */
  refs: Refs;
  /** Commits fetched with the branch's own depth of history. */
  deep: Set<string>;
  used: number;
  /** Tokens the relay accepted for this repository, by when. */
  tokens: Map<string, number>;
  /** The relay has accepted a token for it once: only then does it count
   * toward MAX_CLONES and can it push another clone out. */
  accepted: boolean;
  /** Requests running or waiting on it. */
  pending: number;
  /** The latest use of its copy of the whole history (`wholeHistory`). */
  history?: Promise<unknown>;
  /** The latest search in it: they take turns, and hold up nothing else. */
  search?: Promise<unknown>;
  /** The last `dates` answer, for the head it was read at. */
  dates?: { head: string; value: Dates };
};

type Dates = {
  dates: Record<string, [number, number]>;
  last: Record<string, [string, string]>;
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
    // A transfer slower than 1 KB/s for a minute is given up.
    "http.lowSpeedLimit": "1000",
    "http.lowSpeedTime": "60",
    "transfer.fsckObjects": "true",
    "core.quotePath": "false",
    ...(token ? { "http.extraHeader": `Authorization: Nostr ${token}` } : {}),
  };
  const result: NodeJS.ProcessEnv = Object.fromEntries(
    Object.entries(env).filter(([name]) => !name.startsWith("GIT_")),
  );
  // Our own CA for a local relay (`tls internal`), when the host names one.
  if (env.BUZZ_FILES_CA) result.GIT_SSL_CAINFO = env.BUZZ_FILES_CA;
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

type GitOptions = {
  token?: string;
  input?: Uint8Array;
  extraEnv?: NodeJS.ProcessEnv;
  /** 0 for none. */
  timeout?: number;
};

/** Runs git and answers with its exit code; fails only when it could not
 * run, ran too long or wrote too much. */
function gitResult(
  dir: string,
  args: string[],
  { token, input, extraEnv, timeout = LOCAL_MS }: GitOptions = {},
): Promise<{ code: number; out: Buffer; err: string }> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "git",
      args,
      {
        cwd: dir,
        env: { ...gitEnv(token), ...extraEnv },
        maxBuffer: MAX_BYTES,
        encoding: "buffer",
        timeout,
      },
      (error, stdout, stderr) => {
        if (
          timeout &&
          error?.killed &&
          error.code !== "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"
        ) {
          reject(failure("The repository took too long to answer", 504));
          return;
        }
        // Never return argv or stderr to a client: they can carry the token.
        const err = stderr.toString("utf8").replace(/Nostr \S+/g, "Nostr …");
        if (error && typeof error.code !== "number")
          reject(
            Object.assign(
              failure("Unable to run the repository command", 502),
              {
                detail: err,
              },
            ),
          );
        else
          resolve({ code: error ? Number(error.code) : 0, out: stdout, err });
      },
    );
    if (input) child.stdin?.end(input);
  });
}

async function git(
  dir: string,
  args: string[],
  options: GitOptions = {},
): Promise<Buffer> {
  const { code, out, err } = await gitResult(dir, args, options);
  if (code)
    throw Object.assign(failure("Unable to run the repository command", 502), {
      detail: err,
    });
  return out;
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

const repoUrl = (relay: string, owner: string, dtag: string) =>
  `${relay}/git/${owner}/${dtag}.git`;

/** The clone for a repository, made on first use. A new one costs nothing
 * until the relay accepts a token for it (`ready`), so requests the relay
 * refuses never push a real clone out. */
function clone(relay: string, owner: string, dtag: string): Clone {
  const url = repoUrl(relay, owner, dtag);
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
      refs: parseRefs(""),
      deep: new Set(),
      used: Date.now(),
      tokens: new Map(),
      accepted: false,
      pending: 0,
    };
    clones.set(url, entry);
  }
  entry.used = Date.now();
  return entry;
}

/** Runs `use` once the clone's earlier work is done, one at a time. A clone
 * the relay never accepted is forgotten when its last request fails. */
function exclusive<T>(entry: Clone, use: () => Promise<T>): Promise<T> {
  entry.pending++;
  const run = entry.queue.then(use);
  entry.queue = run.catch(() => {});
  const settled = () => {
    entry.pending--;
  };
  run.then(settled, () => {
    settled();
    if (!entry.accepted && !entry.pending && clones.get(entry.url) === entry)
      clones.delete(entry.url);
  });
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
  const refs = parseRefs(
    (
      await git(ROOT, ["ls-remote", "--symref", "--", entry.url], {
        token,
        timeout: ASK_MS,
      })
    ).toString("utf8"),
  );
  entry.refs = refs;
  entry.tokens.set(token, Date.now());
  if (!entry.accepted) {
    entry.accepted = true;
    void evictBeyondLimit();
  }
  for (const [key, at] of entry.tokens)
    if (Date.now() - at > TOKEN_MS) entry.tokens.delete(key);
  if (!refs.head) {
    entry.head = null;
    return;
  }
  if (refs.branch) entry.branch = refs.branch;
  if (!cloned) {
    await rm(entry.dir, { recursive: true, force: true });
    await mkdir(entry.dir, { recursive: true });
    entry.deep.clear();
    await git(entry.dir, [
      "init",
      "--bare",
      ...(refs.sha256 ? ["--object-format=sha256"] : []),
    ]);
  }
  if (!cloned || refs.head !== entry.head) {
    await git(
      entry.dir,
      ["fetch", "--no-tags", "--depth=101", "--", entry.url, "HEAD"],
      { token, timeout: 0 },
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

/** The commit branch or tag `ref` names at the relay, held with its last
 * 100 commits. */
async function tipOf(entry: Clone, token: string, ref: string) {
  const tip = entry.refs.tips.get(ref);
  if (!tip) throw failure("Branch or tag not found", 404);
  if (tip === entry.head || entry.deep.has(tip)) return tip;
  const shallow = await shallowCommits(entry.dir);
  await git(
    entry.dir,
    ["fetch", "--no-tags", "--depth=101", "--", entry.url, tip],
    { token, timeout: 0 },
  ).catch(() => {
    throw failure("Branch or tag not found", 404);
  });
  await keepHistory(entry.dir, shallow, (args) => git(entry.dir, args));
  entry.deep.add(tip);
  return tip;
}

function refOf(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  if (!isRefName(value)) throw failure("Invalid branch or tag", 400);
  return value;
}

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
  const ref = refOf(query.get("ref"));
  const token = tokenFor(header, repoUrl(relay, read.owner, read.dtag));
  const entry = clone(relay, read.owner, read.dtag);
  return exclusive(entry, async () => {
    await ready(entry, token, true);
    if (entry.head === null) {
      if (read.commit || read.path || ref)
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
    let head = ref ? await tipOf(entry, token, ref) : (entry.head as string);
    if (read.commit) {
      await holdCommit(entry, token, read.commit);
      head = read.commit;
    }
    // Upstream's reader reads the commit FETCH_HEAD names.
    await writeFile(join(entry.dir, "FETCH_HEAD"), `${head}\n`);
    return readGitSnapshot((...args: string[]) => git(entry.dir, args), read);
  });
}

/** Has the clone hold `commit` with its parents, contents included. */
async function holdCommit(entry: Clone, token: string, commit: string) {
  if (await hasParents(entry.dir, commit, (oid) => hasObject(entry, oid)))
    return;
  const shallow = await shallowCommits(entry.dir);
  await git(
    entry.dir,
    ["fetch", "--no-tags", "--depth=2", "--", entry.url, commit],
    { token, timeout: 0 },
  ).catch(() => {
    throw failure("Repository revision or file not found", 404);
  });
  await keepHistory(entry.dir, shallow, (args) => git(entry.dir, args));
}

/** A clone with every commit behind `tip`: the usual one when nothing was cut
 * off it, else a copy inside it that has the folders and names of every commit
 * but no file contents, made when first asked for and brought up to date. */
async function wholeHistory(entry: Clone, token: string, tip: string) {
  if (!(await shallowCommits(entry.dir)).length) return entry.dir;
  const dir = join(entry.dir, "history");
  if (!(await exists(join(dir, "HEAD")))) {
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir);
    await git(dir, [
      "init",
      "--bare",
      ...(entry.refs.sha256 ? ["--object-format=sha256"] : []),
    ]);
    await git(dir, ["remote", "add", "origin", entry.url]);
  }
  const held = await git(dir, ["cat-file", "-e", tip], {
    extraEnv: { GIT_NO_LAZY_FETCH: "1" },
  }).then(
    () => true,
    () => false,
  );
  if (!held) {
    await git(
      dir,
      ["fetch", "--no-tags", "--filter=blob:none", "origin", tip],
      {
        token,
        timeout: 0,
      },
    );
    // What the next fetch says it has.
    await git(dir, ["update-ref", "refs/buzz/last", tip]);
  }
  return dir;
}

const HISTORY_PAGE = 100;

/** A page of the commits behind a branch or tag that touched `path`. The copy
 * it reads has a queue of its own, so a long first fetch holds up nothing. */
async function historyRead(
  relay: string,
  query: URLSearchParams,
  header: string | undefined,
) {
  const { owner, dtag } = coordinate(query.get("owner"), query.get("dtag"));
  const ref = refOf(query.get("ref"));
  const path = (query.get("path") ?? "").replace(/\/+$/, "");
  const skip = Number(query.get("skip") ?? 0);
  if (!Number.isSafeInteger(skip) || skip < 0 || skip > 1_000_000)
    throw failure("Invalid history", 400);
  const token = tokenFor(header, repoUrl(relay, owner, dtag));
  const entry = clone(relay, owner, dtag);
  const tip = await exclusive(entry, async () => {
    await ready(entry, token, true);
    if (!entry.head) return null;
    return ref ? tipOf(entry, token, ref) : entry.head;
  });
  if (!tip) return { head: null, commits: [], more: false };
  const read = (entry.history ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      const dir = await wholeHistory(entry, token, tip);
      const git_: Git = (args, options) =>
        gitResult(dir, args, {
          extraEnv: { GIT_NO_LAZY_FETCH: "1", ...options?.env },
        });
      return readHistory(git_, { count: HISTORY_PAGE, path, skip, tip });
    });
  entry.history = read;
  return { head: tip, ...(await read) };
}

/** What `commit` did to one file, and that file, or with `files` every file,
 * as the commit left it. */
async function changeRead(
  relay: string,
  query: URLSearchParams,
  header: string | undefined,
) {
  const { owner, dtag } = coordinate(query.get("owner"), query.get("dtag"));
  const commit = (query.get("commit") ?? "").toLowerCase();
  const path = query.get("path") ?? "";
  const from = query.get("from");
  if (!gitHash.test(commit) || !path) throw failure("Invalid change", 400);
  const token = tokenFor(header, repoUrl(relay, owner, dtag));
  const entry = clone(relay, owner, dtag);
  return exclusive(entry, async () => {
    await ready(entry, token, false);
    await holdCommit(entry, token, commit);
    const run = reviewGit(entry, token);
    if (query.has("files"))
      return { files: await filesAt(run, commit), patch: null };
    return {
      files: await filesAt(run, commit, path),
      patch: await readChange(run, {
        commit,
        path,
        limit: COMPARE_BYTES,
        ...(from ? { from } : {}),
      }),
    };
  });
}

const FILES_FOUND = 1000;
/** Files whose lines come in one answer. */
const FILES_READ = 20;
const LINES_FIRST = 3;
const LINES_ALL = 200;

/** Searches the files as `commit` has them: with paths only for their lines. */
async function searchRead(
  relay: string,
  query: URLSearchParams,
  header: string | undefined,
  paths?: readonly string[],
) {
  const { owner, dtag } = coordinate(query.get("owner"), query.get("dtag"));
  const commit = (query.get("commit") ?? "").toLowerCase();
  const q = query.get("q") ?? "";
  if (
    !gitHash.test(commit) ||
    (paths && (!paths.length || paths.length > FILES_READ))
  )
    throw failure("Invalid search", 400);
  const token = tokenFor(header, repoUrl(relay, owner, dtag));
  const entry = clone(relay, owner, dtag);
  await exclusive(entry, async () => {
    await ready(entry, token, false);
    await holdCommit(entry, token, commit);
  });
  const run = reviewGit(entry, token);
  const search = (entry.search ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      const files = paths
        ? undefined
        : await findFiles(run, { commit, limit: FILES_FOUND, query: q });
      const read =
        paths ?? files?.found.slice(0, FILES_READ).map(({ path }) => path);
      const most = query.has("all") ? LINES_ALL : LINES_FIRST;
      const lines: Record<string, Awaited<ReturnType<typeof linesFound>>> = {};
      for (const path of read ?? [])
        lines[path] = await linesFound(run, { commit, most, path, query: q });
      return { ...files, lines };
    });
  entry.search = search;
  return search;
}

/** What undoing `commit` would change on a branch now. */
async function undoRead(
  relay: string,
  query: URLSearchParams,
  header: string | undefined,
) {
  const { owner, dtag } = coordinate(query.get("owner"), query.get("dtag"));
  const commit = (query.get("commit") ?? "").toLowerCase();
  const ref = refOf(query.get("ref"));
  if (!gitHash.test(commit)) throw failure("Invalid commit", 400);
  const token = tokenFor(header, repoUrl(relay, owner, dtag));
  const entry = clone(relay, owner, dtag);
  return exclusive(entry, async () => {
    await ready(entry, token, true);
    if (!entry.head) throw failure("The repository is empty", 404);
    const head = ref ? await tipOf(entry, token, ref) : entry.head;
    await holdCommit(entry, token, commit);
    return readUndo(reviewGit(entry, token), { commit, head });
  });
}

/** git in a clone as `review.ts` asks for it. */
const reviewGit =
  (entry: Clone, token: string): Git =>
  (args, options) =>
    gitResult(entry.dir, args, {
      ...(options?.input ? { input: options.input } : {}),
      ...(options?.env ? { extraEnv: options.env } : {}),
      ...(options?.remote ? { token, timeout: 0 } : {}),
    });

/** Has the clone hold a review's tip and where it left the branch: the tip
 * with the branch's own depth first, then both ten times deeper. */
async function fetchReview(entry: Clone, token: string, tip: string) {
  const git_ = reviewGit(entry, token);
  const head = entry.head as string;
  for (const [depth, refs] of [
    [101, [tip]],
    [1001, [tip, head]],
  ] as const) {
    if ((await hasObject(entry, tip)) && (await mergeBase(git_, head, tip)))
      return;
    const shallow = await shallowCommits(entry.dir);
    await git(
      entry.dir,
      ["fetch", "--no-tags", `--depth=${depth}`, "--", entry.url, ...refs],
      { token, timeout: 0 },
    ).catch(() => {
      throw failure("Repository revision or file not found", 404);
    });
    await keepHistory(entry.dir, shallow, (args) => git(entry.dir, args));
  }
}

const COMPARE_BYTES = 2 * 1024 * 1024;

/** A review's commit against the repository's branch. */
async function compareRead(
  relay: string,
  query: URLSearchParams,
  header: string | undefined,
) {
  const { owner, dtag } = coordinate(query.get("owner"), query.get("dtag"));
  const tip = (query.get("commit") ?? "").toLowerCase();
  const from = (query.get("base") ?? "").toLowerCase();
  if (!gitHash.test(tip) || (from && !gitHash.test(from)))
    throw failure("Invalid commit", 400);
  const token = tokenFor(header, repoUrl(relay, owner, dtag));
  const entry = clone(relay, owner, dtag);
  return exclusive(entry, async () => {
    await ready(entry, token, true);
    if (!entry.head) throw failure("The repository is empty", 404);
    await fetchReview(entry, token, tip);
    return {
      branch: entry.branch,
      ...(await compare(
        reviewGit(entry, token),
        entry.head,
        tip,
        COMPARE_BYTES,
        from || undefined,
      )),
    };
  });
}

async function readJson(request: IncomingMessage) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > 256 * 1024) throw failure("Too large", 413);
    parts.push(part);
  }
  return parseJson(Buffer.concat(parts));
}

function parseJson(bytes: Buffer) {
  try {
    return JSON.parse(bytes.toString("utf8")) as Record<string, unknown>;
  } catch {
    throw failure("Invalid request", 400);
  }
}

const line = (value: unknown, max: number) =>
  typeof value === "string" && value.trim() && value.length <= max
    ? value.replace(/[\r\n<>]/g, " ").trim()
    : null;

/** Merges a review's commit into the repository's branch as the signed-in
 * member, whose token pushes it: the relay decides whether they may. `head`
 * is the branch as the page last saw it; a branch that moved since is
 * answered 409 for the page to look again. */
async function mergeWrite(relay: string, request: IncomingMessage) {
  const body = await readJson(request);
  const { owner, dtag } = coordinate(body.owner, body.dtag);
  const tip = String(body.commit ?? "").toLowerCase();
  const seen = String(body.head ?? "").toLowerCase();
  const method = MERGE_METHODS.find((known) => known === body.method);
  const name = line(body.name, 200);
  const email = line(body.email, 200);
  const message =
    typeof body.message === "string" ? body.message.trim().slice(0, 65536) : "";
  if (!gitHash.test(tip) || !gitHash.test(seen) || !method || !name || !email)
    throw failure("Invalid merge", 400);
  if (method !== "ff" && !message)
    throw failure("A merge needs a message", 400);
  const token = tokenFor(
    request.headers.authorization,
    repoUrl(relay, owner, dtag),
  );
  const entry = clone(relay, owner, dtag);
  return exclusive(entry, async () => {
    await ready(entry, token, true);
    if (!entry.head) throw failure("The repository is empty", 404);
    if (entry.head !== seen)
      throw Object.assign(
        failure(
          "The branch changed in the meantime. Check it, then try again.",
          409,
        ),
        {
          stale: true,
        },
      );
    await fetchReview(entry, token, tip);
    const run = reviewGit(entry, token);
    const commit = await buildMerge(run, {
      head: entry.head,
      tip,
      method,
      message,
      person: { name, email },
    });
    await pushBranch(run, entry.url, commit, entry.branch);
    entry.head = commit;
    await git(entry.dir, ["update-ref", "refs/buzz/head", commit]);
    return { commit, branch: entry.branch };
  });
}

/** A clone of a repository that has no commit yet, to make its first in. */
async function emptyClone(entry: Clone) {
  await rm(entry.dir, { recursive: true, force: true });
  await mkdir(entry.dir, { recursive: true });
  entry.deep.clear();
  await git(entry.dir, ["init", "--bare"]);
}

/** Adds a file to the repository's branch as the signed-in member, whose
 * token pushes it: the relay decides whether they may. The body is the
 * file's `.json` sidecar (`sidecar` bytes of it, none when 0) and then the
 * file; both land in `folder` in one commit. A file already there by that
 * name is left alone (409, `exists`). A branch that moves meanwhile is tried
 * once more on its new head. */
async function saveWrite(
  relay: string,
  query: URLSearchParams,
  request: IncomingMessage,
) {
  const { owner, dtag } = coordinate(query.get("owner"), query.get("dtag"));
  const name = query.get("name") ?? "";
  const paths = savedPaths(query.get("folder") ?? "", name);
  const person = {
    name: line(query.get("author"), 200),
    email: line(query.get("email"), 200),
  };
  const split = Number(query.get("sidecar") ?? 0);
  if (
    !person.name ||
    !person.email ||
    !Number.isSafeInteger(split) ||
    split < 0
  )
    throw failure("Invalid save", 400);
  const message = line(query.get("message"), 500) ?? `Add ${name}`;
  const token = tokenFor(
    request.headers.authorization,
    repoUrl(relay, owner, dtag),
  );
  const body = await takeUpload(null, request, MAX_SAVE, wholeBody);
  if (body.length <= split) throw failure("Invalid save", 400);
  const files = [
    { path: paths.path, bytes: body.subarray(split) },
    ...(split ? [{ path: paths.sidecar, bytes: body.subarray(0, split) }] : []),
  ];
  const entry = clone(relay, owner, dtag);
  return exclusive(entry, async () => {
    for (let attempt = 0; ; attempt++) {
      await ready(entry, token, true);
      const run = reviewGit(entry, token);
      const head = entry.head ?? null;
      // An empty repository gets its first commit, on the relay's own branch.
      const branch = head ? entry.branch : "main";
      if (!head) await emptyClone(entry);
      const commit = await addFiles(run, {
        head,
        files,
        message,
        person: { name: person.name as string, email: person.email as string },
      });
      try {
        await pushBranch(run, entry.url, commit, branch);
      } catch (error) {
        if ((error as { stale?: boolean }).stale && attempt === 0) continue;
        throw error;
      }
      entry.head = commit;
      entry.branch = branch;
      await git(entry.dir, ["update-ref", "refs/buzz/head", commit]);
      return { commit, branch, path: paths.path };
    }
  });
}

/** The upload a commit is asked after by; its random id is what gives access. */
function jobKey(query: URLSearchParams) {
  const job = query.get("job") ?? "";
  return JOB.test(job) ? `commit:${job}` : null;
}

/** The version a file goes back to: as `commit` left it, or found it. */
type Restore = { commit: string; path: string; before: boolean };
type Asked = Omit<Change, "held"> & { restore?: Restore };

function restoreOf(value: unknown): Restore {
  const { commit, path, before } = (value ?? {}) as Record<string, unknown>;
  const hash = String(commit ?? "").toLowerCase();
  if (!gitHash.test(hash) || typeof path !== "string" || !path)
    throw failure("Invalid commit", 400);
  return { commit: hash, path, before: before === true };
}

/** The changes a commit's plan lists, each with its part of `body`. */
function changesOf(listed: unknown, body: Buffer): Asked[] {
  if (!Array.isArray(listed) || !listed.length)
    throw failure("Invalid commit", 400);
  let at = 0;
  const changes = listed.map(({ path, was = null, size, to, restore }) => {
    const kinds = [size, to, restore].filter((one) => one !== undefined);
    if (
      typeof path !== "string" ||
      !path ||
      (was !== null && !gitHash.test(String(was))) ||
      kinds.length > 1 ||
      (size === undefined
        ? was === null && restore === undefined
        : !Number.isSafeInteger(size) || size < 0) ||
      (to !== undefined && typeof to !== "string")
    )
      throw failure("Invalid commit", 400);
    if (restore !== undefined)
      return { path, was, restore: restoreOf(restore) };
    if (size === undefined)
      return { path, was, ...(to === undefined ? {} : { to }) };
    at += size;
    return { path, was, bytes: body.subarray(at - size, at) };
  });
  if (at !== body.length) throw failure("Invalid commit", 400);
  return changes;
}

/** Commits changed, new and removed files, or takes a commit back, as the
 * signed-in member, whose token pushes it: the relay decides whether they may. `at` is the commit the
 * member had on screen, absent for a repository with none. On the branch
 * itself (`ref`, else the default one) each file must still be the blob it
 * was (409, `changed`); others may have moved on. A new `branch` starts at
 * `at`, so it always takes the changes. A branch that moves meanwhile is
 * tried once more on its new head. */
async function commitWrite(
  relay: string,
  query: URLSearchParams,
  request: IncomingMessage,
) {
  const { owner, dtag } = coordinate(query.get("owner"), query.get("dtag"));
  const token = tokenFor(
    request.headers.authorization,
    repoUrl(relay, owner, dtag),
  );
  return takeUpload(
    jobKey(query),
    request,
    MAX_SAVE,
    async (source, signal) => {
      const body = await wholeBody(source, signal);
      const split = Number(query.get("plan"));
      if (!Number.isSafeInteger(split) || split < 2 || split > body.length)
        throw failure("Invalid commit", 400);
      const plan = parseJson(body.subarray(0, split));
      const person = {
        name: line(plan.name, 200) ?? "",
        email: line(query.get("email"), 200) ?? "",
      };
      const message =
        typeof plan.message === "string"
          ? plan.message.trim().slice(0, 65536)
          : "";
      const at = plan.at == null ? null : String(plan.at).toLowerCase();
      const branch = plan.branch === undefined ? null : String(plan.branch);
      if (
        !message ||
        !person.name ||
        !person.email ||
        (at === null ? branch !== null : !gitHash.test(at))
      )
        throw failure("Invalid commit", 400);
      if (branch !== null && !isRefName(branchRef(branch)))
        throw failure("Invalid branch name", 400);
      const entry = clone(relay, owner, dtag);
      const make =
        plan.undo === undefined
          ? withChanges(entry, token, {
              asked: changesOf(plan.changes, body.subarray(split)),
              message,
              person,
            })
          : withoutCommit(entry, token, {
              commit: String(plan.undo).toLowerCase(),
              message,
              person,
            });
      return exclusive(entry, async () =>
        at !== null && branch !== null
          ? commitToNew(entry, token, branch, at, make)
          : commitTo(entry, token, refOf(plan.ref), make),
      );
    },
  );
}

/** Builds a commit on `head`, null for a repository's first. */
type Make = (run: Git, head: string | null) => Promise<string>;
type Said = Pick<Parameters<typeof changeFiles>[1], "message" | "person">;

const withChanges =
  (
    entry: Clone,
    token: string,
    { asked, ...said }: Said & { asked: readonly Asked[] },
  ): Make =>
  async (run, head) => {
    const changes: Change[] = [];
    for (const { restore, ...change } of asked) {
      if (!restore) {
        changes.push(change);
        continue;
      }
      const { commit, path, before } = restore;
      await holdCommit(entry, token, commit);
      const version = before ? `${commit}^1` : commit;
      changes.push({ ...change, held: await fileIn(run, version, path) });
    }
    return changeFiles(run, { head, changes, ...said });
  };

const withoutCommit = (
  entry: Clone,
  token: string,
  { commit, ...said }: Said & { commit: string },
): Make => {
  if (!gitHash.test(commit)) throw failure("Invalid commit", 400);
  return async (run, head) => {
    if (!head) throw failure("The repository is empty", 404);
    await holdCommit(entry, token, commit);
    return undoCommit(run, { commit, head, ...said });
  };
};

async function commitToNew(
  entry: Clone,
  token: string,
  branch: string,
  at: string,
  make: Make,
) {
  await ready(entry, token, true);
  if (!entry.head) throw failure("The repository is empty", 404);
  const ref = branchRef(branch);
  if (entry.refs.tips.has(ref))
    throw Object.assign(failure("A branch has that name", 409), {
      exists: true,
    });
  const run = reviewGit(entry, token);
  await fetchReview(entry, token, at);
  const commit = await make(run, at);
  await createBranch(run, entry.url, branch, commit);
  entry.refs.tips.set(ref, commit);
  return { commit, branch };
}

async function commitTo(
  entry: Clone,
  token: string,
  asked: string | null,
  make: Make,
) {
  for (let attempt = 0; ; attempt++) {
    await ready(entry, token, true);
    const first = !entry.head;
    if (first) await emptyClone(entry);
    const ref = asked ?? branchRef(first ? "main" : entry.branch);
    const branch = ref.slice(branchRef("").length);
    if (ref !== branchRef(branch)) throw failure("Not a branch", 400);
    const run = reviewGit(entry, token);
    const commit = await make(
      run,
      first ? null : await tipOf(entry, token, ref),
    );
    try {
      await pushBranch(run, entry.url, commit, branch);
    } catch (error) {
      if ((error as { stale?: boolean }).stale && attempt === 0) continue;
      throw error;
    }
    if (first) entry.branch = branch;
    if (branch === entry.branch) {
      entry.head = commit;
      await git(entry.dir, ["update-ref", "refs/buzz/head", commit]);
    }
    return { commit, branch };
  }
}

/** The repository's branches and tags as the relay lists them now. */
async function refsRead(
  relay: string,
  query: URLSearchParams,
  header: string | undefined,
) {
  const { owner, dtag } = coordinate(query.get("owner"), query.get("dtag"));
  const token = tokenFor(header, repoUrl(relay, owner, dtag));
  const entry = clone(relay, owner, dtag);
  return exclusive(entry, async () => {
    await ready(entry, token, true);
    return listRefs(entry.refs);
  });
}

/** Starts a branch (`from` a branch or tag, else the default branch) or
 * deletes one still at `commit`, as the signed-in member: the relay decides
 * whether they may. The default branch is never deleted here. */
async function branchWrite(
  relay: string,
  request: IncomingMessage,
  action: "create" | "delete",
) {
  const body = await readJson(request);
  const { owner, dtag } = coordinate(body.owner, body.dtag);
  const ref = branchRef(String(body.name ?? ""));
  if (!isRefName(ref)) throw failure("Invalid branch name", 400);
  const from = refOf(body.from);
  const seen = String(body.commit ?? "").toLowerCase();
  if (action === "delete" && !gitHash.test(seen))
    throw failure("Invalid commit", 400);
  const token = tokenFor(
    request.headers.authorization,
    repoUrl(relay, owner, dtag),
  );
  const entry = clone(relay, owner, dtag);
  return exclusive(entry, async () => {
    await ready(entry, token, true);
    if (!entry.head) throw failure("The repository is empty", 404);
    const run = reviewGit(entry, token);
    const tips = entry.refs.tips;
    if (action === "create") {
      if (tips.has(ref)) throw failure("A branch has that name", 409);
      const commit = from ? await tipOf(entry, token, from) : entry.head;
      await createBranch(run, entry.url, String(body.name), commit);
      tips.set(ref, commit);
      return { name: body.name, commit };
    }
    if (ref === branchRef(entry.branch))
      throw failure("The default branch can't be deleted", 400);
    if (tips.get(ref) !== seen)
      throw Object.assign(
        failure(
          "The branch changed in the meantime. Check it, then try again.",
          409,
        ),
        {
          stale: true,
        },
      );
    await deleteBranch(run, entry.url, String(body.name), seen);
    tips.delete(ref);
    return { name: body.name };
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
  const token = tokenFor(
    request.headers.authorization,
    repoUrl(relay, owner, dtag),
  );
  const entry = clone(relay, owner, dtag);
  const ranged = request.headers.range !== undefined;
  const { size, body } = await exclusive(entry, async () => {
    // A blob is the same whenever it is read: no sync needed if the clone has it.
    await ready(entry, token, false);
    if (!(await hasObject(entry, oid))) await ready(entry, token, true);
    if (!(await hasObject(entry, oid))) throw failure("File not found", 404);
    const size = Number(
      (await git(entry.dir, ["cat-file", "-s", oid])).toString().trim(),
    );
    // A range (a video seeking) is read from a copy, so each seek starts at
    // its byte instead of decompressing the blob from its start again.
    if (ranged) {
      const copy = await blobCopy(entry, oid);
      return { size, body: (start: number) => fileBody(copy, start) };
    }
    return { size, body: blobBody(entry, oid) };
  });
  await sendEntry(request, response, {
    body,
    size,
    name: "file",
    type,
    download: false,
    cache: "private, max-age=31536000, immutable",
  });
}

/** The blob as `git cat-file` streams it. */
async function* blobBody(entry: Clone, oid: string): AsyncGenerator<Buffer> {
  const child = spawn("git", ["cat-file", "blob", oid], {
    cwd: entry.dir,
    env: gitEnv(undefined),
    stdio: ["ignore", "pipe", "ignore"],
  });
  const exit = new Promise<number | null>((resolve) => {
    child.on("error", () => resolve(-1));
    child.on("close", resolve);
  });
  try {
    yield* child.stdout as AsyncIterable<Buffer>;
    if ((await exit) !== 0)
      throw failure("Unable to run the repository command", 502);
  } finally {
    if (child.exitCode === null) child.kill();
  }
}

async function* fileBody(path: string, start: number): AsyncGenerator<Buffer> {
  const stream = createReadStream(path, { start, highWaterMark: 256 * 1024 });
  try {
    yield* stream as AsyncIterable<Buffer>;
  } finally {
    stream.destroy();
  }
}

/** The blob as a file beside the clone, for reading it as an archive (a zip
 * is read from its end) or by ranges; removed with the clone. */
async function blobCopy(entry: Clone, oid: string) {
  const dir = join(entry.dir, "buzz-archives");
  const path = join(dir, oid);
  if (await exists(path)) return path;
  await mkdir(dir, { recursive: true });
  const temporary = `${path}.${randomUUID()}`;
  const child = spawn("git", ["cat-file", "blob", oid], {
    cwd: entry.dir,
    env: gitEnv(undefined),
    stdio: ["ignore", "pipe", "ignore"],
  });
  const exit = new Promise<number | null>((resolve) => {
    child.on("error", () => resolve(-1));
    child.on("close", resolve);
  });
  try {
    await pipeline(child.stdout, createWriteStream(temporary));
    if ((await exit) !== 0)
      throw failure("Unable to run the repository command", 502);
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return path;
}

/** The archive a request names: its copy and its file name. */
async function repoArchive(
  relay: string,
  query: URLSearchParams,
  header: string | undefined,
) {
  const { owner, dtag } = coordinate(query.get("owner"), query.get("dtag"));
  const oid = (query.get("oid") ?? "").toLowerCase();
  const name = query.get("name") ?? "";
  if (!gitHash.test(oid) || !/^[^/\\\0]{1,255}$/.test(name))
    throw failure("Invalid file", 400);
  const token = tokenFor(header, repoUrl(relay, owner, dtag));
  const entry = clone(relay, owner, dtag);
  const file = await exclusive(entry, async () => {
    await ready(entry, token, false);
    if (!(await hasObject(entry, oid))) await ready(entry, token, true);
    if (!(await hasObject(entry, oid))) throw failure("File not found", 404);
    return blobCopy(entry, oid);
  });
  return { file, name };
}

async function archiveEntry(
  relay: string,
  query: URLSearchParams,
  request: IncomingMessage,
  response: ServerResponse,
) {
  const { file, name } = await repoArchive(
    relay,
    query,
    request.headers.authorization,
  );
  const path = query.get("entry") ?? "";
  const type = query.get("type") ?? "application/octet-stream";
  if (!TYPES.test(type)) throw failure("Invalid file", 400);
  const { size, body } = await readEntry(file, name, path);
  await sendEntry(request, response, {
    body,
    size,
    name: path.split("/").pop() ?? "file",
    type,
    download: query.has("download"),
    cache: "private, max-age=31536000, immutable",
  });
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
  const ref = refOf(query.get("ref"));
  const token = tokenFor(header, repoUrl(relay, owner, dtag));
  const entry = clone(relay, owner, dtag);
  return exclusive(entry, async () => {
    await ready(entry, token, true);
    const head =
      ref && entry.head ? await tipOf(entry, token, ref) : entry.head;
    if (!head) return { head: head ?? null, dates: {}, last: {} };
    if (entry.dates?.head !== head)
      entry.dates = { head, value: await readDates(entry, head) };
    return { head, ...entry.dates.value };
  });
}

/** `dates` at `head`: the history it reads only changes with the head. */
async function readDates(entry: Clone, head: string): Promise<Dates> {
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
        head,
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
  return { dates: result, last };
}

async function remove(entry: Clone) {
  clones.delete(entry.url);
  await Promise.allSettled([entry.queue, entry.history, entry.search]);
  await rm(entry.dir, { recursive: true, force: true });
}

async function evictBeyondLimit() {
  const byAge = [...clones.values()]
    .filter((entry) => entry.accepted)
    .sort((a, b) => a.used - b.used);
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

const REQUEST_BASE = "http://files.invalid";

function requestUrl(path = "/") {
  try {
    return new URL(path, REQUEST_BASE);
  } catch {
    throw failure("Invalid request", 400);
  }
}

/** A SQLite query is part of its request's address. */
const MAX_HEADERS = 256 * 1024;

async function answer(request: IncomingMessage, response: ServerResponse) {
  inFlight++;
  lastRequest = Date.now();
  let url = new URL("/", REQUEST_BASE);
  const origin = request.headers.origin;
  if (origin && ORIGINS.has(origin)) {
    response.setHeader("access-control-allow-origin", origin);
    response.setHeader(
      "access-control-expose-headers",
      "content-length, content-range, accept-ranges, x-preview-status, x-preview-location",
    );
  }
  response.setHeader("vary", "origin");
  try {
    url = requestUrl(request.url);
    const route = `${request.method} ${url.pathname}`;
    if (request.method === "OPTIONS") {
      response.writeHead(204, {
        "access-control-allow-methods": "GET, POST",
        "access-control-allow-headers": "authorization, range, content-type",
        "access-control-max-age": "600",
      });
      response.end();
    } else if (route === "GET /buzz-files/health")
      send(response, 200, { ok: true, clones: clones.size });
    else if (route === "GET /buzz-files/capabilities")
      send(response, 200, { archives: await archiveExtensions() });
    else if (route === "GET /buzz-files/archive/list") {
      const { file, name } = await repoArchive(
        relayFor(request),
        url.searchParams,
        request.headers.authorization,
      );
      send(response, 200, await listArchive(file, name));
    } else if (route === "GET /buzz-files/sqlite") {
      const { file } = await repoArchive(
        relayFor(request),
        url.searchParams,
        request.headers.authorization,
      );
      const handle = await open(file);
      try {
        await answerDatabase(
          response,
          url.searchParams,
          signerOf(request.headers.authorization),
          handle,
        );
      } finally {
        await handle.close();
      }
    } else if (route === "GET /buzz-files/media/sqlite") {
      await answerUpload(
        response,
        relayFor(request),
        url.searchParams,
        request.headers.authorization,
      );
    } else if (route === "POST /buzz-files/sqlite/stop") {
      stopReading(url.searchParams.get("job"));
      send(response, 200, { ok: true });
    } else if (route === "GET /buzz-files/archive/entry")
      await archiveEntry(
        relayFor(request),
        url.searchParams,
        request,
        response,
      );
    else if (route === "GET /buzz-files/snapshot")
      send(
        response,
        200,
        await snapshot(
          relayFor(request),
          url.searchParams,
          request.headers.authorization,
        ),
      );
    else if (route === "GET /buzz-files/compare")
      send(
        response,
        200,
        await compareRead(
          relayFor(request),
          url.searchParams,
          request.headers.authorization,
        ),
      );
    else if (route === "POST /buzz-files/merge")
      send(response, 200, await mergeWrite(relayFor(request), request));
    else if (route === "POST /buzz-files/save")
      send(
        response,
        200,
        await saveWrite(relayFor(request), url.searchParams, request),
      );
    else if (route === "POST /buzz-files/commit")
      send(
        response,
        200,
        await commitWrite(relayFor(request), url.searchParams, request),
      );
    else if (route === "GET /buzz-files/history")
      send(
        response,
        200,
        await historyRead(
          relayFor(request),
          url.searchParams,
          request.headers.authorization,
        ),
      );
    else if (route === "GET /buzz-files/change")
      send(
        response,
        200,
        await changeRead(
          relayFor(request),
          url.searchParams,
          request.headers.authorization,
        ),
      );
    else if (
      route === "GET /buzz-files/search" ||
      route === "GET /buzz-files/search/lines"
    )
      send(
        response,
        200,
        await searchRead(
          relayFor(request),
          url.searchParams,
          request.headers.authorization,
          route.endsWith("/lines")
            ? url.searchParams.getAll("path")
            : undefined,
        ),
      );
    else if (route === "GET /buzz-files/undo")
      send(
        response,
        200,
        await undoRead(
          relayFor(request),
          url.searchParams,
          request.headers.authorization,
        ),
      );
    else if (route === "GET /buzz-files/commit/progress")
      send(response, 200, {
        bytes: uploadedBytes(jobKey(url.searchParams) ?? ""),
      });
    else if (route === "POST /buzz-files/commit/cancel") {
      const key = jobKey(url.searchParams);
      if (key) cancelUpload(key);
      send(response, 200, { ok: true });
    } else if (route === "GET /buzz-files/refs")
      send(
        response,
        200,
        await refsRead(
          relayFor(request),
          url.searchParams,
          request.headers.authorization,
        ),
      );
    else if (route === "POST /buzz-files/branch")
      send(
        response,
        200,
        await branchWrite(relayFor(request), request, "create"),
      );
    else if (route === "POST /buzz-files/branch/delete")
      send(
        response,
        200,
        await branchWrite(relayFor(request), request, "delete"),
      );
    else if (route === "GET /buzz-files/blob")
      await blob(relayFor(request), url.searchParams, request, response);
    else if (route === "GET /buzz-files/dates")
      send(
        response,
        200,
        await dates(
          relayFor(request),
          url.searchParams,
          request.headers.authorization,
        ),
      );
    else if (
      !(await previewRoute(
        route,
        () => member(relayFor(request), request.headers.authorization),
        request,
        response,
      )) &&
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
            ? "Unable to load the repository."
            : reasonOf(error as Error),
        ...((error as { stale?: boolean }).stale ? { stale: true } : {}),
        ...((error as { exists?: boolean }).exists ? { exists: true } : {}),
        ...((error as { changed?: boolean }).changed ? { changed: true } : {}),
      });
    else response.destroy();
  } finally {
    inFlight--;
    lastRequest = Date.now();
  }
}

const server = createServer({ maxHeaderSize: MAX_HEADERS }, answer);

await mkdir(ROOT, { recursive: true, mode: 0o700 });
await clearRoot();
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => void stop(0));
setInterval(() => void sweep(), 60_000).unref();
if (env.LISTEN_FDS === "1") server.listen({ fd: 3 });
else if (env.BUZZ_FILES_SOCKET) {
  await rm(env.BUZZ_FILES_SOCKET, { force: true });
  server.listen(env.BUZZ_FILES_SOCKET);
} else server.listen(Number(env.BUZZ_FILES_PORT ?? 8091), "127.0.0.1");
console.log(
  `files: serving ${RELAY_LIST.join(", ")} repositories from ${ROOT}`,
);
