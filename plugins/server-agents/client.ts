/**
 * buzz-agents' API on the community's server, through the web worker
 * (`web/broker/server-agents.ts`), which signs each request as the owner.
 */
import { relayOrigin } from "../../src/features/communities/destination";
import type { NipOaAuthorization } from "../../src/features/host/service";

const ROUTES = "/api/web/server-agents/agents";

export type ServerAgent = Readonly<{
  pubkey: string;
  name: string;
  harness: string;
  model?: string;
  about?: string | null;
  /** The owner's attestation is on the server. */
  attested: boolean;
}>;

/** A route for `community` (its wss:// or https:// URL). */
function route(community: string, path = "") {
  const origin = relayOrigin(community);
  const query =
    origin === location.origin
      ? ""
      : `?community=${encodeURIComponent(origin)}`;
  return `${ROUTES}${path}${query}`;
}

async function call<T>(
  url: string,
  signal: AbortSignal,
  body?: unknown,
): Promise<T | undefined> {
  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    signal,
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
    throw new Error(
      typeof reason === "string" && reason
        ? reason
        : `The server answered ${response.status}`,
    );
  }
  return response.status === 204 ? undefined : ((await response.json()) as T);
}

export async function listServerAgents(community: string, signal: AbortSignal) {
  return (await call<ServerAgent[]>(route(community), signal)) ?? [];
}

export const activate = (
  community: string,
  pubkey: string,
  auth: NipOaAuthorization,
  signal: AbortSignal,
) => call<void>(route(community, `/${pubkey}/activate`), signal, { auth });

export const checkProfile = (
  community: string,
  pubkey: string,
  profile: Readonly<{ name: string; picture?: string }>,
  signal: AbortSignal,
) => call<void>(route(community, `/${pubkey}/profile`), signal, profile);

export const remove = (
  community: string,
  pubkey: string,
  signal: AbortSignal,
) => call<void>(route(community, `/${pubkey}/remove`), signal, {});
