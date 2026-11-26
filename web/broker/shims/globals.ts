// Node globals the browser-host modules use at module scope or per request.
// Imported first by the broker worker, before any browser-host module.
import { Buffer } from "buffer";
import process from "process";

// The buffer package predates Node's base64url encoding, which the broker
// uses for NIP-98 and upload tokens.
type Encoding = BufferEncoding | "base64url";
const toUrl = (base64: string) =>
  base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromUrl = (text: string) => text.replace(/-/g, "+").replace(/_/g, "/");
const encode = Buffer.prototype.toString;
Buffer.prototype.toString = function (
  this: Buffer,
  encoding?: Encoding,
  start?: number,
  end?: number,
) {
  return encoding === "base64url"
    ? toUrl(encode.call(this, "base64", start, end))
    : encode.call(this, encoding as BufferEncoding, start, end);
} as typeof encode;
const from = Buffer.from.bind(Buffer) as (...args: unknown[]) => Buffer;
Buffer.from = ((value: unknown, encoding?: unknown, length?: unknown) =>
  encoding === "base64url" && typeof value === "string"
    ? from(fromUrl(value), "base64")
    : from(value, encoding, length)) as typeof Buffer.from;
const { isEncoding, byteLength } = Buffer;
Buffer.isEncoding = (encoding: string) =>
  encoding === "base64url" || isEncoding(encoding);
Buffer.byteLength = ((value: unknown, encoding?: Encoding) =>
  encoding === "base64url" && typeof value === "string"
    ? byteLength(fromUrl(value), "base64")
    : byteLength(
        value as string,
        encoding as BufferEncoding,
      )) as typeof Buffer.byteLength;

const scope = globalThis as unknown as Record<string, unknown> & {
  process: typeof process;
};
scope.Buffer ??= Buffer;
scope.process ??= process;
scope.process.env ??= {};
scope.global ??= globalThis;

// Node timers return handles with unref()/ref(); browsers return numbers.
// A handle that converts to its number keeps clearTimeout(handle) working.
class Timeout {
  constructor(readonly id: number) {}
  unref() {
    return this;
  }
  ref() {
    return this;
  }
  hasRef() {
    return true;
  }
  [Symbol.toPrimitive]() {
    return this.id;
  }
}

const id = (handle: unknown) =>
  handle instanceof Timeout ? handle.id : (handle as number | undefined);
const {
  setTimeout: nativeSetTimeout,
  clearTimeout: nativeClearTimeout,
  setInterval: nativeSetInterval,
  clearInterval: nativeClearInterval,
} = globalThis;
scope.setTimeout = (handler: TimerHandler, ms?: number, ...args: unknown[]) =>
  new Timeout(nativeSetTimeout(handler, ms, ...args));
scope.setInterval = (handler: TimerHandler, ms?: number, ...args: unknown[]) =>
  new Timeout(nativeSetInterval(handler, ms, ...args));
scope.clearTimeout = (handle?: unknown) => nativeClearTimeout(id(handle));
scope.clearInterval = (handle?: unknown) => nativeClearInterval(id(handle));
