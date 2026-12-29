// Calls to the APIs beside the relay that the broker signs for the viewer
// (buzz-agents' `/server-agents/` and `/server-admin/`), and the read hook
// the pages built on them share.
import { sentence } from "./sentence";
import { useEffect, useRef, useState } from "react";
import { relayOrigin } from "../../src/features/communities/destination";

export const messageOf = (reason: unknown) =>
  reason instanceof Error ? reason.message : String(reason);

/** The server's refusal, with its status. */
export class ServerError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** `routes` + `path` for `community` (its wss:// or https:// URL), with
 * `params`; the broker reads another community's from `community`. */
export function serverRoute(
  routes: string,
  community: string,
  path = "",
  params: Record<string, string> = {},
) {
  const origin = relayOrigin(community);
  const query = new URLSearchParams(params);
  if (origin !== location.origin) query.set("community", origin);
  const search = query.toString();
  return `${routes}${path}${search ? `?${search}` : ""}`;
}

/** A GET of `url`, or a POST of `body` as JSON; undefined for 204. A
 * refusal throws `ServerError` with the server's own message. */
export async function callServer<T>(
  url: string,
  signal: AbortSignal | undefined,
  body?: unknown,
): Promise<T | undefined> {
  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    signal: signal ?? null,
    ...(body === undefined
      ? {}
      : {
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  if (!response.ok) {
    const reason = await response
      .json()
      .then((value: { error?: unknown }) => value.error)
      .catch(() => undefined);
    throw new ServerError(
      sentence(
        typeof reason === "string" && reason
          ? reason
          : `The server returned an error (${response.status})`,
      ),
      response.status,
    );
  }
  return response.status === 204 ? undefined : ((await response.json()) as T);
}

/** What `read` answers, asked again when `key` changes or on `reload()`.
 * With `fresh`, what was read before goes while it asks; with `skip`,
 * nothing is asked. `settled` says the answer is for the current ask. */
export function useRead<T>(
  read: (signal: AbortSignal) => Promise<T>,
  key: string,
  { fresh = false, skip = false } = {},
) {
  const [state, setState] = useState<{
    value?: T;
    error?: string;
    asked?: string;
  }>({});
  const [reads, setReads] = useState(0);
  const asked = `${key}\n${reads}`;
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    if (skip) return;
    const controller = new AbortController();
    if (fresh) setState({});
    latest.current(controller.signal).then(
      (value) => setState({ value, asked }),
      (error: unknown) => {
        if (!controller.signal.aborted)
          setState({ error: messageOf(error), asked });
      },
    );
    return () => controller.abort();
  }, [asked, skip, fresh]);
  return {
    value: state.value,
    error: state.error,
    settled: state.asked === asked,
    reload: () => setReads((count) => count + 1),
  };
}
