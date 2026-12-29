// What every route answers with: a JSON body, or a refusal with its status.
import type { ServerResponse } from "node:http";

/** An error the request handler answers with `status` and its message. */
export const failure = (message: string, status: number) =>
  Object.assign(new Error(message), { status });

/** An error in the words of something else, such as SQLite's, sent as is. */
export const quoted = (message: string, status: number) =>
  Object.assign(failure(message, status), { quoted: true });

/** What a client is told of `error`: a full sentence. */
export const reasonOf = (error: Error) =>
  (error as { quoted?: true }).quoted || /[.!?…]$/.test(error.message)
    ? error.message
    : `${error.message}.`;

export function send(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(value));
}
