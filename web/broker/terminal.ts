// The Terminal's requests (plugins/terminal) to the service that runs `buzz`
// (server/terminal). While a command runs, this worker gives it what it needs
// of the key (terminal-signer.ts) and tells the page what that was; the key
// itself never leaves here.
//   GET  /api/web/terminal/help?command=…    commands and options
//   POST /api/web/terminal/run {args}        the command's output, a line of
//                                            JSON each (`TerminalEvent`)
//   POST /api/web/terminal/stop {run}
import type { RunEvent } from "../../server/terminal/run.ts";
import type { BrokerRequest, BrokerResponse } from "./bridge.ts";
import type { Community } from "./community.ts";
import { membershipToken } from "./folder-files.ts";
import { type Signed, useKey } from "./terminal-signer.ts";

export const TERMINAL_ROUTES = "/api/web/terminal/";

/** What the page reads: the service's events, with each signature in place of
 * the request for it. */
export type TerminalEvent =
  | Exclude<RunEvent, { type: "ask" }>
  | ({ type: "signed" } & Signed);

type Context = { community: Community; key: Uint8Array };

const METHODS: Record<string, "GET" | "POST"> = {
  help: "GET",
  run: "POST",
  stop: "POST",
};

const respond = (
  status: number,
  body: ReadableStream<Uint8Array> | null,
  type = "application/json",
): BrokerResponse => ({
  status,
  statusText: "",
  headers: [
    ["content-type", type],
    ["cache-control", "no-store"],
  ],
  body,
});

const refuse = (status: number, error: string) =>
  respond(status, new Response(JSON.stringify({ error })).body);

/** Text in any pieces to whole lines. */
function lines() {
  let rest = "";
  return new TransformStream<string, string>({
    transform(chunk, controller) {
      const parts = (rest + chunk).split("\n");
      rest = parts.pop() ?? "";
      for (const line of parts) if (line) controller.enqueue(line);
    },
  });
}

function withSignatures(
  context: Context,
  output: ReadableStream<Uint8Array>,
  service: string,
) {
  let run = "";
  const events = new TransformStream<string, string>({
    async transform(line, controller) {
      const event = JSON.parse(line) as RunEvent;
      let shown: TerminalEvent;
      if (event.type === "ask") {
        const { answer, signed } = useKey(context, event.method, event.params);
        // Not awaited: a command that ended meanwhile has no use for it.
        void fetch(`${service}answer`, {
          method: "POST",
          body: JSON.stringify({ run, id: event.id, answer }),
          redirect: "error",
        }).catch(() => {});
        shown = { type: "signed", ...signed };
      } else {
        if (event.type === "start") run = event.run;
        shown = event;
      }
      controller.enqueue(`${JSON.stringify(shown)}\n`);
    },
  });
  return output
    .pipeThrough(new TextDecoderStream() as TransformStream<Uint8Array, string>)
    .pipeThrough(lines())
    .pipeThrough(events)
    .pipeThrough(new TextEncoderStream());
}

export async function terminal(
  context: Context,
  request: BrokerRequest,
): Promise<BrokerResponse> {
  const { pathname, searchParams } = new URL(
    request.url,
    "https://web.invalid",
  );
  const route = pathname.slice(TERMINAL_ROUTES.length);
  const method = METHODS[route];
  if (!method || request.method !== method)
    return refuse(404, "Unknown terminal route");
  searchParams.delete("community");
  const service = `${context.community.origin}/buzz-terminal/`;
  const body =
    method === "POST" ? await new Response(request.body).text() : undefined;
  let used = "";
  const send = async (refused?: string) => {
    used = await membershipToken(context, refused, "terminal");
    return fetch(`${service}${route}?${searchParams}`, {
      method,
      headers: { Authorization: `Nostr ${used}` },
      ...(body === undefined ? {} : { body }),
      redirect: "error",
    });
  };
  try {
    let response = await send();
    if (response.status === 401) response = await send(used);
    // Caddy answers for a service that isn't there, the relay where there is
    // no route to one: neither in JSON.
    const type = response.headers.get("content-type") ?? "";
    if (!/json/.test(type)) {
      await response.body?.cancel();
      return refuse(503, "The terminal isn't running on this server.");
    }
    if (response.ok && route === "run" && response.body)
      return respond(
        200,
        withSignatures(context, response.body, service),
        "application/x-ndjson",
      );
    return respond(response.status, response.body);
  } catch {
    return refuse(502, "The server can't be reached.");
  }
}
