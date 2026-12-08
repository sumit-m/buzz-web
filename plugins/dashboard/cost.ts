// An agent's estimated cost: what its harness reported, plus its other
// tokens at list prices from the price data Usage uses (genai-prices).
import { useEffect, useState } from "react";
import { estimateCost, loadPrices } from "../../src/bundled/usage/pricing";
import type { Usage } from "./client";

export type Cost = Readonly<{
  usd: number;
  /** Some tokens had no list price, so the cost is at least `usd`. */
  partial: boolean;
  /** Whether there's a figure at all: a reported cost (even $0) or an estimate. */
  known: boolean;
}>;

export function costOf(usage: Usage | undefined): Cost {
  let usd = usage?.cost ?? 0;
  let partial = false;
  let known = usage?.costReported ?? false;
  for (const [model, tokens] of Object.entries(usage?.unpriced ?? {})) {
    const estimate = estimateCost(model, tokens);
    if (estimate?.usd === undefined) partial = true;
    else {
      usd += estimate.usd;
      partial ||= estimate.partial;
      known = true;
    }
  }
  return { usd, partial, known };
}

/** Whether the price data has loaded: before, costs count only what
 * harnesses reported. */
export function usePrices() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    loadPrices().then(
      () => live && setReady(true),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);
  return ready;
}
