// Archives in Files: listed, read one entry at a time and unpacked here, on
// the server, straight from a Folder's disk or a repository's clone. Nothing
// is unpacked to read one entry, and the archive itself has no size cap.
//
// zip, tar, gz and tgz are read by this file on Node's zlib. Every other
// format comes from the host's bsdtar (libarchive-tools), when it has one:
// its `--version` line says which (capabilities), `-tv` lists, `-xOq` reads
// one entry, and `-x` unpacks into a private folder beside the target, from
// which only regular files and folders are moved in. bsdtar only ever reads
// archives: never `@archive`, which makes it read the files an mtree names
// from this host, and an mtree is refused.
//
// Unpacking skips any entry whose path leaves the target (zip-slip), links,
// and devices, and never writes through a link. It stops at MAX_UNPACKED
// bytes, MAX_FILES files, MAX_DIRS folders, MAX_MINUTES or the disk's free
// space floor, or when cancelled; at most MAX_JOBS run at once; what it wrote
// stays, except for bsdtar formats, which land only once fully unpacked.
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  chmod,
  type FileHandle,
  lstat,
  mkdir,
  open,
  readdir,
  rename,
  rm,
  stat,
  statfs,
  lutimes,
} from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createInflateRaw } from "node:zlib";
import { openFolders, openPath, via } from "./anchored";
import { byteRange } from "./range";
import { failure, reasonOf } from "./reply";

const env = process.env;
const GB = 1024 * 1024 * 1024;
const MAX_UNPACKED = Number(env.BUZZ_ARCHIVE_MAX_UNPACKED_GB ?? 20) * GB;
const MAX_FILES = Number(env.BUZZ_ARCHIVE_MAX_FILES ?? 100_000);
const MAX_MINUTES = Number(env.BUZZ_ARCHIVE_MAX_MINUTES ?? 60);
/** Folders an unpacking may make, those its files imply included. */
const MAX_DIRS = Number(env.BUZZ_ARCHIVE_MAX_DIRS ?? 50_000);
/** Unpackings that run at once; the rest wait their turn (and may be
 * cancelled while they wait). */
const MAX_JOBS = Number(env.BUZZ_ARCHIVE_MAX_JOBS ?? 2);
/** The disk's free space an unpacking leaves: the relay and its database
 * share it. The larger of this and 5% of the disk. */
const MIN_FREE = Number(env.BUZZ_ARCHIVE_MIN_FREE_GB ?? 1) * GB;
/** Written bytes between two looks at the free space. */
const SPACE_EVERY = 64 * 1024 * 1024;
/** More entries than any real archive lists; stops a listing bomb. */
const MAX_ENTRIES = 500_000;
/** Longer names are left out of a listing: no real file has one, and each
 * would be held for as long as the listing is kept. */
const MAX_PATH = 4096;
/** A listing still running after this fails. It is not stopped when its
 * client leaves: other requests for the same archive may be waiting on it. */
const LIST_MS = 2 * 60_000;
const CHUNK = 256 * 1024;

const tooSlow = () => failure("This archive takes too long to read", 413);
const unreadable = (detail?: string) =>
  Object.assign(failure("Unable to read the archive", 422), {
    ...(detail ? { detail } : {}),
  });

export type ArchiveEntry = {
  path: string;
  type: "file" | "dir";
  size: number;
  /** Seconds since 1970. */
  modified: number;
  encrypted?: true;
};

type Format = "zip" | "tar" | "tgz" | "gz" | "bsdtar";

const BUILT_IN: Record<string, Format> = {
  zip: "zip",
  tar: "tar",
  tgz: "tgz",
  "tar.gz": "tgz",
  gz: "gz",
};

/** What a bsdtar reads, from its `--version` line: libarchive always reads
 * these, and the compressors the line names add tars packed with them. */
