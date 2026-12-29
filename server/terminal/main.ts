// The web client's Terminal (plugins/terminal): runs one `buzz` command for a
// signed-in member and shows what it says. There is no shell and no file of
// anyone's here, and no key: what the command wants signed is asked of the
// person's browser while it runs (provider.ts), so it can do what they can.
//
//   GET  /buzz-terminal/health
//   GET  /buzz-terminal/help?command=messages&command=send
//                                  its commands and options, for suggestions
//   POST /buzz-terminal/run {args}  the command's output as it comes, a line
//                                  of JSON each (`RunEvent`), and what it
//                                  wants signed; closing it stops the command
//   POST /buzz-terminal/answer {run, id, answer}
//                                  a signature, or why there is none. `run`
//                                  is a secret only that browser was told
//   POST /buzz-terminal/stop {run}
//
// `help` and `run` carry the token Folders use (server/files/memberships.ts),
// which the relay confirms: only members run anything. Started by its socket
// (deploy/terminal) and gone after IDLE_MS without a request. As the file
// server, one process serves every community here, by the request's Host.
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { text } from "node:stream/consumers";
import { member } from "../files/folders";
import { failure, send } from "../files/reply";
import { createHelp } from "./help";
import { refusal } from "./policy";
import { isRunning, run, running, runOf } from "./run";

const env = process.env;
const PROGRAM = env.BUZZ_TERMINAL_PROGRAM ?? "/opt/buzz-agents/bin/buzz";
const IDLE_MS = 5 * 60_000;
const MAX_RUNNING = 8;
const MAX_BODY = 256 * 1024;
const MAX_ARGS = 200;

const RELAYS = new Map(
  (env.BUZZ_RELAY_URLS ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean)
    .map((origin) => [new URL(origin).host, origin]),
);
if (!RELAYS.size) {
  console.error("terminal: set BUZZ_RELAY_URLS to the relays' origins");
  process.exit(2);
}
const ORIGINS = new Set(RELAYS.values());
const help = createHelp(PROGRAM);
let lastRequest = Date.now();

function relayFor(request: IncomingMessage) {
  const relay = RELAYS.get((request.headers.host ?? "").toLowerCase());
  if (!relay) throw failure("Unknown community", 404);
  return relay;
}

async function bodyOf(request: IncomingMessage) {
  if (!(Number(request.headers["content-length"]) <= MAX_BODY))
    throw failure("The command is too long.", 413);
  try {
    return JSON.parse(await text(request)) as Record<string, unknown>;
  } catch {
    throw failure("Invalid request", 400);
  }
}

function argsIn(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length > MAX_ARGS ||
    !value.every((arg) => typeof arg === "string" && !arg.includes("\0"))
  )
    throw failure("Invalid command", 400);
  return value;
}

async function runCommand(request: IncomingMessage, response: ServerResponse) {
  const relay = relayFor(request);
  const viewer = await member(relay, request.headers.authorization);
  const args = argsIn((await bodyOf(request)).args);
  const refused = refusal(args);
  if (refused) throw failure(refused, 422);
  if (isRunning(viewer))
    throw failure(
      "Your last command is still running, maybe in another tab.",
      409,
    );
  if (running() >= MAX_RUNNING)
    throw failure("The server is busy. Try again in a moment.", 503);
  const gone = new AbortController();
  response.on("close", () => gone.abort());
  response.writeHead(200, {
    "content-type": "application/x-ndjson",
    "cache-control": "no-store",
  });
  await run(
    {
      program: PROGRAM,
      args,
      viewer,
      relay,
      ca: env.NODE_EXTRA_CA_CERTS,
    },
    (event) => response.write(`${JSON.stringify(event)}\n`),
    gone.signal,
  );
  response.end();
}

async function answer(request: IncomingMessage, response: ServerResponse) {
  const body = await bodyOf(request);
  const current = runOf(body.run);
  if (!current) throw failure("The command has ended", 404);
  current.answer(
    Number(body.id),
    body.answer as Parameters<typeof current.answer>[1],
  );
  send(response, 200, {});
}

const server = createServer(async (request, response) => {
  lastRequest = Date.now();
  const { origin } = request.headers;
  if (origin && ORIGINS.has(origin))
    response.setHeader("access-control-allow-origin", origin);
  response.setHeader("vary", "origin");
  try {
    const url = new URL(request.url ?? "/", "http://terminal.invalid");
    const route = `${request.method} ${url.pathname}`;
    if (request.method === "OPTIONS") {
      response.writeHead(204, {
        "access-control-allow-methods": "GET, POST",
        "access-control-allow-headers": "authorization, content-type",
        "access-control-max-age": "600",
      });
      response.end();
    } else if (route === "GET /buzz-terminal/health")
      send(response, 200, { ok: true });
    else if (route === "GET /buzz-terminal/help") {
      await member(relayFor(request), request.headers.authorization);
      const found = await help(url.searchParams.getAll("command").slice(0, 4));
      if (!found) throw failure("No such command", 404);
      send(response, 200, found);
    } else if (route === "POST /buzz-terminal/run")
      await runCommand(request, response);
    else if (route === "POST /buzz-terminal/answer")
      await answer(request, response);
    else if (route === "POST /buzz-terminal/stop") {
      runOf((await bodyOf(request)).run)?.stop();
      send(response, 200, {});
    } else throw failure("Unknown route", 404);
  } catch (error) {
    const status = (error as { status?: number }).status ?? 500;
    // What was typed stays out of the log.
    if (status >= 500)
      console.warn(`${request.method} failed: ${(error as Error).message}`);
    if (response.headersSent) response.destroy();
    else
      send(response, status, {
        error:
          status === 500
            ? "The command couldn't be started."
            : (error as Error).message,
      });
  }
});

for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => process.exit(0));
setInterval(() => {
  if (!running() && Date.now() - lastRequest > IDLE_MS) process.exit(0);
}, 30_000).unref();
if (env.LISTEN_FDS === "1") server.listen({ fd: 3 });
else server.listen(env.BUZZ_TERMINAL_SOCKET ?? Number(env.PORT ?? 8093));
console.log(`terminal: runs ${PROGRAM} for ${[...ORIGINS].join(", ")}`);
