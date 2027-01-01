// The server's own archive readers and the unpacking guards, on archives
// built here byte by byte.
import {
  createReadStream,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { deflateRawSync, gzipSync } from "node:zlib";
import { expect, it, vi } from "vitest";
import {
  bsdtarFormats,
  bsdtarLine,
  clashes,
  extractArchive,
  listArchive,
  readEntry,
  sendEntry,
} from "./archives";

const root = mkdtempSync(join(tmpdir(), "buzz-archives-"));
let made = 0;
const write = (name: string, bytes: Buffer) => {
  const dir = join(root, `a${made++}`);
  mkdirSync(dir);
  writeFileSync(join(dir, name), bytes);
  return join(dir, name);
};

type ZipFile = {
  name: string;
  data?: Buffer;
  deflate?: boolean;
  encrypted?: boolean;
  link?: boolean;
};

function zip(files: ZipFile[], wide = false) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let at = 0;
  for (const file of files) {
    const data = file.data ?? Buffer.alloc(0);
    const stored = file.deflate ? deflateRawSync(data) : data;
    const name = Buffer.from(file.name);
    const flags = 0x800 | (file.encrypted ? 1 : 0);
    const method = file.deflate ? 8 : 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE((46 << 9) | (1 << 5) | 1, 12);
    local.writeUInt32LE(stored.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const extra = Buffer.alloc(wide ? 28 : 0);
    if (wide) {
      extra.writeUInt16LE(1, 0);
      extra.writeUInt16LE(24, 2);
      extra.writeBigUInt64LE(BigInt(data.length), 4);
      extra.writeBigUInt64LE(BigInt(stored.length), 12);
      extra.writeBigUInt64LE(BigInt(at), 20);
    }
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(file.link ? (3 << 8) | 20 : 20, 4);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE((46 << 9) | (1 << 5) | 1, 14);
    central.writeUInt32LE(wide ? 0xffffffff : stored.length, 20);
    central.writeUInt32LE(wide ? 0xffffffff : data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(extra.length, 30);
    if (file.link) central.writeUInt32LE((0o120777 << 16) >>> 0, 38);
    central.writeUInt32LE(wide ? 0xffffffff : at, 42);
    locals.push(local, name, stored);
    centrals.push(central, name, extra);
    at += local.length + name.length + stored.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(wide ? 0xffff : files.length, 8);
  end.writeUInt16LE(wide ? 0xffff : files.length, 10);
  end.writeUInt32LE(wide ? 0xffffffff : directory.length, 12);
  end.writeUInt32LE(wide ? 0xffffffff : at, 16);
  if (!wide) return Buffer.concat([...locals, directory, end]);
  const record = Buffer.alloc(56);
  record.writeUInt32LE(0x06064b50, 0);
  record.writeBigUInt64LE(44n, 4);
  record.writeBigUInt64LE(BigInt(files.length), 24);
  record.writeBigUInt64LE(BigInt(files.length), 32);
  record.writeBigUInt64LE(BigInt(directory.length), 40);
  record.writeBigUInt64LE(BigInt(at), 48);
  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(0x07064b50, 0);
  locator.writeBigUInt64LE(BigInt(at + directory.length), 8);
  locator.writeUInt32LE(1, 16);
  return Buffer.concat([...locals, directory, record, locator, end]);
}

function tarHeader(name: string, size: number, flag: string) {
  const block = Buffer.alloc(512);
  block.write(name.slice(0, 100), 0);
  block.write("0000644\0", 100);
  block.write(`${size.toString(8).padStart(11, "0")}\0`, 124);
  block.write(`${(1_767_225_600).toString(8).padStart(11, "0")}\0`, 136);
  block.write(flag, 156);
  block.write("ustar\0" + "00", 257);
  block.fill(32, 148, 156);
  let sum = 0;
  for (const byte of block) sum += byte;
  block.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
  return block;
}

const padded = (data: Buffer) =>
  Buffer.concat([data, Buffer.alloc((512 - (data.length % 512)) % 512)]);

function paxRecord(key: string, value: string) {
  const body = ` ${key}=${value}\n`;
  const size = Buffer.byteLength(body);
  let length = size + 1;
  while (String(length).length + size !== length)
    length = String(length).length + size;
  return `${length}${body}`;
}

function tar(
  files: {
    name: string;
    data?: Buffer;
    dir?: boolean;
    pax?: Record<string, string>;
  }[],
) {
  const blocks: Buffer[] = [];
  for (const file of files) {
    const pax = {
      ...(Buffer.byteLength(file.name) > 100 ? { path: file.name } : {}),
      ...file.pax,
    };
    if (Object.keys(pax).length) {
      const record = Buffer.from(
        Object.entries(pax)
          .map(([key, value]) => paxRecord(key, value))
          .join(""),
      );
      blocks.push(tarHeader("PaxHeader", record.length, "x"), padded(record));
    }
    const data = file.data ?? Buffer.alloc(0);
    blocks.push(
      tarHeader(file.name, data.length, file.dir ? "5" : "0"),
      padded(data),
    );
  }
  return Buffer.concat([...blocks, Buffer.alloc(1024)]);
}

async function text(file: string, name: string, path: string) {
  const { body } = await readEntry(file, name, path);
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(chunk);
  return Buffer.concat(chunks).toString();
}

const paths = async (file: string, name: string) =>
  (await listArchive(file, name)).entries.map((e) => `${e.type} ${e.path}`);

const hasBsdtar = (() => {
  try {
    execFileSync("bsdtar", ["--version"]);
    return true;
  } catch {
    return false;
  }
})();

const LONG = `${"deep/".repeat(30)}note.md`;
const BIG = Buffer.from("x".repeat(50_000));

it("reads a zip's names, sizes and a deflated entry", async () => {
  const file = write(
    "a.zip",
    zip([
      { name: "src/" },
      { name: "src/a.txt", data: Buffer.from("stored") },
      { name: "src/big.txt", data: BIG, deflate: true },
      { name: "secret.txt", data: Buffer.from("s"), encrypted: true },
      { name: "link", data: Buffer.from("src/a.txt"), link: true },
    ]),
  );
  const { entries } = await listArchive(file, "a.zip");
  expect(entries).toEqual([
    expect.objectContaining({ path: "src", type: "dir" }),
    expect.objectContaining({ path: "src/a.txt", type: "file", size: 6 }),
    expect.objectContaining({ path: "src/big.txt", size: 50_000 }),
    expect.objectContaining({ path: "secret.txt", encrypted: true }),
  ]);
  expect(await text(file, "a.zip", "src/big.txt")).toBe(BIG.toString());
  expect(await text(file, "a.zip", "src/a.txt")).toBe("stored");
  await expect(readEntry(file, "a.zip", "secret.txt")).rejects.toThrow(
    "encrypted",
  );
});

it("reads a ZIP64 archive", async () => {
  const file = write(
    "wide.zip",
    zip(
      [
        { name: "one.txt", data: Buffer.from("first") },
        { name: "two.txt", data: BIG, deflate: true },
      ],
      true,
    ),
  );
  expect(await paths(file, "wide.zip")).toEqual([
    "file one.txt",
    "file two.txt",
  ]);
  expect(await text(file, "wide.zip", "two.txt")).toBe(BIG.toString());
});

it("reads tar, tgz and gz, long pax names included", async () => {
  const bytes = tar([
    { name: "top/", dir: true },
    { name: "top/a.txt", data: Buffer.from("alpha") },
    { name: LONG, data: Buffer.from("long") },
  ]);
  for (const [name, data] of [
    ["t.tar", bytes],
    ["t.tgz", gzipSync(bytes)],
    ["t.tar.gz", gzipSync(bytes)],
  ] as const) {
    const file = write(name, data);
    expect(await paths(file, name)).toEqual([
      "dir top",
      "file top/a.txt",
      `file ${LONG}`,
    ]);
    expect(await text(file, name, LONG)).toBe("long");
    expect(await text(file, name, "top/a.txt")).toBe("alpha");
  }
  const gz = write("notes.txt.gz", gzipSync(Buffer.from("hello")));
  expect(await paths(gz, "notes.txt.gz")).toEqual(["file notes.txt"]);
  expect(await text(gz, "notes.txt.gz", "notes.txt")).toBe("hello");
});

it.skipIf(!hasBsdtar)(
  "lists a long owner name quickly and leaves out an over-long path",
  async () => {
    const owner = { uname: " ".repeat(60_000), gname: "g  h" };
    const bytes = tar([
      { name: "a b.txt", data: Buffer.from("a"), pax: owner },
      { name: `${"d/".repeat(2100)}x`, data: Buffer.from("x"), pax: owner },
      { name: "c.txt", data: Buffer.from("c"), pax: owner },
    ]);
    const plain = write("t.tar", bytes);
    const xz = join(mkdtempSync(join(tmpdir(), "buzz-xz-")), "t.tar.xz");
    execFileSync("bsdtar", ["-cJf", xz, `@${plain}`]);
    for (const [file, name] of [
      [plain, "t.tar"],
      [xz, "t.tar.xz"],
    ] as const) {
      const started = Date.now();
      expect(await paths(file, name)).toEqual(["file a b.txt", "file c.txt"]);
      expect(Date.now() - started).toBeLessThan(2000);
    }
  },
);

it("sends a range from where a seekable body starts, never a short body", async () => {
  const file = write("digits.txt", Buffer.from("0123456789"));
  const seekable = (start: number) =>
    (async function* () {
      yield* createReadStream(file, { start }) as AsyncIterable<Buffer>;
    })();
  const send = async (range: string | undefined, size: number) => {
    const chunks: Buffer[] = [];
    const sink = Object.assign(
      new Writable({
        write(chunk, _encoding, done) {
          chunks.push(chunk);
          done();
        },
      }),
      {
        status: 0,
        headers: {} as Record<string, unknown>,
        writeHead(status: number, headers: Record<string, unknown>) {
          sink.status = status;
          sink.headers = headers;
        },
      },
    );
    await sendEntry({ headers: { range } } as never, sink as never, {
      body: seekable,
      size,
      name: "digits.txt",
      type: "text/plain",
      download: false,
      cache: "no-store",
    });
    return { ...sink, text: Buffer.concat(chunks).toString() };
  };
  expect(await send("bytes=3-5", 10)).toMatchObject({
    status: 206,
    headers: { "content-range": "bytes 3-5/10", "content-length": 3 },
    text: "345",
  });
  expect(await send(undefined, 10)).toMatchObject({
    status: 200,
    text: "0123456789",
  });
  await expect(send(undefined, 20)).rejects.toThrow("ends early");
});

it("unpacks only inside the folder, through no link, asking about clashes", async () => {
  const outside = mkdtempSync(join(tmpdir(), "buzz-outside-"));
  const into = mkdtempSync(join(tmpdir(), "buzz-into-"));
  symlinkSync(outside, join(into, "away"));
  const file = write(
    "x.zip",
    zip([
      { name: "../escape.txt", data: Buffer.from("no") },
      { name: "/rooted.txt", data: Buffer.from("root") },
      { name: "away/through.txt", data: Buffer.from("no") },
      { name: "dir/b.txt", data: Buffer.from("one") },
      { name: "link", data: Buffer.from("/etc/passwd"), link: true },
    ]),
  );
  const run = (clash: "replace" | "keep") =>
    extractArchive(
      file,
      "x.zip",
      into,
      "ann",
      clash,
      new AbortController().signal,
      () => {},
    );
  expect(await run("keep")).toMatchObject({ files: 2, skipped: 3 });
  expect(readdirSync(outside)).toEqual([]);
  expect(readFileSync(join(into, "rooted.txt"), "utf8")).toBe("root");
  expect(await clashes(file, "x.zip", into)).toEqual({
    clashes: 2,
    files: ["rooted.txt", "dir/b.txt"],
  });
  writeFileSync(join(into, "dir/b.txt"), "changed");
  await run("keep");
  expect(readdirSync(join(into, "dir")).sort()).toEqual(["b (2).txt", "b.txt"]);
  expect(readFileSync(join(into, "dir/b.txt"), "utf8")).toBe("changed");
  await run("replace");
  expect(readFileSync(join(into, "dir/b.txt"), "utf8")).toBe("one");
});

it("stops when cancelled, keeping what it wrote", async () => {
  const into = mkdtempSync(join(tmpdir(), "buzz-into-"));
  const file = write("c.tar", tar([{ name: "a.txt", data: Buffer.from("a") }]));
  const controller = new AbortController();
  controller.abort();
  await expect(
    extractArchive(
      file,
      "c.tar",
      into,
      "ann",
      "keep",
      controller.signal,
      () => {},
    ),
  ).rejects.toThrow("Cancelled");
});

it("stops at its folder limit, and a queued unpacking can be cancelled", async () => {
  vi.stubEnv("BUZZ_ARCHIVE_MAX_DIRS", "3");
  vi.stubEnv("BUZZ_ARCHIVE_MAX_JOBS", "0");
  vi.resetModules();
  const limited = await import("./archives");
  vi.unstubAllEnvs();
  const into = mkdtempSync(join(tmpdir(), "buzz-into-"));
  const file = write(
    "d.zip",
    zip(
      ["a/x", "b/x", "c/x", "d/x"].map((name) => ({
        name,
        data: Buffer.from("x"),
      })),
    ),
  );
  const controller = new AbortController();
  const queued = limited.extractArchive(
    file,
    "d.zip",
    into,
    "ann",
    "keep",
    controller.signal,
    () => {},
  );
  controller.abort();
  await expect(queued).rejects.toThrow("Cancelled");

  vi.stubEnv("BUZZ_ARCHIVE_MAX_DIRS", "3");
  vi.resetModules();
  const folders = await import("./archives");
  vi.unstubAllEnvs();
  await expect(
    folders.extractArchive(
      file,
      "d.zip",
      into,
      "ann",
      "keep",
      new AbortController().signal,
      () => {},
    ),
  ).rejects.toThrow("more than 3 folders");
  expect(readdirSync(into).sort()).toEqual(["a", "b", "c"]);
});

it.skipIf(!hasBsdtar)(
  "unpacks a bsdtar format in read mode and never reads host files",
  async () => {
    const source = mkdtempSync(join(tmpdir(), "buzz-source-"));
    mkdirSync(join(source, "dir"));
    writeFileSync(join(source, "a.txt"), "alpha");
    writeFileSync(join(source, "dir/b.txt"), "beta");
    const packed = join(mkdtempSync(join(tmpdir(), "buzz-7z-")), "x.7z");
    execFileSync("bsdtar", [
      "-cf",
      packed,
      "--format=7zip",
      "-C",
      source,
      "a.txt",
      "dir",
    ]);
    const into = mkdtempSync(join(tmpdir(), "buzz-into-"));
    const run = (file: string, name: string) =>
      extractArchive(
        file,
        name,
        into,
        "ann",
        "keep",
        new AbortController().signal,
        () => {},
      );
    expect(await run(packed, "x.7z")).toMatchObject({ files: 2, skipped: 0 });
    expect(readFileSync(join(into, "a.txt"), "utf8")).toBe("alpha");
    expect(readFileSync(join(into, "dir/b.txt"), "utf8")).toBe("beta");

    const secret = join(source, "secret.txt");
    writeFileSync(secret, "host file");
    const mtree = write(
      "m.7z",
      Buffer.from(`#mtree\nleak type=file contents=${secret}\n`),
    );
    await expect(listArchive(mtree, "m.7z")).rejects.toThrow("not supported");
    await expect(run(mtree, "m.7z")).rejects.toThrow("not supported");
    expect(readdirSync(into).sort()).toEqual(["a.txt", "dir"]);
  },
);

it("knows bsdtar's formats from its version line", () => {
  expect(
    bsdtarFormats(
      "bsdtar 3.8.5 - libarchive 3.8.5 zlib/1.3.1 liblzma/5.8.3 bz2lib/1.0.8 libzstd/1.5.7",
    ),
  ).toEqual(
    expect.arrayContaining(["7z", "rar", "tar.xz", "tar.bz2", "tar.zst"]),
  );
  expect(
    bsdtarFormats("bsdtar 3.8.5 - libarchive 3.8.5 zlib/1.3.1"),
  ).not.toContain("tar.xz");
  expect(bsdtarFormats("tar (GNU tar) 1.35")).toEqual([]);
});

it("reads bsdtar's listing, escaped names included", () => {
  const now = Date.UTC(2026, 11, 13);
  expect(
    bsdtarLine(
      "-rw-rw-r--  0 1000   1000        9 Dec 13 20:42 src/sp ace ü.txt",
      now,
    ),
  ).toMatchObject({ raw: "src/sp ace ü.txt", type: "file", size: 9 });
  expect(
    bsdtarLine(
      "-rw-r--r--  0 0      0           1 Jan  2  2020 ./lat\\351",
      now,
    ),
  ).toMatchObject({
    raw: "./laté",
    modified: Date.UTC(2020, 0, 2) / 1000,
  });
  expect(
    bsdtarLine("drwxr-xr-x  0 0      0           0 Dec 13 20:42 dir", now),
  ).toMatchObject({
    type: "dir",
  });
  expect(
    bsdtarLine("lrwxrwxrwx  0 0      0           0 Dec 13 20:42 l -> x", now),
  ).toBeNull();
});

it("lets go of an entry's reader when the client is gone before it streams", async () => {
  let released = false;
  const body = (async function* () {
    try {
      yield Buffer.from("first");
      yield Buffer.from("second");
    } finally {
      released = true;
    }
  })();
  const gone = {
    writeHead() {
      throw new Error("the client is gone");
    },
  };
  await expect(
    sendEntry({ headers: {} } as never, gone as never, {
      body,
      size: 11,
      name: "a.txt",
      type: "text/plain",
      download: false,
      cache: "no-store",
    }),
  ).rejects.toThrow("gone");
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(released).toBe(true);
});