export function bsdtarFormats(version: string): string[] {
  if (!/\blibarchive \d/.test(version)) return [];
  const formats = ["7z", "rar", "iso", "cab", "cpio", "lha", "lzh"];
  if (/\bliblzma\//.test(version))
    formats.push("tar.xz", "txz", "tar.lzma", "tlz");
  if (/\bbz2lib\//.test(version)) formats.push("tar.bz2", "tbz", "tbz2");
  if (/\blibzstd\//.test(version)) formats.push("tar.zst", "tzst");
  if (/\bliblz4\//.test(version)) formats.push("tar.lz4");
  return formats;
}

let found: Promise<string[]> | undefined;

/** bsdtar's formats on this host; none without one. Asked once a process. */
function bsdtar() {
  found ??= new Promise((resolve) =>
    execFile("bsdtar", ["--version"], { timeout: 5_000 }, (error, stdout) =>
      resolve(error ? [] : bsdtarFormats(String(stdout))),
    ),
  );
  return found;
}

/** Every archive extension this server opens, longest first. */
export async function archiveExtensions() {
  return [...Object.keys(BUILT_IN), ...(await bsdtar())].sort(
    (a, b) => b.length - a.length || a.localeCompare(b),
  );
}

/** The archive extension `name` ends in, if this server opens it. */
async function extensionOf(name: string) {
  const lower = name.toLowerCase();
  return (await archiveExtensions()).find((ext) => lower.endsWith(`.${ext}`));
}

async function formatOf(name: string): Promise<Format> {
  const ext = await extensionOf(name);
  if (!ext) throw failure("This file is not an archive this server opens", 415);
  return BUILT_IN[ext] ?? "bsdtar";
}

/** The archive's name without its archive extension: a folder to unpack it
 * into, or a gz's one file. */
export async function stemOf(name: string) {
  const ext = await extensionOf(name);
  const stem = ext ? name.slice(0, -(ext.length + 1)) : name;
  return stem && !stem.startsWith(".") ? stem : "archive";
}

/** An entry's path as plain segments, or null if it would leave the folder
 * it's unpacked in. A leading `/` or `./` is dropped, as tar does. */
export function cleanPath(raw: string): string | null {
  const kept: string[] = [];
  for (const part of raw.replace(/\\/g, "/").split("/")) {
    if (part === "" || part === ".") continue;
    if (part === ".." || part.includes("\0")) return null;
    kept.push(part);
  }
  if (/^[a-zA-Z]:$/.test(kept[0] ?? "")) return null;
  return kept.length ? kept.join("/") : null;
}

const utf8 = new TextDecoder("utf-8", { fatal: true });
function text(bytes: Uint8Array) {
  try {
    return utf8.decode(bytes);
  } catch {
    return Buffer.from(bytes).toString("latin1");
  }
}

/* Reading bytes in order, from a file (where skipping is a seek) or a stream. */

abstract class Source {
  /** When reading must stop (a listing's deadline). */
  until = Number.POSITIVE_INFINITY;
  /** Up to `max` bytes, null at the end. */
  abstract next(max: number): Promise<Buffer | null>;
  abstract close(): void;

  protected check() {
    if (Date.now() > this.until) throw tooSlow();
  }

  /** `n` bytes, fewer only at the end. */
  async read(n: number) {
    this.check();
    const parts: Buffer[] = [];
    let got = 0;
    while (got < n) {
      const chunk = await this.next(n - got);
      if (!chunk) break;
      parts.push(chunk);
      got += chunk.length;
    }
    return parts.length === 1 ? (parts[0] as Buffer) : Buffer.concat(parts);
  }

  async skip(n: number) {
    for (let left = n; left > 0; ) {
      this.check();
      const chunk = await this.next(Math.min(left, CHUNK));
      if (!chunk) return;
      left -= chunk.length;
    }
  }
}

class FileSource extends Source {
  constructor(
    private handle: FileHandle,
    private at = 0,
  ) {
    super();
  }
  async next(max: number) {
    const buffer = Buffer.allocUnsafe(Math.min(max, CHUNK));
    const { bytesRead } = await this.handle.read(
      buffer,
      0,
      buffer.length,
      this.at,
    );
    this.at += bytesRead;
    return bytesRead ? buffer.subarray(0, bytesRead) : null;
  }
  override async skip(n: number) {
    this.at += n;
  }
  close() {
    void this.handle.close().catch(() => {});
  }
}

class StreamSource extends Source {
  private chunks: AsyncIterator<Buffer>;
  private left: Buffer | null = null;
  constructor(
    stream: AsyncIterable<Buffer>,
    private onClose: () => void,
  ) {
    super();
    this.chunks = stream[Symbol.asyncIterator]();
  }
  async next(max: number) {
    let chunk = this.left;
    this.left = null;
    if (!chunk?.length) {
      const read = await this.chunks.next();
      if (read.done) return null;
      chunk = read.value;
    }
    if (chunk.length > max) {
      this.left = chunk.subarray(max);
      return chunk.subarray(0, max);
    }
    return chunk;
  }
  close() {
    void this.chunks.return?.();
    this.onClose();
  }
}

/* tar: 512-byte headers, ustar and pax long names, GNU long names. */

type Record_ = {
  /** As the archive names it; `cleanPath` before using it. */
  path: string;
  type: "file" | "dir" | "other";
  size: number;
  modified: number;
  encrypted?: true;
  body(): AsyncGenerator<Buffer>;
};

function tarNumber(block: Buffer, at: number, length: number) {
  if ((block[at] ?? 0) & 0x80) {
    let value = (block[at] ?? 0) & 0x7f;
    for (let i = at + 1; i < at + length; i++)
      value = value * 256 + (block[i] ?? 0);
    return value;
  }
  const digits = block
    .toString("latin1", at, at + length)
    .replace(/\0.*$/s, "")
    .trim();
  return digits ? Number.parseInt(digits, 8) : 0;
}

function tarChecksumOk(block: Buffer) {
  let unsigned = 0;
  let signed = 0;
  for (let i = 0; i < 512; i++) {
    const byte = i >= 148 && i < 156 ? 32 : (block[i] ?? 0);
    unsigned += byte;
    signed += byte > 127 ? byte - 256 : byte;
  }
  const stored = tarNumber(block, 148, 8);
  return stored === unsigned || stored === signed;
}

function cString(block: Buffer, at: number, length: number) {
  const end = block.indexOf(0, at);
  return text(
    block.subarray(at, end < 0 || end > at + length ? at + length : end),
  );
}

function paxRecords(data: Buffer) {
  const values: Record<string, string> = {};
  for (let at = 0; at < data.length; ) {
    const space = data.indexOf(32, at);
    const length = Number(data.toString("latin1", at, space));
    if (space < 0 || !Number.isSafeInteger(length) || length <= 0) break;
    const record = data.toString("utf8", space + 1, at + length - 1);
    const equals = record.indexOf("=");
    if (equals > 0) values[record.slice(0, equals)] = record.slice(equals + 1);
    at += length;
  }
  return values;
}

const padding = (size: number) => (512 - (size % 512)) % 512;

async function* walkTar(source: Source): AsyncGenerator<Record_> {
  let longName: string | null = null;
  let local: Record<string, string> = {};
  let global: Record<string, string> = {};
  for (;;) {
    const block = await source.read(512);
    if (block.length === 0) return;
    if (block.length < 512) throw unreadable("the archive ends early");
    if (block.every((byte) => byte === 0)) return;
    if (!tarChecksumOk(block)) throw unreadable("not a tar archive");
    const flag = String.fromCharCode(block[156] ?? 0);
    let size = tarNumber(block, 124, 12);
    if ("xgLK".includes(flag) && flag !== "\0") {
      if (size > 64 * 1024 * 1024) throw unreadable("an oversized header");
      const data = await source.read(size);
      await source.skip(padding(size));
      if (flag === "x") local = paxRecords(data);
      else if (flag === "g") global = { ...global, ...paxRecords(data) };
      else if (flag === "L") longName = cString(data, 0, data.length);
      continue;
    }
    const values = { ...global, ...local };
    local = {};
    const ustar = block.toString("latin1", 257, 263) === "ustar\0";
    const prefix = ustar ? cString(block, 345, 155) : "";
    const name = cString(block, 0, 100);
    const path =
      values.path ?? longName ?? (prefix ? `${prefix}/${name}` : name);
    longName = null;
    if (values.size !== undefined) size = Number(values.size);
    const modified = Math.floor(
      values.mtime !== undefined
        ? Number(values.mtime)
        : tarNumber(block, 136, 12),
    );
    let type: Record_["type"] =
      flag === "5"
        ? "dir"
        : flag === "0" || flag === "\0" || flag === "7"
          ? "file"
          : "other";
    // Old tars mark a directory only with its trailing slash.
    if (type === "file" && path.endsWith("/")) type = "dir";
    const state = { left: size };
    yield {
      path,
      type,
      size: type === "file" ? size : 0,
      modified,
      async *body() {
        while (state.left > 0) {
          const chunk = await source.next(Math.min(state.left, CHUNK));
          if (!chunk) throw unreadable("the archive ends early");
          state.left -= chunk.length;
          yield chunk;
        }
      },
    };
    await source.skip(state.left + padding(size));
  }
}

/* zip: the central directory from the end of the file, ZIP64 included;
 * entries stored or deflated (anything else through bsdtar). */

type ZipEntry = {
  raw: string;
  dir: boolean;
  link: boolean;
  method: number;
  encrypted: boolean;
  compressed: number;
  size: number;
  offset: number;
  modified: number;
};

async function readAt(handle: FileHandle, at: number, length: number) {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buffer, 0, length, at);
  if (bytesRead < length) throw unreadable("the archive ends early");
  return buffer;
}

function dosTime(date: number, time: number) {
  return Math.floor(
    new Date(
      ((date >> 9) & 0x7f) + 1980,
      ((date >> 5) & 0xf) - 1,
      date & 0x1f,
      time >> 11,
      (time >> 5) & 0x3f,
      (time & 0x1f) * 2,
    ).getTime() / 1000,
  );
}

async function zipDirectory(handle: FileHandle, fileSize: number) {
  const tailLength = Math.min(fileSize, 65_557 + 20);
  const tail = await readAt(handle, fileSize - tailLength, tailLength);
  let end = -1;
  for (let i = tail.length - 22; i >= 0; i--)
    if (tail.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw unreadable("not a zip archive");
  let count = tail.readUInt16LE(end + 10);
  let length = tail.readUInt32LE(end + 12);
  let offset = tail.readUInt32LE(end + 16);
  if (
    end >= 20 &&
    tail.readUInt32LE(end - 20) === 0x07064b50 &&
    (count === 0xffff || length === 0xffffffff || offset === 0xffffffff)
  ) {
    const record = await readAt(
      handle,
      Number(tail.readBigUInt64LE(end - 20 + 8)),
      56,
    );
    if (record.readUInt32LE(0) !== 0x06064b50)
      throw unreadable("bad ZIP64 end");
    count = Number(record.readBigUInt64LE(32));
    length = Number(record.readBigUInt64LE(40));
    offset = Number(record.readBigUInt64LE(48));
  }
  if (count > MAX_ENTRIES || offset + length > fileSize)
    throw unreadable("a damaged central directory");
  const directory = await readAt(handle, offset, length);
  const entries: ZipEntry[] = [];
  for (let at = 0, n = 0; n < count; n++) {
    if (directory.readUInt32LE(at) !== 0x02014b50)
      throw unreadable("a damaged central directory");
    const madeBy = directory.readUInt16LE(at + 4);
    const flags = directory.readUInt16LE(at + 8);
    const method = directory.readUInt16LE(at + 10);
    const time = directory.readUInt16LE(at + 12);
    const date = directory.readUInt16LE(at + 14);
    let compressed = directory.readUInt32LE(at + 20);
    let size = directory.readUInt32LE(at + 24);
    const nameLength = directory.readUInt16LE(at + 28);
    const extraLength = directory.readUInt16LE(at + 30);
    const commentLength = directory.readUInt16LE(at + 32);
    const attributes = directory.readUInt32LE(at + 38);
    let local = directory.readUInt32LE(at + 42);
    const nameBytes = directory.subarray(at + 46, at + 46 + nameLength);
    let raw = flags & 0x800 ? nameBytes.toString("utf8") : text(nameBytes);
    let modified = dosTime(date, time);
    const extra = directory.subarray(
      at + 46 + nameLength,
      at + 46 + nameLength + extraLength,
    );
    for (let e = 0; e + 4 <= extra.length; ) {
      const id = extra.readUInt16LE(e);
      const data = extra.subarray(e + 4, e + 4 + extra.readUInt16LE(e + 2));
      if (id === 0x0001) {
        let p = 0;
        const wide = () => {
          const value = Number(data.readBigUInt64LE(p));
          p += 8;
          return value;
        };
        if (size === 0xffffffff && p + 8 <= data.length) size = wide();
        if (compressed === 0xffffffff && p + 8 <= data.length)
          compressed = wide();
        if (local === 0xffffffff && p + 8 <= data.length) local = wide();
      } else if (id === 0x5455 && data.length >= 5 && (data[0] ?? 0) & 1)
        modified = data.readUInt32LE(1);
      else if (id === 0x7075 && data.length > 5)
        raw = data.subarray(5).toString("utf8");
      e += 4 + data.length;
    }
    const unix = madeBy >> 8 === 3 ? attributes >>> 16 : 0;
    entries.push({
      raw,
      dir: raw.endsWith("/") || (unix & 0o170000) === 0o040000,
      link: (unix & 0o170000) === 0o120000,
      method,
      encrypted: (flags & 1) === 1,
      compressed,
      size,
      offset: local,
      modified,
    });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function* zipBody(file: string, entry: ZipEntry): AsyncGenerator<Buffer> {
  if (entry.encrypted) throw failure("This file is encrypted", 415);
  if (entry.method !== 0 && entry.method !== 8) {
    if ((await bsdtar()).length) yield* bsdtarEntry(file, entry.raw);
    else throw failure("This file's compression is not supported", 415);
    return;
  }
  const handle = await open(file, "r");
  let start: number;
  try {
    const header = await readAt(handle, entry.offset, 30);
    if (header.readUInt32LE(0) !== 0x04034b50)
      throw unreadable("a damaged entry");
    start =
      entry.offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
  } finally {
    await handle.close();
  }
  if (!entry.compressed) return;
  const raw = createReadStream(file, {
    start,
    end: start + entry.compressed - 1,
    highWaterMark: CHUNK,
  });
  if (entry.method === 0) {
    try {
      yield* raw;
    } finally {
      raw.destroy();
    }
    return;
  }
  const inflate = createInflateRaw();
  raw.on("error", (error) => inflate.destroy(error));
  raw.pipe(inflate);
  try {
    yield* inflate;
  } finally {
    raw.destroy();
    inflate.destroy();
  }
}

/* gz: one file, gunzipped as it streams. */

function gunzipped(file: string) {
  const raw = createReadStream(file, { highWaterMark: CHUNK });
  const gunzip = createGunzip();
  raw.on("error", (error) => gunzip.destroy(error));
  raw.pipe(gunzip);
  return {
    stream: gunzip as AsyncIterable<Buffer>,
    close: () => {
      raw.destroy();
      gunzip.destroy();
    },
  };
}

/* bsdtar */

const BSDTAR_ENV = { ...env, LC_ALL: "C.UTF-8", TZ: "UTC" };

/** A bsdtar run's output as it comes; throws if it fails or is still
 * running at `until`. */
async function* bsdtarRun(
  args: string[],
  until = Number.POSITIVE_INFINITY,
): AsyncGenerator<Buffer> {
  const child = spawn("bsdtar", args, {
    env: BSDTAR_ENV,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let late = false;
  const timer = Number.isFinite(until)
    ? setTimeout(
        () => {
          late = true;
          child.kill();
        },
        Math.max(0, until - Date.now()),
      )
    : undefined;
  let stderr = "";
  child.stderr.on("data", (data) => {
    if (stderr.length < 4096) stderr += data;
  });
  const exit = new Promise<number | null>((resolve) => {
    child.on("error", () => resolve(-1));
    child.on("close", resolve);
  });
  try {
    yield* child.stdout as AsyncIterable<Buffer>;
    const code = await exit;
    if (late) throw tooSlow();
    if (code !== 0) throw unreadable(stderr.trim());
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null) child.kill();
  }
}

/** `-xOq` takes a pattern: these characters stand for themselves. */
const literal = (path: string) => path.replace(/[\\*?[]/g, "\\$&");

function bsdtarEntry(file: string, raw: string) {
  return bsdtarRun(["-xOqf", file, "--", literal(raw)]);
}

/** `\\`, `\n` and the like, and `\ooo` bytes, as bsdtar escapes names. */
function bsdtarName(name: string) {
  const bytes: number[] = [];
  const named: Record<string, number> = {
    a: 7,
    b: 8,
    f: 12,
    n: 10,
    r: 13,
    t: 9,
    v: 11,
    "\\": 92,
  };
  for (let i = 0; i < name.length; ) {
    const octal = name.slice(i).match(/^\\([0-7]{3})/);
    if (octal) {
      bytes.push(Number.parseInt(octal[1] as string, 8));
      i += 4;
    } else if (name[i] === "\\" && named[name[i + 1] ?? ""] !== undefined) {
      bytes.push(named[name[i + 1] as string] as number);
      i += 2;
    } else {
      const char = name.codePointAt(i) as number;
      const width = char > 0xffff ? 2 : 1;
      bytes.push(...Buffer.from(name.slice(i, i + width), "utf8"));
      i += width;
    }
  }
  return text(Uint8Array.from(bytes));
}

const MONTHS = "JanFebMarAprMayJunJulAugSepOctNovDec";
/** mode, links, uid, gid, size, date, name: owners are numbers
 * (`--numeric-owner`), so no field but the name holds a space. */
const LISTED =
  /^([-dlbcpsh][-rwxsStTl+.@]{9,})\s+\d+\s+\S+\s+\S+\s+(\d+)\s+([A-Z][a-z]{2}) +(\d{1,2}) +(?:(\d{4})|(\d\d):(\d\d)) (.*)$/;

/** One `bsdtar -tv --numeric-owner` line (LC_ALL=C.UTF-8, TZ=UTC); null for
 * links. */
export function bsdtarLine(line: string, now = Date.now()) {
  const match = line.match(LISTED);
  if (!match) return null;
  const [, mode = "", size, month = "", day, year, hour, minute, rest = ""] =
    match;
  if (mode.startsWith("l") || / link to /.test(rest)) return null;
  const monthIndex = MONTHS.indexOf(month) / 3;
  let at = Date.UTC(
    Number(year ?? new Date(now).getUTCFullYear()),
    monthIndex,
    Number(day),
    Number(hour ?? 0),
    Number(minute ?? 0),
  );
  // Recent dates leave out the year: this one, unless that's still ahead.
  if (!year && at > now + 86_400_000)
    at = Date.UTC(
      new Date(now).getUTCFullYear() - 1,
      monthIndex,
      Number(day),
      Number(hour ?? 0),
      Number(minute ?? 0),
    );
  const raw = bsdtarName(rest);
  return {
    raw,
    type: (mode.startsWith("d") || raw.endsWith("/")
      ? "dir"
      : mode.startsWith("-")
        ? "file"
        : "other") as Record_["type"],
    size: Number(size),
    modified: Math.floor(at / 1000),
  };
}

/** The listing's entries as bsdtar prints them, line by line; a line too
 * long to be a usable entry is skipped unread. */
async function* bsdtarList(file: string, until: number) {
  const longest = MAX_PATH * 4 + 256;
  let mtree = false;
  let rest = Buffer.alloc(0);
  let skipping = false;
  const take = (line: Buffer) => {
    const text = line.toString("utf8");
    if (/^Archive Format: mtree\b/.test(text)) mtree = true;
    return text ? bsdtarLine(text) : null;
  };
  for await (const chunk of bsdtarRun(
    ["-tvvvf", file, "--numeric-owner"],
    until,
  )) {
    let data = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    for (let end = data.indexOf(10); end >= 0; end = data.indexOf(10)) {
      const entry = skipping ? null : take(data.subarray(0, end));
      skipping = false;
      if (entry) yield entry;
      data = data.subarray(end + 1);
    }
    rest = Buffer.from(data);
    if (rest.length > longest) {
      rest = Buffer.alloc(0);
      skipping = true;
    }
  }
  const last = skipping ? null : take(rest);
  if (mtree) throw failure("This archive format is not supported", 415);
  if (last) yield last;
}

/* One archive, opened: its entries by clean path, kept briefly so browsing
 * and opening one doesn't read it again. */

type Item = ArchiveEntry & {
  /** As the archive names it. */
  raw: string;
  zip?: ZipEntry;
};

type Opened = { format: Format; items: Map<string, Item> };

const OPEN_MS = 5 * 60_000;
const kept = new Map<string, { at: number; opened: Promise<Opened> }>();

/** Every record of the archive in order, its body readable as it comes. */
async function* records(
  file: string,
  format: Format,
  name: string,
  until = Number.POSITIVE_INFINITY,
): AsyncGenerator<Record_> {
  if (format === "zip") {
    const handle = await open(file, "r");
    let entries: ZipEntry[];
    try {
      entries = await zipDirectory(handle, (await handle.stat()).size);
    } finally {
      await handle.close();
    }
    for (const entry of entries)
      yield {
        path: entry.raw,
        type: entry.link ? "other" : entry.dir ? "dir" : "file",
        size: entry.dir ? 0 : entry.size,
        modified: entry.modified,
        ...(entry.encrypted ? { encrypted: true as const } : {}),
        body: () => zipBody(file, entry),
      };
    return;
  }
  if (format === "gz") {
    const info = await stat(file);
    let size = 0;
    if (info.size >= 18) {
      const handle = await open(file, "r");
      try {
        size = (await readAt(handle, info.size - 4, 4)).readUInt32LE(0);
      } finally {
        await handle.close();
      }
    }
    yield {
      path: await stemOf(name),
      type: "file",
      size,
      modified: Math.floor(info.mtimeMs / 1000),
      async *body() {
        const { stream, close } = gunzipped(file);
        try {
          yield* stream;
        } finally {
          close();
        }
      },
    };
    return;
  }
  if (format === "bsdtar")
    throw new Error("bsdtar formats are read by bsdtar itself");
  let source: Source;
  if (format === "tar") source = new FileSource(await open(file, "r"));
  else {
    const { stream, close } = gunzipped(file);
    source = new StreamSource(stream, close);
  }
  source.until = until;
  try {
    yield* walkTar(source);
  } finally {
    source.close();
  }
}

async function readArchive(file: string, name: string): Promise<Opened> {
  const format = await formatOf(name);
  const items = new Map<string, Item>();
  const until = Date.now() + LIST_MS;
  const add = (item: Item) => {
    if (Buffer.byteLength(item.raw) > MAX_PATH) return;
    if (items.size >= MAX_ENTRIES)
      throw failure("This archive has too many entries to show", 413);
    items.set(item.path, item);
  };
  if (format === "bsdtar") {
    for await (const entry of bsdtarList(file, until)) {
      const path = cleanPath(entry.raw);
      if (path && entry.type !== "other")
        add({
          path,
          raw: entry.raw,
          type: entry.type,
          size: entry.size,
          modified: entry.modified,
        });
    }
    return { format, items };
  }
  if (format === "zip") {
    const handle = await open(file, "r");
    try {
      for (const zip of await zipDirectory(
        handle,
        (await handle.stat()).size,
      )) {
        const path = cleanPath(zip.raw);
        if (!path || zip.link) continue;
        add({
          path,
          raw: zip.raw,
          type: zip.dir ? "dir" : "file",
          size: zip.dir ? 0 : zip.size,
          modified: zip.modified,
          ...(zip.encrypted ? { encrypted: true as const } : {}),
          zip,
        });
      }
    } finally {
      await handle.close();
    }
    return { format, items };
  }
  for await (const record of records(file, format, name, until)) {
    const path = cleanPath(record.path);
    if (path && record.type !== "other")
      add({
        path,
        raw: record.path,
        type: record.type,
        size: record.size,
        modified: record.modified,
      });
  }
  return { format, items };
}

async function opened(file: string, name: string) {
  const info = await stat(file);
  // By the file itself: a path may be an open handle's, and those numbers
  // are reused.
  const key = `${info.dev}:${info.ino}\0${name}\0${info.size}\0${info.mtimeMs}`;
  const now = Date.now();
  for (const [at, entry] of kept) if (now - entry.at > OPEN_MS) kept.delete(at);
  let entry = kept.get(key);
  if (!entry) {
    entry = { at: now, opened: readArchive(file, name) };
    kept.set(key, entry);
    entry.opened.catch(() => kept.delete(key));
  }
  return entry.opened;
}

/** The archive's entries, folders included. */
export async function listArchive(file: string, name: string) {
  const { items } = await opened(file, name);
  return {
    entries: [...items.values()].map(
      ({ path, type, size, modified, encrypted }) => ({
        path,
        type,
        size,
        modified,
        ...(encrypted ? { encrypted } : {}),
      }),
    ),
  };
}

/** One file of the archive, as it comes. */
export async function readEntry(file: string, name: string, path: string) {
  const { format, items } = await opened(file, name);
  const item = items.get(path);
  if (item?.type !== "file") throw failure("No such file in the archive", 404);
  if (item.encrypted) throw failure("This file is encrypted", 415);
  const size = format === "gz" ? undefined : item.size;
  if (item.zip) return { size, body: zipBody(file, item.zip) };
  if (format === "bsdtar") return { size, body: bsdtarEntry(file, item.raw) };
  return {
    size,
    body: (async function* () {
      for await (const record of records(file, format, name))
        if (record.type === "file" && cleanPath(record.path) === path) {
          yield* record.body();
          return;
        }
      throw failure("No such file in the archive", 404);
    })(),
  };
}

/** `body` with its first chunk read, so a failure before any byte is still
 * an error status. */
async function primed(body: AsyncGenerator<Buffer>) {
  const first = await body.next();
  return (async function* () {
    if (first.done) return;
    yield first.value;
    yield* body;
  })();
}

async function* slice(body: AsyncIterable<Buffer>, start: number, end: number) {
  let at = 0;
  for await (const chunk of body) {
    const from = Math.max(0, start - at);
    const to = Math.min(chunk.length, end + 1 - at);
    if (to > from) yield chunk.subarray(from, to);
    at += chunk.length;
    if (at > end) return;
  }
}

/** `body` cut to `length` bytes; failing if it has fewer, so a response
 * that announced its length is never short or long. */
async function* exactly(body: AsyncIterable<Buffer>, length: number) {
  let left = length;
  for await (const chunk of body) {
    if (chunk.length >= left) {
      if (left) yield chunk.subarray(0, left);
      return;
    }
    left -= chunk.length;
    yield chunk;
  }
  if (left > 0) throw failure("The file ends early", 502);
}

/** Sends one entry, with byte ranges when its size is known. A `body`
 * given as a function is asked to start at the range's first byte (a file it
 * can seek in); otherwise the range is cut from the whole body. */
export async function sendEntry(
  request: IncomingMessage,
  response: ServerResponse,
  {
    body,
    size,
    name,
    type,
    download,
    cache,
    modified,
  }: {
    body: AsyncGenerator<Buffer> | ((start: number) => AsyncGenerator<Buffer>);
    size: number | undefined;
    name: string;
    type: string;
    download: boolean;
    cache: string;
    modified?: Date | undefined;
  },
) {
  const range =
    size === undefined ? null : byteRange(request.headers.range, size);
  const offset = typeof body === "function" ? (range?.start ?? 0) : 0;
  const stream = typeof body === "function" ? body(offset) : body;
  try {
    await sendBody(response, {
      body: stream,
      offset,
      range,
      size,
      name,
      type,
      download,
      cache,
      modified,
    });
  } finally {
    // A client gone before the stream started never reaches the body, so its
    // bsdtar or file stays open; ending it here frees them. Not awaited: the
    // body may still be mid-read, and an async generator queues the return.
    void stream.return(undefined).catch(() => {});
  }
}

async function sendBody(
  response: ServerResponse,
  {
    body,
    offset,
    range,
    size,
    name,
    type,
    download,
    cache,
    modified,
  }: {
    body: AsyncGenerator<Buffer>;
    offset: number;
    range: { start: number; end: number } | null;
    size: number | undefined;
    name: string;
    type: string;
    download: boolean;
    cache: string;
    modified?: Date | undefined;
  },
) {
  const ready = await primed(
    range
      ? exactly(
          slice(body, range.start - offset, range.end - offset),
          range.end - range.start + 1,
        )
      : size === undefined
        ? body
        : exactly(body, size),
  );
  const headers: Record<string, string | number> = {
    "content-type": download ? "application/octet-stream" : type,
    "cache-control": cache,
    "x-content-type-options": "nosniff",
    ...(size === undefined ? {} : { "accept-ranges": "bytes" }),
    ...(modified ? { "last-modified": modified.toUTCString() } : {}),
    ...(download
      ? {
          "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
        }
      : {}),
  };
  if (range && size !== undefined)
    response.writeHead(206, {
      ...headers,
      "content-range": `bytes ${range.start}-${range.end}/${size}`,
      "content-length": range.end - range.start + 1,
    });
  else
    response.writeHead(200, {
      ...headers,
      ...(size === undefined ? {} : { "content-length": size }),
    });
  await pipeline(Readable.from(ready), response);
}

/* Unpacking */

const exists = (path: string) =>
  lstat(path).then(
    () => true,
    () => false,
  );

/** "name (2).ext", the first free name in `dir`. */
export async function freeIn(dir: string, name: string) {
  if (!(await exists(join(dir, name)))) return name;
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 2; ; n++) {
    const candidate = `${stem} (${n})${ext}`;
    if (!(await exists(join(dir, candidate)))) return candidate;
  }
}

const reserved = (part: string) => part.startsWith(".buzz-upload-");

/** How many of the archive's files are already in `into`, and the first
 * MAX_CLASHES of them. Folders are looked up through open handles, never
 * through a link. */
const MAX_CLASHES = 500;
export async function clashes(file: string, name: string, into: string) {
  const { items } = await opened(file, name);
  const base = await openPath(into, true);
  if (!base) throw failure("Not a folder", 400);
  let count = 0;
  const files: string[] = [];
  // Archives list a folder's files together: its handle is kept for them.
  let held = null as { path: string; dir: FileHandle | null } | null;
  try {
    for (const item of items.values()) {
      if (item.type !== "file") continue;
      const parts = item.path.split("/");
      const leaf = parts.pop() as string;
      const path = parts.join("/");
      if (held?.path !== path) {
        await held?.dir?.close();
        held = { path, dir: await openFolders(base, parts, false) };
      }
      if (!held.dir) continue;
      const info = await lstat(via(held.dir, leaf)).catch(() => null);
      if (!info || info.isDirectory()) continue;
      count++;
      if (files.length < MAX_CLASHES) files.push(item.path);
    }
  } finally {
    await held?.dir?.close();
    await base.close();
  }
  return { clashes: count, files };
}

export type Progress = { files: number; bytes: number; skipped: number };

const tooMany = () =>
  failure(`The archive has more than ${MAX_FILES} files`, 413);
const tooManyDirs = () =>
  failure(`The archive has more than ${MAX_DIRS} folders`, 413);
const diskFull = () => failure("Extraction Paused: Low Disk Space.", 507);

/** Whether the disk holding `path` has less free space than unpackings
 * must leave. */
async function lowOnSpace(path: string) {
  const disk = await statfs(path);
  const floor = Math.max(MIN_FREE, disk.blocks * disk.bsize * 0.05);
  return disk.bavail * disk.bsize < floor;
}

/** The distinct folders `path` (a file's when `file`) makes, counted into
 * `dirs`; throws past MAX_DIRS. */
function countDirs(dirs: Set<string>, path: string, file: boolean) {
  const parts = path.split("/");
  for (let at = file ? parts.length - 1 : parts.length; at > 0; at--) {
    const dir = parts.slice(0, at).join("/");
    if (dirs.has(dir)) break;
    dirs.add(dir);
  }
  if (dirs.size > MAX_DIRS) throw tooManyDirs();
}

let running = 0;
const waiting: (() => void)[] = [];

/** A turn among MAX_JOBS unpackings; its release lets the next one in. */
async function turn(signal: AbortSignal) {
  while (running >= MAX_JOBS) {
    signal.throwIfAborted();
    await new Promise<void>((resolve) => {
      const go = () => {
        signal.removeEventListener("abort", go);
        const at = waiting.indexOf(go);
        if (at >= 0) waiting.splice(at, 1);
        resolve();
      };
      waiting.push(go);
      signal.addEventListener("abort", go, { once: true });
    });
  }
  if (signal.aborted) throw failure("Cancelled", 499);
  running++;
  return () => {
    running--;
    waiting.shift()?.();
  };
}
const tooBig = () =>
  failure(
    `The archive is larger than ${MAX_UNPACKED / GB} GB when extracted`,
    413,
  );
const skippable = (error: unknown) => {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENAMETOOLONG" || code === "EINVAL" || code === "EILSEQ";
};

/** Where a file `parts` lands under the open folder `into`: its folder,
 * open, and its name there, beside one already there when keeping both or
 * when a folder has its name; null when a file or a link is in the way of
 * its folder. The caller closes the folder. */
async function targetFor(
  into: FileHandle,
  parts: string[],
  clash: "replace" | "keep",
) {
  const dir = await openFolders(into, parts.slice(0, -1), true);
  if (!dir) return null;
  try {
    const leaf = parts[parts.length - 1] as string;
    const there = await lstat(via(dir, leaf)).catch(() => null);
    const name =
      there && (clash === "keep" || there.isDirectory())
        ? await freeIn(via(dir), leaf)
        : leaf;
    return { dir, name };
  } catch (error) {
    await dir.close();
    throw error;
  }
}

/** The folders `parts` under the open folder `into`, made where missing;
 * false when a file or a link is in the way. */
async function makeDirs(into: FileHandle, parts: string[]) {
  const dir = await openFolders(into, parts, true);
  await dir?.close();
  return dir !== null;
}

/** Unpacks the archive into the folder `into`, every format through the
 * same guards, writing only through open folder handles (an agent may change
 * the folder meanwhile). A file already there is replaced or kept beside the
 * new one ("name (2).ext"); a folder already there is merged into. */
export async function extractArchive(
  file: string,
  name: string,
  into: string,
  clash: "replace" | "keep",
  signal: AbortSignal,
  progress: (done: Progress) => void,
) {
  const release = await turn(signal).catch((error) => {
    throw signal.aborted ? failure("Cancelled", 499) : error;
  });
  try {
    const base = await openPath(into, true);
    if (!base) throw failure("Not a folder", 400);
    try {
      if (await lowOnSpace(via(base))) throw diskFull();
      return await unpack(file, name, base, clash, signal, progress);
    } finally {
      await base.close();
    }
  } finally {
    release();
  }
}

async function unpack(
  file: string,
  name: string,
  into: FileHandle,
  clash: "replace" | "keep",
  signal: AbortSignal,
  progress: (done: Progress) => void,
) {
  const format = await formatOf(name);
  const done: Progress = { files: 0, bytes: 0, skipped: 0 };
  const dirs = new Set<string>();
  let checked = 0;
  const deadline = Date.now() + MAX_MINUTES * 60_000;
  const stop = () => {
    if (signal.aborted) throw failure("Cancelled", 499);
    if (Date.now() > deadline)
      throw failure(
        `Extracting took longer than ${MAX_MINUTES} minutes, so it was stopped`,
        413,
      );
  };
  if (format === "bsdtar")
    return extractWithBsdtar(file, name, into, clash, {
      done,
      stop,
      signal,
      deadline,
      progress,
    });
  for await (const record of records(file, format, name)) {
    stop();
    const path = cleanPath(record.path);
    const parts = path?.split("/") ?? [];
    if (
      !path ||
      record.type === "other" ||
      record.encrypted ||
      parts.some(reserved)
    ) {
      done.skipped++;
      continue;
    }
    try {
      countDirs(dirs, path, record.type !== "dir");
      if (record.type === "dir") {
        if (!(await makeDirs(into, parts))) done.skipped++;
        continue;
      }
      if (done.files >= MAX_FILES) throw tooMany();
      const target = await targetFor(into, parts, clash);
      if (!target) {
        done.skipped++;
        continue;
      }
      const temporary = via(target.dir, `.buzz-upload-${randomUUID()}`);
      const final = via(target.dir, target.name);
      try {
        await pipeline(
          record.body(),
          async function* (chunks: AsyncIterable<Buffer>) {
            for await (const chunk of chunks) {
              stop();
              done.bytes += chunk.length;
              if (done.bytes > MAX_UNPACKED) throw tooBig();
              if (done.bytes - checked > SPACE_EVERY) {
                checked = done.bytes;
                if (await lowOnSpace(via(into))) throw diskFull();
              }
              yield chunk;
            }
          },
          createWriteStream(temporary, { flags: "wx", mode: 0o660 }),
        );
        await rename(temporary, final);
        const at = new Date(record.modified * 1000);
        await lutimes(final, at, at).catch(() => {});
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      } finally {
        await target.dir.close();
      }
      done.files++;
      progress(done);
    } catch (error) {
      if (skippable(error)) {
        done.skipped++;
        continue;
      }
      throw Object.assign(error as Error, { progress: done });
    }
  }
  return done;
}

type Run = {
  done: Progress;
  stop: () => void;
  signal: AbortSignal;
  deadline: number;
  progress: (done: Progress) => void;
};

/** A bsdtar format: unpacked whole by bsdtar in read mode into a private
 * folder inside `into`, then its regular files and folders moved in. Sizes
 * are checked against the listing first and each file is capped as it is
 * written, so the cap is the listing's word plus that backstop. */
async function extractWithBsdtar(
  file: string,
  name: string,
  into: FileHandle,
  clash: "replace" | "keep",
  run: Run,
) {
  const { items } = await opened(file, name);
  let files = 0;
  let bytes = 0;
  for (const item of items.values())
    if (item.type === "file") {
      files++;
      bytes += item.size;
    }
  if (files > MAX_FILES) throw tooMany();
  if (bytes > MAX_UNPACKED) throw tooBig();
  const dirs = new Set<string>();
  for (const [path, item] of items)
    if (item.type === "file" || item.type === "dir")
      countDirs(dirs, path, item.type === "file");
  const staging = via(into, `.buzz-upload-${randomUUID()}`);
  await mkdir(staging, { mode: 0o700 });
  try {
    await unpackWithBsdtar(file, staging, into, items, run);
    run.stop();
    await moveIn(staging, [], into, clash, items, run);
    run.done.skipped += Math.max(0, files - run.done.files - run.done.skipped);
    return run.done;
  } catch (error) {
    throw Object.assign(error as Error, { progress: run.done });
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

/** `bsdtar -x` into `staging`, reporting each file it writes. A file over
 * the cap is cut off by the kernel: that fails the whole run, as a cut file
 * must not land. Other errors leave the entries bsdtar could write. */
function unpackWithBsdtar(
  file: string,
  staging: string,
  into: FileHandle,
  items: Map<string, Item>,
  { signal, deadline, progress }: Run,
) {
  const child = spawn(
    "prlimit",
    [
      `--fsize=${MAX_UNPACKED}`,
      "--",
      "bsdtar",
      "-xvf",
      file,
      "-C",
      staging,
      "--no-same-owner",
      "--no-acls",
      "--no-xattrs",
      "--no-fflags",
    ],
    { env: BSDTAR_ENV, stdio: ["ignore", "ignore", "pipe"] },
  );
  const seen: Progress = { files: 0, bytes: 0, skipped: 0 };
  let stderr = "";
  let pending = "";
  child.stderr.on("data", (data: Buffer) => {
    pending += data.toString("utf8");
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("x ")) {
        if (stderr.length < 4096) stderr += `${line}\n`;
        continue;
      }
      const item = items.get(cleanPath(bsdtarName(line.slice(2))) ?? "");
      if (item?.type !== "file") continue;
      seen.files++;
      seen.bytes += item.size;
      progress(seen);
    }
  });
  const kill = () => child.kill("SIGKILL");
  signal.addEventListener("abort", kill, { once: true });
  const timer = setTimeout(kill, Math.max(0, deadline - Date.now()));
  let full = false;
  const space = setInterval(() => {
    lowOnSpace(via(into)).then(
      (low) => {
        if (!low) return;
        full = true;
        kill();
      },
      () => {},
    );
  }, 2000);
  return new Promise<void>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code, killed) => {
      signal.removeEventListener("abort", kill);
      clearTimeout(timer);
      clearInterval(space);
      if (full) reject(diskFull());
      else if (killed === "SIGXFSZ") reject(tooBig());
      else if (killed)
        reject(
          signal.aborted
            ? failure("Cancelled", 499)
            : failure(
                `Extracting took longer than ${MAX_MINUTES} minutes, so it was stopped`,
                413,
              ),
        );
      else if (code !== 0 && !seen.files) reject(unreadable(stderr.trim()));
      else resolve();
    });
  });
}

/** Moves what bsdtar wrote under `staging` into `into`: regular files whose
 * size matches the listing, and folders; anything else stays behind. */
async function moveIn(
  staging: string,
  parts: string[],
  into: FileHandle,
  clash: "replace" | "keep",
  items: Map<string, Item>,
  run: Run,
) {
  const { done, stop, progress } = run;
  for (const entry of await readdir(join(staging, ...parts))) {
    stop();
    const at = [...parts, entry];
    const path = cleanPath(at.join("/"));
    const info = await lstat(join(staging, ...at));
    if (!path || at.some(reserved)) {
      if (info.isFile()) done.skipped++;
      continue;
    }
    try {
      if (info.isDirectory()) {
        if (await makeDirs(into, at))
          await moveIn(staging, at, into, clash, items, run);
        continue;
      }
      const listed = items.get(path);
      if (!info.isFile() || (listed && listed.size !== info.size)) {
        done.skipped++;
        continue;
      }
      if (done.files >= MAX_FILES) throw tooMany();
      const target = await targetFor(into, at, clash);
      if (!target) {
        done.skipped++;
        continue;
      }
      try {
        await chmod(join(staging, ...at), 0o660);
        await rename(join(staging, ...at), via(target.dir, target.name));
      } finally {
        await target.dir.close();
      }
      done.files++;
      done.bytes += info.size;
      progress(done);
    } catch (error) {
      if (!skippable(error)) throw error;
      done.skipped++;
    }
  }
}

/** An unpacking's progress as lines of JSON, then its outcome. */
export async function streamExtract(
  response: ServerResponse,
  run: (
    signal: AbortSignal,
    progress: (done: Progress) => void,
  ) => Promise<Progress & { folder?: string }>,
  jobs: Map<string, AbortController>,
  job: string,
) {
  const controller = new AbortController();
  jobs.set(job, controller);
  // Leaving the page doesn't stop it; Cancel does.
  response.on("error", () => {});
  response.writeHead(200, {
    "content-type": "application/x-ndjson",
    "cache-control": "no-store",
  });
  let last = 0;
  const line = (value: unknown) =>
    response.destroyed || response.write(`${JSON.stringify(value)}\n`);
  try {
    const done = await run(controller.signal, (progress) => {
      if (Date.now() - last < 250) return;
      last = Date.now();
      line(progress);
    });
    line({ ...done, done: true });
  } catch (error) {
    const status = (error as { status?: number }).status;
    if (!status) console.warn(`unpacking failed: ${(error as Error).message}`);
    line({
      ...((error as { progress?: Progress }).progress ?? {}),
      error: status
        ? reasonOf(error as Error)
        : "Unable to extract the archive.",
      ...(status === 499 ? { cancelled: true } : {}),
    });
  } finally {
    jobs.delete(job);
    response.end();
  }
}
