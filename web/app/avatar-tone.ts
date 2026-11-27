import { canonicalPublicKey } from "../../src/shared/identity/public-key";

/** 0.X's colour slot for an avatar without a picture (UserAvatar.tsx
 * fallbackColorClass): a hash of the lower-cased name over seven colours,
 * painted by web/app/theme.css. */
export function avatarTone(name: string): number {
  const hash = Array.from(name.trim().toLowerCase()).reduce(
    (value, character) => (value * 31 + (character.codePointAt(0) ?? 0)) >>> 0,
    0,
  );
  return hash % 7;
}

/** 0.X's initials for an identity known only by its key (initials.ts
 * keyTailInitials): two letters from the npub's tail, which a compact key
 * shows, rather than the `n` every npub starts with. */
export function keyInitials(pubkey: string): string | undefined {
  return canonicalPublicKey(pubkey)?.slice(-4, -2).toUpperCase();
}
