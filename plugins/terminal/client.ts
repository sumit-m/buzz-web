// The terminal's requests, answered by the broker (web/broker/terminal.ts).
import type { Help } from "../../server/terminal/help";
import type { TerminalEvent } from "../../web/broker/terminal";
import { communityOrigin, inCommunity } from "../../web/app/community";
import { callServer } from "../shared/server-call";

export type { TerminalEvent };

const route = (path: string) => inCommunity(`/api/web/terminal/${path}`);

/** Whether this community's server has its terminal on; Caddy answers, and
 * nothing is started for it. */
export async function isOn() {
  const response = await fetch(`${communityOrigin()}/buzz-terminal/on`, {
    cache: "no-store",
  }).catch(() => undefined);
  return response?.status === 204;
}

const helps = new Map<string, Promise<Help | undefined>>();

export function help(command: readonly string[]) {
  const url = route(
    `help?${new URLSearchParams(command.map((word) => ["command", word]))}`,
  );
  let found = helps.get(url);
  if (!found) {
    found = callServer<Help>(url, undefined);
    helps.set(url, found);
    found.catch(() => helps.delete(url));
  }
  return found;
}

/** Runs the command and tells `tell` what comes, until it ends. */
export async function run(
  args: readonly string[],
  tell: (event: TerminalEvent) => void,
) {
  const response = await fetch(route("run"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ args }),
  });
  if (!response.ok || !response.body) {
    const { error } = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    throw new Error(error ?? "The command couldn't be started.");
  }
  const reader = response.body
    .pipeThrough(new TextDecoderStream() as TransformStream<Uint8Array, string>)
    .getReader();
  let rest = "";
  let ended = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = (rest + value).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) {
      const event = JSON.parse(line) as TerminalEvent;
      ended ||= event.type === "end";
      tell(event);
    }
  }
  if (!ended)
    throw new Error("The connection was lost before the command finished.");
}

export const stop = (id: string) =>
  callServer(route("stop"), undefined, { run: id });
