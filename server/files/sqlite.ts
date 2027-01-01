// SQLite databases in Files, read here on the server: only the pages of the
// file a question needs are read, so the database has no size cap. A Folder's
// is read where it is, a repository's from its copy beside the clone, and one
// attached to a message from a copy of the relay's upload.
//
// Each question is answered by a process of its own (sqlite-reader.ts), started
// at a low priority and killed when it takes too long, when its page stops it or
// is gone; a query can't be stopped from within. Only so many run at once, each
// with a cap on memory and on temporary disk, shared out between the people
// asking (turns.ts). Downloads have turns of their own: one runs as long as it
// is being fetched, and would keep others out.
//
// A database another program is changing has files beside it (`-wal` or
// `-journal`) with what isn't in it yet. It is copied with them first, so that
// nothing is written or locked in the Folder.
import { type ChildProcess, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { constants, createWriteStream, existsSync } from "node:fs";
import {
  copyFile,
  type FileHandle,
  mkdir,
  open,
  rm,
  statfs,
} from "node:fs/promises";
import type { ServerResponse } from "node:http";
import { join } from "node:path";
import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { fileURLToPath } from "node:url";
import { openChild, via } from "./anchored";
import { failure, quoted, send } from "./reply";
import { ROOT } from "./root";
import type { Question, Rows } from "./sqlite-types.ts";
import { createTurns, signerOf } from "./turns";

const env = process.env;
const GB = 1024 * 1024 * 1024;
/** What a reader may take; a download goes on as long as it is being read. */
const MAX_MS = Number(env.BUZZ_SQLITE_MAX_SECONDS ?? 30) * 1000;
const MAX_DOWNLOAD_MS = 60 * 60_000;
/** How long a download may wait for whoever fetches it to take more. */
const STALLED_MS = Number(env.BUZZ_SQLITE_STALLED_SECONDS ?? 60) * 1000;
/** After its rows are read, how long counting them all may take. */
const COUNT_MS = 3_000;
/** The largest temporary file of a query (a sort that doesn't fit in memory). */
const TEMPORARY = Number(env.BUZZ_SQLITE_MAX_TEMP_GB ?? 2) * GB;
const MIN_FREE = 1 * GB;
const MAX_ANSWER = 64 * 1024 * 1024;
const MAGIC = "SQLite format 3\0";

export const READ_SQLITE = "read-sqlite";
/** This file built is files.mjs, which starts as a reader when asked to; in
 * tests the reader is a program of its own. */
const PROGRAM = fileURLToPath(
  import.meta.url.endsWith(".ts")
    ? new URL("./sqlite-run.ts", import.meta.url)
    : import.meta.url,
);
const PRLIMIT = "/usr/bin/prlimit";

/** What the page is told, by the reader's word for what went wrong. */
const PROBLEMS: Record<string, [message: string, status: number]> = {
  empty: ["Write a SELECT query, then press Run", 422],
  several: ["Only one query can be run at a time", 422],
  writes: ["Only SELECT queries run here", 422],
  damaged: ["The database is damaged", 422],
  memory: ["This operation exceeds the server’s memory limit", 413],
  disk: ["This operation exceeds the server’s temporary storage limit", 413],
  moved: [
    "The file was modified while it was being opened. Try opening it again.",
    409,
  ],
  "no-column": ["The table changed since it was opened", 409],
  "no-row": ["This row is no longer there", 404],
  invalid: ["Invalid request", 400],
};

const jobs = new Map<string, () => void>();

const QUESTIONS = createTurns(Number(env.BUZZ_SQLITE_MAX_READERS ?? 4));
const DOWNLOADS = createTurns(Number(env.BUZZ_SQLITE_MAX_DOWNLOADS ?? 2));

/** Gives up on the question asked as `job`, a secret of the page that asked. */
export const stopReading = (job: string | null) => {
  if (job) jobs.get(job)?.();
};

/** Without a database, it settles a copy, whose size has no cap either. */
function start(question: unknown, database: number | "ignore"): ChildProcess {
  const temporary = join(ROOT, "sqlite");
  const program = [
    process.execPath,
    "--no-warnings",
    "--max-old-space-size=256",
    PROGRAM,
    READ_SQLITE,
  ];
  const [command = "", ...args] = [
    "nice",
    ...(database !== "ignore" && existsSync(PRLIMIT)
      ? [PRLIMIT, `--fsize=${TEMPORARY}`]
      : []),
    ...program,
  ];
  const child = spawn(command, args, {
    stdio: ["pipe", "pipe", "pipe", database],
    env: { PATH: env.PATH, SQLITE_TMPDIR: temporary },
  });
  child.stdin?.on("error", () => {});
  child.stdin?.end(JSON.stringify(question));
  return child;
}

async function problemOf(child: ChildProcess, said: Promise<string>) {
  const { kind, message } = JSON.parse((await said) || "{}") as {
    kind?: string;
    message?: string;
  };
  const known = PROBLEMS[kind ?? ""];
  if (known) return failure(...known);
  if (kind === "sql" && message) return quoted(message, 422);
  // Past its memory or its temporary disk, the system may end it.
  return child.signalCode
    ? failure(...(PROBLEMS.memory as [string, number]))
    : failure("Unable to read the database", 502);
}

/** Runs a reader until it ends, `stop` is called or its time is up. `line` is
 * given each answer as it comes and may return how long to wait for the next. */
async function read(
  question: unknown,
  database: number | "ignore",
  {
    person,
    onStop,
    line,
    into,
    limit = MAX_MS,
  }: {
    /** Whose question it is. */
    person: string;
    /** Told how to stop it, for as long as it runs. */
    onStop?: (stop: () => void) => void;
    line?: (answer: unknown) => number | undefined;
    /** Takes what the reader writes, until `ending`, and may stop it. */
    into?: (
      child: ChildProcess,
      ending: AbortSignal,
      stop: () => void,
    ) => Promise<void>;
    limit?: number;
  },
) {
  let ended: "stopped" | "late" | "enough" | undefined;
  let child: ChildProcess | undefined;
  const ending = new AbortController();
  const end = (why: typeof ended) => {
    ended ??= why;
    child?.kill("SIGKILL");
    ending.abort();
  };
  const stop = () => end("stopped");
  onStop?.(stop);
  const leave = await (into ? DOWNLOADS : QUESTIONS)(person);
  let timer: NodeJS.Timeout | undefined;
  try {
    if (ended) throw failure("Stopped", 499);
    await mkdir(join(ROOT, "sqlite"), { recursive: true, mode: 0o700 });
    child = start(question, database);
    const closed = new Promise<number | null>((resolve, reject) => {
      child?.on("error", reject);
      child?.on("close", resolve);
    });
    const said = text(child.stderr as NodeJS.ReadableStream);
    timer = setTimeout(() => end("late"), limit);
    if (into)
      await into(child, ending.signal, stop).catch((error) => {
        if (!ended) throw error;
      });
    else {
      let rest = "";
      let size = 0;
      child.stdout?.setEncoding("utf8");
      child.stdout?.on("data", (chunk: string) => {
        size += chunk.length;
        if (size > MAX_ANSWER) return end("enough");
        const lines = (rest + chunk).split("\n");
        rest = lines.pop() ?? "";
        for (const one of lines) {
          const next = line?.(JSON.parse(one));
          if (next === undefined) continue;
          clearTimeout(timer);
          timer = setTimeout(() => end("enough"), next);
        }
      });
    }
    const code = await closed;
    if (ended === "stopped") throw failure("Stopped", 499);
    if (ended === "late")
      throw failure(`Stopped after ${limit / 1000} seconds`, 504);
    if (code !== 0 && ended !== "enough") throw await problemOf(child, said);
  } finally {
    clearTimeout(timer);
    child?.kill("SIGKILL");
    leave();
  }
}

type Beside = { beside: FileHandle; name: string };
type Copy = {
  path: string;
  /** What it was a copy of. */
  stamp: string;
  at: number;
  used: number;
};
const copies = new Map<string, Promise<Copy>>();
/** A copy is good for this long, even of a database that changes all the time:
 * so its pages, and a big one, aren't copied at every step. */
const FRESH_MS = 30_000;
const UNUSED_MS = 10 * 60_000;

const stampOf = async (handle: FileHandle | null) => {
  if (!handle) return "";
  const { size, mtimeNs, ino } = await handle.stat({ bigint: true });
  return `${ino}:${size}:${mtimeNs}`;
};

/** The database's file as it is, or a copy with what is beside it put in. */
async function settled(
  handle: FileHandle,
  at: Beside | undefined,
  person: string,
): Promise<{ handle: FileHandle; close(): Promise<void>; stale?: true }> {
  const asIs = { handle, close: async () => {} };
  if (!at) return asIs;
  const parts: [string, FileHandle][] = [];
  try {
    for (const suffix of ["-wal", "-journal"]) {
      const part = await openChild(at.beside, `${at.name}${suffix}`);
      if (!part) continue;
      const info = await part.stat();
      if (info.isFile() && info.size) parts.push([suffix, part]);
      else await part.close();
    }
    if (!parts.length) return asIs;
    const { dev, ino } = await handle.stat();
    const key = `${dev}:${ino}`;
    const stamp = async () =>
      (
        await Promise.all(
          [handle, ...parts.map(([, part]) => part)].map(stampOf),
        )
      ).join(" ");
    const now = await stamp();
    let copy = copies.get(key);
    const kept = await copy?.catch(() => undefined);
    if (copies.get(key) !== copy) copy = copies.get(key);
    else if (!kept || (kept.stamp !== now && Date.now() - kept.at > FRESH_MS)) {
      copy = copied(handle, parts, stamp, person);
      copies.set(key, copy);
      copy.then(
        // Whoever was just given the old one opens it first.
        () => kept && setTimeout(() => void discard(kept), 10_000).unref(),
        () => copies.delete(key),
      );
    }
    const made = await copy?.catch((error) => {
      if ((error as { full?: true }).full) return undefined;
      throw error;
    });
    if (!made) return { ...asIs, stale: true };
    made.used = Date.now();
    const own = await open(join(made.path, "database"));
    return { handle: own, close: () => own.close() };
  } finally {
    for (const [, part] of parts) await part.close().catch(() => {});
  }
}

const discard = ({ path }: Copy) => rm(path, { recursive: true, force: true });

async function sizeOf(files: readonly FileHandle[]) {
  let size = 0;
  for (const file of files) size += (await file.stat()).size;
  return size;
}

/** Whether a copy of `size` bytes leaves the disk's free space floor. */
async function roomFor(size: number) {
  await mkdir(ROOT, { recursive: true, mode: 0o700 });
  const disk = await statfs(ROOT);
  const floor = Math.max(MIN_FREE, disk.blocks * disk.bsize * 0.05);
  return disk.bavail * disk.bsize - size > floor;
}

async function copied(
  handle: FileHandle,
  parts: readonly [string, FileHandle][],
  stamp: () => Promise<string>,
  person: string,
): Promise<Copy> {
  const size = await sizeOf([handle, ...parts.map(([, part]) => part)]);
  if (!(await roomFor(size)))
    throw Object.assign(failure("No room", 507), { full: true });
  const path = join(ROOT, "sqlite", randomUUID());
  await mkdir(path, { recursive: true, mode: 0o700 });
  const file = join(path, "database");
  try {
    // The database first: what is written into it while it is copied shows in
    // its time, and then it is copied again.
    for (let tries = 0; ; tries++) {
      const before = await stampOf(handle);
      await copyFile(via(handle), file, constants.COPYFILE_FICLONE);
      for (const [suffix, part] of parts)
        await copyFile(via(part), `${file}${suffix}`);
      if ((await stampOf(handle)) === before || tries === 3) break;
    }
    const of = await stamp();
    await read({ op: "settle", path: file }, "ignore", { person });
    return { path, stamp: of, at: Date.now(), used: Date.now() };
  } catch (error) {
    await rm(path, { recursive: true, force: true });
    throw error;
  }
}

setInterval(() => {
  for (const [key, copy] of copies)
    void copy.then(
      (made) => {
        if (Date.now() - made.used < UNUSED_MS || copies.get(key) !== copy)
          return;
        copies.delete(key);
        return discard(made);
      },
      () => {},
    );
}, 60_000).unref();

/** A database attached to a message: the relay's upload `blob`, copied here
 * while it is in use. An upload never changes, so neither does its copy. */
async function uploadCopy(url: string, token: string): Promise<Copy> {
  const response = await fetch(url, {
    headers: { Authorization: `Nostr ${token}` },
    redirect: "error",
  });
  if (!response.ok || !response.body) throw refusal(response.status);
  const size = Number(response.headers.get("content-length"));
  if (!(await roomFor(size))) {
    await response.body.cancel();
    throw failure("The server is out of space", 507);
  }
  const path = join(ROOT, "sqlite", randomUUID());
  await mkdir(path, { recursive: true, mode: 0o700 });
  try {
    await pipeline(
      Readable.fromWeb(response.body as NodeReadableStream),
      createWriteStream(join(path, "database")),
    );
  } catch (error) {
    await rm(path, { recursive: true, force: true });
    throw error;
  }
  return { path, stamp: "", at: Date.now(), used: Date.now() };
}

const refusal = (status: number) =>
  status === 401 || status === 403
    ? failure("You cannot open this file", 403)
    : status === 404
      ? failure("This file is no longer on the server", 404)
      : failure("Unable to load the file", 502);

/** Answers what `query` asks of an upload. The relay decides who may read it,
 * and is asked again each time, with the token the viewer signed for it. */
export async function answerUpload(
  response: ServerResponse,
  relay: string,
  query: URLSearchParams,
  header: string | undefined,
) {
  const blob = query.get("blob") ?? "";
  const token = header?.match(/^Nostr ([A-Za-z0-9+/=_-]+)$/)?.[1];
  if (!/^[0-9a-f]{64}(\.[a-z0-9]{1,8})?$/.test(blob))
    throw failure("Invalid file", 400);
  if (!token) throw failure("Sign-in required", 401);
  const url = `${relay}/media/${blob}`;
  const allowed = await fetch(url, {
    method: "HEAD",
    headers: { Authorization: `Nostr ${token}` },
    redirect: "error",
  });
  if (!allowed.ok) throw refusal(allowed.status);
  let copy = copies.get(url);
  if (!copy) {
    copy = uploadCopy(url, token);
    copies.set(url, copy);
    copy.catch(() => copies.delete(url));
  }
  const made = await copy;
  made.used = Date.now();
  const handle = await open(join(made.path, "database"));
  try {
    await answerDatabase(response, query, signerOf(header), handle);
  } finally {
    await handle.close();
  }
}

function questionIn(query: URLSearchParams): Question {
  try {
    const question = JSON.parse(query.get("q") ?? "") as Question;
    if (typeof question.op === "string") return question;
  } catch {
    // Said below.
  }
  throw failure("Invalid request", 400);
}

/** Answers what `person` asks in `query` of the database open as `handle`; `at`
 * is where it is, for one that can have changes beside it. */
export async function answerDatabase(
  response: ServerResponse,
  query: URLSearchParams,
  person: string,
  handle: FileHandle,
  at?: Beside,
) {
  const question = questionIn(query);
  const info = await handle.stat();
  if (!info.isFile()) throw failure("Not a file", 400);
  const start = Buffer.alloc(MAGIC.length);
  await handle.read(start, 0, start.length, 0);
  // An empty file is a database without tables.
  if (info.size && start.toString("latin1") !== MAGIC)
    throw failure("Not a SQLite database", 415);
  const job = query.get("job");
  let stop = () => {};
  const gone = () => stop();
  response.on("close", gone);
  if (job) jobs.set(job, gone);
  const onStop = (how: () => void) => {
    stop = how;
  };
  const source = await settled(handle, at, person);
  try {
    if (question.op === "csv" || question.op === "value") {
      await read(question, source.handle.fd, {
        person,
        onStop,
        limit: MAX_DOWNLOAD_MS,
        into: (child, ending, stop) =>
          download(response, child, query.get("as"), ending, stop),
      });
      // Not before the reader has ended well: what was cut short must not
      // look whole.
      response.end();
      return;
    }
    const answers: unknown[] = [];
    await read(question, source.handle.fd, {
      person,
      onStop,
      line: (answer) => {
        answers.push(answer);
        return question.op === "rows" ? COUNT_MS : undefined;
      },
    });
    if (question.op === "counts")
      return send(response, 200, {
        counts: Object.fromEntries(
          (answers as { table: string; count: number }[]).map((one) => [
            one.table,
            one.count,
          ]),
        ),
      });
    const [first, second] = answers as [Rows?, Partial<Rows>?];
    if (!first) throw failure("The answer is too large to show", 413);
    send(response, 200, {
      ...first,
      ...second,
      ...(source.stale ? { stale: true } : {}),
    });
  } finally {
    if (job) jobs.delete(job);
    response.off("close", gone);
    await source.close();
  }
}

/** Sends what the reader writes as a file, once it has begun: before that it
 * can still fail with a reason. */
async function download(
  response: ServerResponse,
  child: ChildProcess,
  name: string | null,
  ending: AbortSignal,
  stop: () => void,
) {
  const out = child.stdout;
  if (!out) return;
  await new Promise<void>((resolve) => {
    out.once("readable", resolve);
    out.once("end", resolve);
  });
  if (!out.readableLength) {
    // Nothing to send: it failed, or the value is empty.
    out.resume();
    const code =
      child.exitCode ??
      (await new Promise((resolve) => child.once("exit", resolve)));
    if (code !== 0) return;
  }
  response.writeHead(200, {
    "content-type": "application/octet-stream",
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name || "data")}`,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  // Otherwise it waits for a connection that takes nothing more.
  ending.addEventListener("abort", () => response.destroy());
  await pipeline(
    out,
    async function* (chunks: AsyncIterable<Buffer>) {
      for await (const chunk of chunks) {
        const stalled = setTimeout(stop, STALLED_MS);
        try {
          yield chunk;
        } finally {
          clearTimeout(stalled);
        }
      }
    },
    response,
    { end: false },
  );
}
