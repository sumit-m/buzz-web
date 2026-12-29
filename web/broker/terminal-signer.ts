// What the Terminal's running command may have of the key: events signed as the
// viewer, sign-ins for this community's own relay only, and NIP-44 for the data
// `buzz` keeps encrypted to its owner (the sidebar, read state).
import { finalizeEvent, getPublicKey, nip44 } from "nostr-tools";
import type { Answer } from "../../server/terminal/provider.ts";
import type { Community } from "./community.ts";

/** What was done with the key, for the terminal's trace line. */
export type Signed =
  | { what: "sign-in" }
  | { what: "event"; kind: number }
  | { what: "encrypted" | "decrypted" | "refused" };

/** The tag that names where each kind of sign-in is for: NIP-98, NIP-42 and
 * Blossom. */
const SIGN_INS = new Map([
  [27235, "u"],
  [22242, "relay"],
  [24242, "server"],
]);

function isOurs(address: string | undefined, { origin }: Community) {
  if (!address) return false;
  // Blossom's `server` is a bare host.
  const url = address.includes("://") ? address : `https://${address}`;
  try {
    return new URL(url.replace(/^ws/, "http")).origin === origin;
  } catch {
    return false;
  }
}

const denied = (message: string) => ({
  answer: { error: "denied", message },
  signed: { what: "refused" } as const,
});

export function useKey(
  { community, key }: { community: Community; key: Uint8Array },
  method: string,
  params: readonly string[],
): { answer: Answer; signed: Signed } {
  try {
    if (method === "sign_event") {
      const { kind, tags, content, created_at, pubkey } = JSON.parse(
        params[0] ?? "",
      ) as {
        kind: number;
        tags: string[][];
        content: string;
        created_at: number;
        pubkey?: string;
      };
      if (pubkey !== undefined && pubkey !== getPublicKey(key))
        return denied(
          "Not signed: the event names someone else as its author.",
        );
      const place = SIGN_INS.get(kind);
      if (
        place &&
        !isOurs(tags.find(([name]) => name === place)?.[1], community)
      )
        return denied("Not signed: the sign-in is for another server.");
      const event = finalizeEvent({ kind, tags, content, created_at }, key);
      return {
        answer: { result: JSON.stringify(event) },
        signed: place ? { what: "sign-in" } : { what: "event", kind },
      };
    }
    const [peer = "", value = ""] = params;
    const conversation = nip44.getConversationKey(key, peer);
    if (method === "nip44_encrypt")
      return {
        answer: { result: nip44.encrypt(value, conversation) },
        signed: { what: "encrypted" },
      };
    if (method === "nip44_decrypt")
      return {
        answer: { result: nip44.decrypt(value, conversation) },
        signed: { what: "decrypted" },
      };
  } catch {
    return {
      answer: { error: "invalid_request" },
      signed: { what: "refused" },
    };
  }
  return denied("Unknown request.");
}
