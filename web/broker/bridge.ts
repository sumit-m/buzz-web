// Runs the upstream broker's Connect-style middleware on fetch requests.
// The middleware reads a Node IncomingMessage and writes a ServerResponse; we
// give it stream-backed stand-ins with the subset of the API it uses, and hand
// back the status, headers and a ReadableStream body as soon as it commits
// its headers.
import { Buffer } from "buffer";
import { Readable, Writable } from "./shims/node-stream.ts";

export type BrokerRequest = {
  method: string;
  /** Path and query, e.g. `/api/relay/identity`. */
  url: string;
  headers: Record<string, string>;
  body: ReadableStream<Uint8Array> | null;
};

export type BrokerResponse = {
  status: number;
  statusText: string;
  headers: [string, string][];
  body: ReadableStream<Uint8Array> | null;
};

type Middleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
) => unknown;

class IncomingMessage extends Readable {
  method: string;
  url: string;
  headers: Record<string, string>;
  #reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

  constructor(request: BrokerRequest) {
    super();
    this.method = request.method;
    this.url = request.url;
    this.headers = request.headers;
    this.#reader = request.body?.getReader();
  }

  _read() {
    if (!this.#reader) {
      this.push(null);
      return;
    }
    this.#reader.read().then(
      ({ value, done }) => this.push(done ? null : Buffer.from(value)),
      (error) => this.destroy(error),
    );
  }

  _destroy(error: Error | null, callback: (error?: Error | null) => void) {
    this.#reader?.cancel().catch(() => {});
    callback(error);
  }
}

const STATUS_TEXT: Record<number, string> = {
  200: "OK",
  204: "No Content",
  400: "Bad Request",
  403: "Forbidden",
  404: "Not Found",
  500: "Internal Server Error",
  502: "Bad Gateway",
  503: "Service Unavailable",
};

class ServerResponse extends Writable {
  statusCode = 200;
  statusMessage = "";
  headersSent = false;
  useChunkedEncodingByDefault = true;
  #headers = new Map<string, string | string[]>();
  #controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  #pending: (() => void) | undefined;
  #commit: (response: BrokerResponse) => void;
  readonly body: ReadableStream<Uint8Array>;

  constructor(commit: (response: BrokerResponse) => void) {
    super();
    this.#commit = commit;
    this.body = new ReadableStream<Uint8Array>(
      {
        start: (controller) => {
          this.#controller = controller;
        },
        pull: () => {
          const resume = this.#pending;
          this.#pending = undefined;
          resume?.();
        },
        cancel: () => {
          this.destroy();
        },
      },
      { highWaterMark: 4 },
    );
    this.once("finish", () => queueMicrotask(() => this.emit("close")));
  }

  setHeader(name: string, value: string | number | string[]) {
    this.#headers.set(
      name.toLowerCase(),
      Array.isArray(value) ? value : String(value),
    );
    return this;
  }

  getHeader(name: string) {
    return this.#headers.get(name.toLowerCase());
  }

  hasHeader(name: string) {
    return this.#headers.has(name.toLowerCase());
  }

  removeHeader(name: string) {
    this.#headers.delete(name.toLowerCase());
  }

  writeHead(status: number, ...rest: unknown[]) {
    const headers = rest.find((arg) => arg && typeof arg === "object") as
      | Record<string, string | number>
      | undefined;
    const message = rest.find((arg) => typeof arg === "string") as
      | string
      | undefined;
    this.statusCode = status;
    if (message) this.statusMessage = message;
    for (const [name, value] of Object.entries(headers ?? {}))
      this.setHeader(name, value as string);
    this.flushHeaders();
    return this;
  }

  flushHeaders() {
    if (this.headersSent) return;
    this.headersSent = true;
    const headers: [string, string][] = [];
    for (const [name, value] of this.#headers)
      for (const one of Array.isArray(value) ? value : [value])
        headers.push([name, one]);
    const empty = this.statusCode === 204 || this.statusCode === 304;
    this.#commit({
      status: this.statusCode,
      statusText: this.statusMessage || STATUS_TEXT[this.statusCode] || "",
      headers,
      body: empty ? null : this.body,
    });
  }

  _write(
    chunk: Uint8Array | string,
    encoding: BufferEncoding,
    done: (error?: Error | null) => void,
  ) {
    this.flushHeaders();
    const bytes =
      typeof chunk === "string" ? Buffer.from(chunk, encoding) : chunk;
    try {
      this.#controller?.enqueue(new Uint8Array(bytes));
    } catch {
      done();
      return;
    }
    if ((this.#controller?.desiredSize ?? 1) > 0) done();
    else this.#pending = () => done();
  }

  _final(done: (error?: Error | null) => void) {
    this.flushHeaders();
    try {
      this.#controller?.close();
    } catch {}
    done();
  }

  _destroy(error: Error | null, done: (error?: Error | null) => void) {
    try {
      if (error) this.#controller?.error(error);
      else this.#controller?.close();
    } catch {}
    this.emit("close");
    done(error);
  }
}

/** One synthetic loopback origin for every request. The broker's Host and
 * Origin checks protect a Node listener from other local sites; here only
 * same-origin pages reach the service worker, so the bridge vouches for them. */
const SYNTHETIC_HOST = "localhost:5173";
const SYNTHETIC_ORIGIN = `http://${SYNTHETIC_HOST}`;

export function serve(
  middleware: Middleware,
  request: BrokerRequest,
): Promise<BrokerResponse> {
  return new Promise((resolve, reject) => {
    const headers = Object.fromEntries(
      Object.entries(request.headers).map(([k, v]) => [k.toLowerCase(), v]),
    );
    headers.host = SYNTHETIC_HOST;
    if (headers.origin || request.method !== "GET")
      headers.origin = SYNTHETIC_ORIGIN;
    headers["sec-fetch-site"] = "same-origin";
    const req = new IncomingMessage({ ...request, headers });
    const res = new ServerResponse(resolve);
    const fail = (error: unknown) => {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader("content-type", "application/json");
        res.end(
          JSON.stringify({ error: String((error as Error)?.message ?? error) }),
        );
      } else res.destroy(error as Error);
      reject(error);
    };
    try {
      const result = middleware(req, res, (error) => {
        if (error) return fail(error);
        if (!res.headersSent) {
          res.statusCode = 404;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ error: "Not found" }));
        }
      });
      if (result instanceof Promise) result.catch(fail);
    } catch (error) {
      fail(error);
    }
  });
}
