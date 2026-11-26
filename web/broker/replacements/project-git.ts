// Browser replacement for browser-host/project-git.mjs, which runs the `git`
// program. Same input and snapshot shape, read with isomorphic-git into a
// per-repository clone kept in IndexedDB, so later reads fetch only what is new.
// Read-only: no checkout, no hooks, no push, only the community's own relay.
import { Buffer } from "buffer";
import git, {
  type GitHttpRequest,
  type GitHttpResponse,
  type HttpClient,
} from "isomorphic-git";
import LightningFS from "@isomorphic-git/lightning-fs";
import { createTwoFilesPatch } from "diff";
import { finalizeEvent } from "nostr-tools";
import {
  parseGitRead,
  GIT_READ_BYTES,
} from "../../../src/features/repos/git.ts";

const TEXT_BYTES = 1024 * 1024;
const MAX_FILES = 20000;
const DEPTH = 101;
const DIR = "/repo";

type Snapshot = {
  head: string | null;
  commits: { hash: string; author: string; date: number; subject: string }[];
  files: { hash: string; size: number; path: string }[];
  readme: string | null;
  file: { path: string; content: string | null; size: number } | null;
  diff: string | null;
};

const failure = (message: string, status: number) =>
  Object.assign(new Error(message), { status });

/** One clone per repository; reads of the same repository run one at a time. */
const repositories = new Map<
  string,
  {
    fs: LightningFS;
    cache: object;
    queue: Promise<unknown>;
    sizes: Map<string, number>;
  }
>();

function repository(url: string) {
  let entry = repositories.get(url);
  if (!entry) {
    const name = `buzz-git-${Buffer.from(url).toString("base64url").slice(0, 80)}`;
    entry = {
      fs: new LightningFS(name),
      cache: {},
      queue: Promise.resolve(),
      sizes: new Map(),
    };
    repositories.set(url, entry);
  }
  return entry;
}

function http(url: string, key: Uint8Array, signal: AbortSignal): HttpClient {
  const tokens = new Map<string, string>();
  const token = (method: string) => {
    let value = tokens.get(method);
    if (!value) {
      const auth = finalizeEvent(
        {
          kind: 27235,
          created_at: Math.floor(Date.now() / 1000),
          content: "",
          tags: [
            ["u", url],
            ["method", method],
          ],
        },
        key,
      );
      value = `Nostr ${Buffer.from(JSON.stringify(auth)).toString("base64")}`;
      tokens.set(method, value);
    }
    return value;
  };
  return {
    async request({
      url: target,
      method = "GET",
      headers = {},
      body,
    }: GitHttpRequest): Promise<GitHttpResponse> {
      if (!target.startsWith(`${url}/`))
        throw failure("Repository redirected elsewhere", 502);
      const parts: Uint8Array<ArrayBuffer>[] = [];
      if (body) for await (const part of body) parts.push(part.slice());
      const response = await fetch(target, {
        method,
        headers: { ...headers, Authorization: token(method) },
        ...(parts.length ? { body: new Blob(parts) } : {}),
        redirect: "error",
        signal,
      });
      const bytes = new Uint8Array(await response.arrayBuffer());
      return {
        url: target,
        method,
        statusCode: response.status,
        statusMessage: response.statusText,
        headers: Object.fromEntries(response.headers.entries()),
        body: (async function* () {
          yield bytes;
        })(),
      };
    },
  };
}

async function exists(fs: LightningFS, path: string) {
  try {
    await fs.promises.stat(path);
    return true;
  } catch {
    return false;
  }
}

