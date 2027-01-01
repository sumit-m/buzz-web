/** People's profiles, as every plugin names them. */
import { useEffect, useSyncExternalStore } from "react";
import type { RelaySession } from "../../src/features/relay/session";
import { formatPublicKey } from "../../src/shared/identity/public-key";

export type Profiles = ReturnType<RelaySession["profiles"]["snapshot"]>;

/** The profiles loaded so far, those of `pubkeys` among them soon. */
export function useProfiles(session: RelaySession, pubkeys: readonly string[]) {
  const profiles = useSyncExternalStore(
    session.profiles.subscribe,
    session.profiles.snapshot,
    session.profiles.snapshot,
  );
  const key = [...new Set(pubkeys)].sort().join(",");
  useEffect(() => {
    if (key) void session.profiles.ensure(key.split(",")).catch(() => {});
  }, [session, key]);
  return profiles;
}

export const profileName = (profiles: Profiles, pubkey: string) => {
  const profile = profiles.get(pubkey);
  return profile && !profile.nameIsFallback
    ? profile.name
    : (formatPublicKey(pubkey) ?? pubkey.slice(0, 8));
};

/** The profile a commit author's name belongs to, when one is loaded. */
export function authorKey(profiles: Profiles, name: string) {
  for (const [pubkey, profile] of profiles)
    if (!profile.nameIsFallback && profile.name === name) return pubkey;
  return undefined;
}
