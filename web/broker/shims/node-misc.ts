// node:os, node:path, node:timers/promises, node:child_process, node:http and
// node:sqlite for the broker. Programs and local servers do not exist in a
// browser: spawning fails with ENOENT, as on a machine without the program,
// and the broker's own fallbacks take over.

// --- node:os
export const homedir = () => "/home/browser";
export const tmpdir = () => "/tmp";
export const platform = () => "browser";

// --- node:path (POSIX)
export const sep = "/";
export const isAbsolute = (path: string) => path.startsWith("/");
export function join(...parts: string[]) {
  const segments: string[] = [];
  for (const part of parts.join("/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") segments.pop();
    else segments.push(part);
  }
  return `${parts[0]?.startsWith("/") ? "/" : ""}${segments.join("/")}` || ".";
}
export function dirname(path: string) {
  const trimmed = path.replace(/\/+$/, "");
  const index = trimmed.lastIndexOf("/");
  return index < 0 ? "." : index === 0 ? "/" : trimmed.slice(0, index);
}
export const basename = (path: string) =>
  path.replace(/\/+$/, "").split("/").pop() ?? "";

// --- node:timers/promises
export const setImmediate = <T>(value?: T) =>
  new Promise<T | undefined>((resolve) => setTimeout(() => resolve(value), 0));

// --- node:child_process
function notFound(file: string) {
  return Object.assign(new Error(`spawn ${file} ENOENT`), {
    code: "ENOENT",
    errno: -2,
    syscall: `spawn ${file}`,
    path: file,
  });
}

type Listener = (...args: unknown[]) => void;
class Child {
  #listeners = new Map<string, Listener[]>();
  pid = undefined;
  stdout = null;
  stderr = null;
  stdin = null;
  on(event: string, listener: Listener) {
    this.#listeners.set(event, [
      ...(this.#listeners.get(event) ?? []),
      listener,
    ]);
    return this;
  }
  once(event: string, listener: Listener) {
    const wrapped: Listener = (...args) => {
      this.off(event, wrapped);
      listener(...args);
    };
    return this.on(event, wrapped);
  }
  off(event: string, listener: Listener) {
    this.#listeners.set(
      event,
      (this.#listeners.get(event) ?? []).filter((l) => l !== listener),
    );
    return this;
  }
  emit(event: string, ...args: unknown[]) {
    for (const listener of this.#listeners.get(event) ?? []) listener(...args);
  }
  kill() {
    return false;
  }
}

export function execFile(file: string, ...rest: unknown[]) {
  const callback = rest.findLast((arg) => typeof arg === "function") as
    | ((error: Error, stdout: string, stderr: string) => void)
    | undefined;
  const child = new Child();
  setTimeout(() => {
    const error = notFound(file);
    callback?.(error, "", "");
    child.emit("error", error);
    child.emit("close", -2, null);
  }, 0);
  return child;
}

export function execFileSync(file: string): never {
  throw notFound(file);
}

export const spawn = (file: string) => execFile(file);

// --- node:http
export function createServer() {
  const server = new Child() as Child & {
    listen: () => Child;
    close: (cb?: () => void) => void;
    address: () => null;
  };
  server.listen = () => {
    setTimeout(
      () =>
        server.emit(
          "error",
          new Error("Local servers are unavailable in the browser"),
        ),
      0,
    );
    return server;
  };
  server.close = (cb) => cb?.();
  server.address = () => null;
  return server;
}

// --- node:sqlite
export class DatabaseSync {
  constructor() {
    throw new Error("The local archive is unavailable in the browser");
  }
}

export default {
  homedir,
  tmpdir,
  platform,
  sep,
  isAbsolute,
  join,
  dirname,
  basename,
  setImmediate,
  execFile,
  execFileSync,
  spawn,
  createServer,
  DatabaseSync,
};
