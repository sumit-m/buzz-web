// node:fs and node:fs/promises for the broker: an in-memory file system.
// The broker writes only short-lived spools (uploads, media preparation) and
// reads desktop files that a browser never has, which fail with ENOENT as on
// a machine without the desktop app.
import { Buffer } from "buffer";
import { Readable, Writable } from "./node-stream.ts";

const files = new Map<string, Uint8Array>();
const directories = new Set<string>(["/", "/tmp"]);

const normal = (path: string) =>
  path.length > 1 ? path.replace(/\/+$/, "") : path;

function missing(path: string, syscall: string) {
  return Object.assign(
    new Error(`ENOENT: no such file or directory, ${syscall} '${path}'`),
    {
      code: "ENOENT",
      errno: -2,
      syscall,
      path,
    },
  );
}

function stats(path: string, syscall: string) {
  const key = normal(path);
  const file = files.get(key);
  if (!file && !directories.has(key)) throw missing(path, syscall);
  const now = new Date();
  return {
    size: file?.byteLength ?? 0,
    isFile: () => !!file,
    isDirectory: () => !file,
    isSymbolicLink: () => false,
    mtime: now,
    mtimeMs: now.getTime(),
  };
}

export const constants = {
  O_RDONLY: 0,
  O_WRONLY: 1,
  O_RDWR: 2,
  O_NOFOLLOW: 0,
  O_NONBLOCK: 0,
};

export function readFileSync(
  path: string,
  encoding?: BufferEncoding | { encoding?: BufferEncoding },
) {
  const file = files.get(normal(path));
  if (!file) throw missing(path, "open");
  const enc = typeof encoding === "string" ? encoding : encoding?.encoding;
  return enc ? Buffer.from(file).toString(enc) : Buffer.from(file);
}

export function mkdirSync(path: string) {
  directories.add(normal(path));
}

export function createWriteStream(
  path: string,
  options: { flags?: string } = {},
) {
  const key = normal(path);
  if (options.flags?.includes("x") && files.has(key))
    throw new Error(`EEXIST: ${path}`);
  const parts: Uint8Array[] = [];
  return new Writable({
    write(
      chunk: Uint8Array,
      _encoding: string,
      done: (error?: Error | null) => void,
    ) {
      parts.push(Buffer.from(chunk));
      done();
    },
    final(done: (error?: Error | null) => void) {
      files.set(key, Buffer.concat(parts));
      done();
    },
  });
}

export function createReadStream(path: string) {
  const file = files.get(normal(path));
  if (!file) {
    const stream = new Readable({ read() {} });
    queueMicrotask(() => stream.destroy(missing(path, "open")));
    return stream;
  }
  const size = 64 * 1024;
  const bytes = file;
  async function* slices() {
    for (let offset = 0; offset < bytes.byteLength; offset += size)
      yield Buffer.from(bytes.subarray(offset, offset + size));
  }
  return Readable.from(slices(), { objectMode: false });
}

export async function openAsBlob(path: string) {
  const file = files.get(normal(path));
  if (!file) throw missing(path, "open");
  return new Blob([file]);
}

export const promises = {
  async mkdtemp(prefix: string) {
    const path = `${prefix}${crypto.randomUUID().slice(0, 8)}`;
    directories.add(normal(path));
    return path;
  },
  async rm(path: string) {
    const key = normal(path);
    for (const name of [...files.keys()])
      if (name === key || name.startsWith(`${key}/`)) files.delete(name);
    for (const name of [...directories])
      if (name === key || name.startsWith(`${key}/`)) directories.delete(name);
  },
  async stat(path: string) {
    return stats(path, "stat");
  },
  async lstat(path: string) {
    return stats(path, "lstat");
  },
  async realpath(path: string) {
    stats(path, "realpath");
    return normal(path);
  },
  async open(path: string) {
    const file = files.get(normal(path));
    if (!file) throw missing(path, "open");
    return {
      async read(
        buffer: Uint8Array,
        offset = 0,
        length = buffer.byteLength,
        position = 0,
      ) {
        const slice = file.subarray(position, position + length);
        buffer.set(slice, offset);
        return { bytesRead: slice.byteLength, buffer };
      },
      async close() {},
    };
  },
  async readFile(path: string, encoding?: BufferEncoding) {
    return readFileSync(path, encoding);
  },
  async writeFile(path: string, data: string | Uint8Array) {
    files.set(
      normal(path),
      typeof data === "string" ? Buffer.from(data) : Buffer.from(data),
    );
  },
};

export default {
  constants,
  readFileSync,
  mkdirSync,
  createWriteStream,
  createReadStream,
  openAsBlob,
  promises,
};
