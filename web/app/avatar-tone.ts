import { useSyncExternalStore } from "react";
import { canonicalPublicKey } from "../../src/shared/identity/public-key";
import { TINTS } from "./tint";

const nameKey = (name: string) => name.trim().toLowerCase();

/** The colour slot for an avatar without a picture: 0.X's hash of the
 * lower-cased name (UserAvatar.tsx fallbackColorClass) over our tints,
 * painted by web/app/theme.css. */
function nameTone(name: string): number {
  const hash = Array.from(nameKey(name)).reduce(
    (value, character) => (value * 31 + (character.codePointAt(0) ?? 0)) >>> 0,
    0,
  );
  return hash % TINTS;
}

/** The viewer's agents' slots, by name (plugins/agent-colours). */
let assigned = new Map<string, number>();
const listeners = new Set<() => void>();

/** Gives the viewer's agents different colours until every tint is used,
 * then again for the next ones. In list order, each agent takes its name's
 * colour when it's free, otherwise the next free one, so adding an agent
 * moves no other. */
export function assignAgentTones(names: readonly string[]) {
  const next = new Map<string, number>();
  const used = new Set<number>();
  for (const name of names) {
    const key = nameKey(name);
    if (!key || next.has(key)) continue;
    if (used.size === TINTS) used.clear();
    let tone = nameTone(key);
    while (used.has(tone)) tone = (tone + 1) % TINTS;
    used.add(tone);
    next.set(key, tone);
  }
  if (
    next.size === assigned.size &&
    [...next].every(([key, tone]) => assigned.get(key) === tone)
  )
    return;
  assigned = next;
  for (const listener of listeners) listener();
}

export function avatarTone(name: string): number {
  return assigned.get(nameKey(name)) ?? nameTone(name);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const current = () => assigned;

/** `avatarTone`, re-rendering when the agents' colours change. */
export function useAvatarTone(name: string): number {
  useSyncExternalStore(subscribe, current, current);
  return avatarTone(name);
}

/** 0.X's initials for an identity known only by its key (initials.ts
 * keyTailInitials): two letters from the npub's tail, which a compact key
 * shows, rather than the `n` every npub starts with. */
export function keyInitials(pubkey: string): string | undefined {
  return canonicalPublicKey(pubkey)?.slice(-4, -2).toUpperCase();
}
