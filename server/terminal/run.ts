// One command of one person: `buzz` with their arguments, its output and what
// it wants signed as lines of JSON (`RunEvent`), until it ends, is stopped, or
// goes over a limit.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { type Answer, startProvider } from "./provider";

export type RunEvent =
  | { type: "start"; run: string }
  | { type: "ask"; id: number; method: string; params: string[] }
  | { type: "out" | "err"; text: string }
  /** Why it was ended before its own end. */
  | { type: "cut"; why: "time" | "size" | "binary" }
  | { type: "end"; code: number | null; ms: number };

const MAX_MS = 120_000;
const MAX_BYTES = 1024 * 1024;

type Run = {
  viewer: string;
  answer(id: number, answer: Answer): void;
  stop(): void;
};
const runs = new Map<string, Run>();

export const runOf = (id: unknown) =>
  typeof id === "string" ? runs.get(id) : undefined;
export const isRunning = (viewer: string) =>
  [...runs.values()].some((run) => run.viewer === viewer);
export const running = () => runs.size;

export async function run(
  {
    program,
    args,
    viewer,
    relay,
    ca,
  }: {
    program: string;
    args: readonly string[];
    viewer: string;
    relay: string;
    ca?: string | undefined;
  },
  tell: (event: RunEvent) => void,
  gone: AbortSignal,
) {
  const id = randomBytes(24).toString("base64url");
  const waiting = new Map<number, (answer: Answer) => void>();
  const stopped = new AbortController();
  let asked = 0;
  // Known before anything is awaited, so that a second command sees it.
  runs.set(id, {
    viewer,
    answer(ask, answer) {
      waiting.get(ask)?.(answer);
      waiting.delete(ask);
    },
    stop: () => stopped.abort(),
  });
  const provider = await startProvider(
    { viewer, relay },
    (method, params) =>
      new Promise((resolve) => {
        waiting.set(++asked, resolve);
        tell({ type: "ask", id: asked, method, params });
      }),
  ).catch((error) => {
    runs.delete(id);
    throw error;
  });
  try {
    tell({ type: "start", run: id });
    const started = Date.now();
    const child = spawn(program, args, {
      stdio: ["ignore", "pipe", "pipe"],
      signal: AbortSignal.any([gone, stopped.signal]),
      killSignal: "SIGKILL",
      env: {
        PATH: "/usr/bin",
        HOME: "/nonexistent",
        LANG: "C.UTF-8",
        BUZZ_RELAY_URL: relay,
        BUZZ_CREDENTIAL_PROVIDER: provider.credential,
        ...(ca ? { SSL_CERT_FILE: ca } : {}),
      },
    });
    let bytes = 0;
    let cut = false;
    const end = (why: "time" | "size" | "binary") => {
      if (cut) return;
      cut = true;
      tell({ type: "cut", why });
      child.kill("SIGKILL");
    };
    const timer = setTimeout(end, MAX_MS, "time");
    for (const type of ["out", "err"] as const) {
      const decoder = new TextDecoder();
      const stream = type === "out" ? child.stdout : child.stderr;
      stream.on("data", (chunk: Buffer) => {
        if (cut) return;
        bytes += chunk.length;
        if (chunk.includes(0)) end("binary");
        else if (bytes > MAX_BYTES) end("size");
        else tell({ type, text: decoder.decode(chunk, { stream: true }) });
      });
    }
    const code = await new Promise<number | null>((resolve, reject) => {
      child.on("error", (error) => {
        if (error.name !== "AbortError") reject(error);
      });
      child.on("close", resolve);
    }).finally(() => clearTimeout(timer));
    tell({ type: "end", code, ms: Date.now() - started });
  } finally {
    runs.delete(id);
    provider.close();
  }
}