function text(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

const isoDate = (timestamp: number, offset: number) => {
  const sign = offset <= 0 ? "+" : "-";
  const minutes = Math.abs(offset);
  const zone = `${sign}${String(Math.floor(minutes / 60)).padStart(2, "0")}${String(minutes % 60).padStart(2, "0")}`;
  return `${new Date(timestamp * 1000).toUTCString()} ${zone}`;
};

async function show(
  fs: LightningFS,
  cache: object,
  oid: string,
): Promise<string> {
  const { commit } = await git.readCommit({ fs, dir: DIR, oid, cache });
  const header = [
    `commit ${oid}`,
    `Author:     ${commit.author.name} <${commit.author.email}>`,
    `AuthorDate: ${isoDate(commit.author.timestamp, commit.author.timezoneOffset)}`,
    `Commit:     ${commit.committer.name} <${commit.committer.email}>`,
    `CommitDate: ${isoDate(commit.committer.timestamp, commit.committer.timezoneOffset)}`,
    "",
    ...commit.message
      .trimEnd()
      .split("\n")
      .map((line) => `    ${line}`),
    "",
  ].join("\n");
  const parent = commit.parent[0];
  const trees = parent
    ? [git.TREE({ ref: parent }), git.TREE({ ref: oid })]
    : [git.TREE({ ref: oid })];
  const patches: string[] = [];
  await git.walk({
    fs,
    dir: DIR,
    cache,
    trees,
    map: async (path, entries) => {
      if (path === ".") return;
      const [before, after] = parent ? entries : [null, entries[0]];
      const [beforeType, afterType] = [
        await before?.type(),
        await after?.type(),
      ];
      if (beforeType === "tree" || afterType === "tree") return;
      const [beforeOid, afterOid] = [await before?.oid(), await after?.oid()];
      if (beforeOid === afterOid) return;
      const [a, b] = await Promise.all([
        beforeOid && before
          ? before.content()
          : Promise.resolve(new Uint8Array()),
        afterOid && after ? after.content() : Promise.resolve(new Uint8Array()),
      ]);
      const [aText, bText] = [
        text(a ?? new Uint8Array()),
        text(b ?? new Uint8Array()),
      ];
      const aName = beforeOid ? `a/${path}` : "/dev/null";
      const bName = afterOid ? `b/${path}` : "/dev/null";
      if (aText === null || bText === null) {
        patches.push(
          `diff --git a/${path} b/${path}\nBinary files ${aName} and ${bName} differ\n`,
        );
        return;
      }
      const patch = createTwoFilesPatch(
        aName,
        bName,
        aText,
        bText,
        undefined,
        undefined,
        { context: 3 },
      );
      patches.push(
        `diff --git a/${path} b/${path}\n${patch.split("\n").slice(1).join("\n")}`,
      );
    },
  });
  return `${header}\n${patches.join("")}`;
}

async function snapshot(
  fs: LightningFS,
  cache: object,
  sizes: Map<string, number>,
  head: string,
  read: ReturnType<typeof parseGitRead>,
  signal: AbortSignal,
): Promise<Snapshot> {
  const files: Snapshot["files"] = [];
  await git.walk({
    fs,
    dir: DIR,
    cache,
    trees: [git.TREE({ ref: head })],
    map: async (path, [entry]) => {
      if (path === "." || !entry) return;
      if ((await entry.type()) !== "blob") return;
      if (files.length >= MAX_FILES)
        throw failure("Repository tree exceeds the size limit", 502);
      const hash = await entry.oid();
      let size = sizes.get(hash);
      if (size === undefined) {
        size = (await entry.content())?.byteLength ?? 0;
        sizes.set(hash, size);
      }
      files.push({ hash, size, path });
    },
  });
  signal.throwIfAborted();
  const log = await git.log({ fs, dir: DIR, ref: head, depth: 100, cache });
  const commits = log.map(({ oid, commit }) => ({
    hash: oid,
    author: commit.author.name,
    date: commit.author.timestamp,
    subject: commit.message.split("\n")[0] ?? "",
  }));
  const content = async (file: Snapshot["files"][number] | undefined) => {
    if (!file || file.size > TEXT_BYTES) return null;
    const { blob } = await git.readBlob({
      fs,
      dir: DIR,
      oid: file.hash,
      cache,
    });
    return text(blob);
  };
  const selected = read.path
    ? files.find((file) => file.path === read.path)
    : undefined;
  if (read.path && !selected) throw failure("Repository file not found", 404);
  const readme = files.find((file) =>
    /^readme(?:\.md|\.txt|\.rst)?$/i.test(file.path),
  );
  const result: Snapshot = {
    head,
    commits,
    files,
    readme: await content(readme),
    file: selected
      ? {
          path: selected.path,
          content: await content(selected),
          size: selected.size,
        }
      : null,
    diff: read.commit ? await show(fs, cache, head) : null,
  };
  if (Buffer.byteLength(JSON.stringify(result)) > GIT_READ_BYTES)
    throw failure("Repository response exceeds the size limit", 502);
  return result;
}

export async function readProjectGit(request: {
  input: unknown;
  relay: string;
  key: Uint8Array;
  signal: AbortSignal;
}): Promise<Snapshot> {
  try {
    return await readRepository(request);
  } catch (error) {
    console.warn("Repository read failed:", error);
    throw error;
  }
}

async function readRepository({
  input,
  relay,
  key,
  signal,
}: {
  input: unknown;
  relay: string;
  key: Uint8Array;
  signal: AbortSignal;
}): Promise<Snapshot> {
  const read = parseGitRead(input);
  const url = `${relay}/git/${read.owner}/${read.dtag}.git`;
  const origin = new URL(url);
  if (
    !["https:", "http:"].includes(origin.protocol) ||
    origin.username ||
    origin.password
  )
    throw new Error("Invalid repository origin");
  const entry = repository(url);
  const run = entry.queue.then(async () => {
    const { fs, cache, sizes } = entry;
    const transport = http(url, key, signal);
    try {
      const info = await git.getRemoteInfo2({
        http: transport,
        url,
        protocolVersion: 1,
      });
      if (!info.refs?.length) {
        if (read.commit || read.path)
          throw failure("Repository revision or file not found", 404);
        return {
          head: null,
          commits: [],
          files: [],
          readme: null,
          file: null,
          diff: null,
        } satisfies Snapshot;
      }
      signal.throwIfAborted();
      if (!(await exists(fs, `${DIR}/.git`)))
        await git.clone({
          fs,
          http: transport,
          dir: DIR,
          url,
          depth: DEPTH,
          singleBranch: true,
          noCheckout: true,
          noTags: true,
          cache,
        });
      else
        await git.fetch({
          fs,
          http: transport,
          dir: DIR,
          url,
          depth: DEPTH,
          singleBranch: true,
          tags: false,
          cache,
        });
      signal.throwIfAborted();
      let head = await git
        .resolveRef({ fs, dir: DIR, ref: "FETCH_HEAD" })
        .catch(() => git.resolveRef({ fs, dir: DIR, ref: "HEAD" }));
      if (read.commit) {
        const known = await git
          .readCommit({ fs, dir: DIR, oid: read.commit, cache })
          .then(
            () => true,
            () => false,
          );
        if (!known) {
          await git.fetch({
            fs,
            http: transport,
            dir: DIR,
            url,
            ref: read.commit,
            depth: 1,
            singleBranch: true,
            tags: false,
            cache,
          });
          if (
            !(await git
              .readCommit({ fs, dir: DIR, oid: read.commit, cache })
              .then(
                () => true,
                () => false,
              ))
          )
            throw failure("Repository revision or file not found", 404);
        }
        head = read.commit;
      }
      return await snapshot(fs, cache, sizes, head, read, signal);
    } catch (error) {
      console.warn(
        `Repository read of ${read.owner.slice(0, 8)}…/${read.dtag} failed:`,
        error,
      );
      if ((error as { status?: number }).status) throw error;
      throw failure("Repository read failed", signal.aborted ? 503 : 502);
    }
  });
  entry.queue = run.catch(() => {});
  return run;
}
