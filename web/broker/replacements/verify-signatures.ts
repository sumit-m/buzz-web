// Browser replacement for browser-host/verify-signatures.mjs, whose pool runs
// Node worker threads. The broker here checks signatures in its own thread,
// yielding between chunks, with the same answers.
import { schnorr } from "@noble/curves/secp256k1.js";
import { Buffer } from "buffer";

export const VERIFY_YIELD_CHUNK = 64;

type Claim = { id?: unknown; pubkey?: unknown; sig?: unknown };

const hex = (value: unknown, length: number): value is string =>
  typeof value === "string" &&
  value.length === length &&
  /^[0-9a-f]+$/i.test(value);

/** Mirrors upstream's `verifySignatureClaim`. */
export function verifySignatureClaim(claim: unknown) {
  const { id, pubkey, sig } = (claim ?? {}) as Claim;
  if (!hex(id, 64) || !hex(pubkey, 64) || !hex(sig, 128)) return false;
  try {
    return schnorr.verify(
      Buffer.from(sig, "hex"),
      Buffer.from(id, "hex"),
      Buffer.from(pubkey, "hex"),
    );
  } catch {
    return false;
  }
}

export async function verifySignatureClaims(
  claims: readonly unknown[],
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const results = new Array<boolean>(claims.length);
  for (let i = 0; i < claims.length; i++) {
    if (i > 0 && i % VERIFY_YIELD_CHUNK === 0) {
      await new Promise((resolve) => setTimeout(resolve));
      signal?.throwIfAborted();
    }
    results[i] = verifySignatureClaim(claims[i]);
  }
  return results;
}

export function createSignatureVerifierPool() {
  return { verify: verifySignatureClaims, close() {} };
}
