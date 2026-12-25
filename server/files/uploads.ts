// Uploads under way, by a key of their own: the bytes taken so far, for the
// page's progress, and their Cancel.
import type { IncomingMessage } from "node:http";
import { failure } from "./reply";

const uploads = new Map<
  string,
  { bytes: number; controller: AbortController }
>();
/** Uploads cancelled before they arrived (the browser hands the whole body to
 * its broker first), by when; each is refused as it starts. */
const cancelledEarly = new Map<string, number>();
const CANCEL_KEPT_MS = 10 * 60 * 1000;
const MAX_CANCELS_KEPT = 1000;

/** The id a page gives an upload to ask after it. */
export const JOB = /^[\w-]{8,64}$/;

const cancelled = () => failure("The upload was cancelled", 499);

export const uploadedBytes = (key: string) => uploads.get(key)?.bytes ?? null;

export function cancelUpload(key: string) {
  const running = uploads.get(key);
  if (running) return running.controller.abort();
  const now = Date.now();
  for (const [job, at] of cancelledEarly)
    if (now - at > CANCEL_KEPT_MS || cancelledEarly.size > MAX_CANCELS_KEPT)
      cancelledEarly.delete(job);
  cancelledEarly.set(key, now);
}

/** Runs `use` on the request's body, counted under `key` until `use` is done
 * and refused past `limit` bytes. */
export async function takeUpload<T>(
  key: string | null,
  request: IncomingMessage,
  limit: number,
  use: (body: AsyncIterable<Buffer>, signal: AbortSignal) => Promise<T>,
): Promise<T> {
  if (Number(request.headers["content-length"] ?? 0) > limit)
    throw failure("The upload is too large", 413);
  if (key && cancelledEarly.delete(key)) throw cancelled();
  const state = { bytes: 0, controller: new AbortController() };
  const counted = async function* () {
    for await (const chunk of request as AsyncIterable<Buffer>) {
      state.bytes += chunk.length;
      if (state.bytes > limit) throw failure("The upload is too large", 413);
      yield chunk;
    }
  };
  if (key) uploads.set(key, state);
  try {
    return await use(counted(), state.controller.signal);
  } catch (error) {
    throw state.controller.signal.aborted ? cancelled() : error;
  } finally {
    if (key) uploads.delete(key);
  }
}

/** The whole body in memory; rejects as soon as `signal` aborts. */
export function wholeBody(body: AsyncIterable<Buffer>, signal: AbortSignal) {
  return new Promise<Buffer>((resolve, reject) => {
    signal.addEventListener("abort", () => reject(cancelled()), { once: true });
    void (async () => {
      const parts: Buffer[] = [];
      for await (const part of body) parts.push(part);
      return Buffer.concat(parts);
    })().then(resolve, reject);
  });
}
