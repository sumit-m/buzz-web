// node:crypto for the broker: synchronous hashing over @noble/hashes and the
// platform random source.
import { Buffer } from "buffer";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { sha1 } from "@noble/hashes/legacy.js";
import { hmac } from "@noble/hashes/hmac.js";

type Data = string | Uint8Array | ArrayBufferView;
type Hasher = typeof sha256;

const algorithms: Record<string, Hasher> = { sha256, sha512, sha1 } as Record<
  string,
  Hasher
>;

function bytes(data: Data, encoding?: BufferEncoding): Uint8Array {
  if (typeof data === "string") return Buffer.from(data, encoding ?? "utf8");
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

function algorithm(name: string): Hasher {
  const found = algorithms[name.toLowerCase()];
  if (!found) throw new Error(`Unsupported hash ${name}`);
  return found;
}

function output(digest: Uint8Array, encoding?: BufferEncoding) {
  const buffer = Buffer.from(digest);
  return encoding ? buffer.toString(encoding) : buffer;
}

export function createHash(name: string) {
  const state = algorithm(name).create();
  const hash = {
    update(data: Data, encoding?: BufferEncoding) {
      state.update(bytes(data, encoding));
      return hash;
    },
    digest: (encoding?: BufferEncoding) => output(state.digest(), encoding),
  };
  return hash;
}

export function createHmac(name: string, key: Data) {
  const state = hmac.create(algorithm(name), bytes(key));
  const mac = {
    update(data: Data, encoding?: BufferEncoding) {
      state.update(bytes(data, encoding));
      return mac;
    },
    digest: (encoding?: BufferEncoding) => output(state.digest(), encoding),
  };
  return mac;
}

export const randomBytes = (size: number) =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(size)));

export const randomUUID = () => crypto.randomUUID();

export default { createHash, createHmac, randomBytes, randomUUID };
