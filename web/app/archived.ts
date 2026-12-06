import { useEffect, useSyncExternalStore } from "react";
import type {
  IdentityArchiveSnapshot,
  IdentityArchives,
} from "../../src/features/relay/identity-archives";

const none: IdentityArchiveSnapshot = Object.freeze({
  status: "unavailable",
  archived: [],
});
const read = () => none;
const listen = () => () => {};

/** Whether this identity is archived in the community `archives` belongs to,
 * from the last known archive list (a disabled server agent is archived).
 * Asks the relay for the list in the background the first time. */
export function useArchived(
  archives: IdentityArchives | undefined,
  pubkey: string,
) {
  const snapshot = useSyncExternalStore(
    archives?.subscribe ?? listen,
    archives?.snapshot ?? read,
    archives?.snapshot ?? read,
  );
  useEffect(() => {
    void archives?.ensure({ background: true }).catch(() => {});
  }, [archives]);
  return snapshot.archived.includes(pubkey);
}
