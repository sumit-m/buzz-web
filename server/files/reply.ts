// What every route answers with: a JSON body, or a refusal with its status.
import type { ServerResponse } from "node:http";

/** An error the request handler answers with `status` and its message. */
export const failure = (message: string, status: number) =>
  Object.assign(new Error(message), { status });

export function send(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(value));
}
