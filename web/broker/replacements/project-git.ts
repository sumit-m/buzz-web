// Browser replacement for browser-host/project-git.mjs, which runs the `git`
// program. A browser can't, and keeps no copy of a repository: the read goes
// to the web client's repository server (server/repo-files, next to the
// relay), with a NIP-98 token for the repository signed here, the only place
// that holds the key. The server runs upstream's own snapshot reader, so the
// shape is upstream's.
import { Buffer } from "buffer";
import { finalizeEvent } from "nostr-tools";
import { parseGitRead } from "../../../src/features/repos/git.ts";

export const failure = (message: string, status: number) =>
  Object.assign(new Error(message), { status });

export function repositoryUrl(relay: string, owner: string, dtag: string) {
  const url = `${relay}/git/${owner}/${dtag}.git`;
  const origin = new URL(url);
  if (
    !["https:", "http:"].includes(origin.protocol) ||
    origin.username ||
    origin.password
  )
    throw new Error("Invalid repository origin");
  return url;
}

/** Reused for a little under the relay's NIP-98 window, so the server can
 * skip asking the relay again for a while. */
const TOKEN_REUSE_S = 40;
const tokens = new Map<string, { token: string; at: number }>();

/** A NIP-98 token for one repository's git URL; the relay checks it on every
 * git route (it ignores the method there). */
export function repositoryToken(url: string, key: Uint8Array) {
  const now = Math.floor(Date.now() / 1000);
  const kept = tokens.get(url);
  if (kept && now - kept.at < TOKEN_REUSE_S) return kept.token;
  const event = finalizeEvent(
    {
      kind: 27235,
      created_at: now,
      content: "",
      tags: [
        ["u", url],
        ["method", "GET"],
      ],
    },
    key,
  );
  const token = Buffer.from(JSON.stringify(event)).toString("base64");
  tokens.set(url, { token, at: now });
  return token;
}

export function forgetRepositoryTokens() {
  tokens.clear();
}

export async function readProjectGit({
  input,
  relay,
  key,
  signal,
}: {
  input: unknown;
  relay: string;
  key: Uint8Array;
  signal: AbortSignal;
}) {
  const read = parseGitRead(input);
  const url = repositoryUrl(relay, read.owner, read.dtag);
  const query = new URLSearchParams({
    owner: read.owner,
    dtag: read.dtag,
    ...(read.commit ? { commit: read.commit } : {}),
    ...(read.path ? { path: read.path } : {}),
  });
  let response: Response;
  try {
    response = await fetch(`${relay}/repo-files/snapshot?${query}`, {
      headers: { Authorization: `Nostr ${repositoryToken(url, key)}` },
      redirect: "error",
      signal,
    });
  } catch {
    throw failure("Repository read failed", signal.aborted ? 503 : 502);
  }
  if (!response.ok) {
    console.warn(
      `Repository read of ${read.owner.slice(0, 8)}…/${read.dtag} failed: ${response.status}`,
    );
    throw failure(
      "Repository read failed",
      [401, 403, 404].includes(response.status) ? response.status : 502,
    );
  }
  return response.json();
}
