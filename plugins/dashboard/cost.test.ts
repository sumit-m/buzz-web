import { expect, test } from "vitest";
import { loadPrices } from "../../src/bundled/usage/pricing";
import type { Usage } from "./client";
import { costOf } from "./cost";

const none = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

test("reported cost and list-price estimates add up; an unknown model is partial", async () => {
  await loadPrices();
  // OpenCode Go's four test turns: Kimi K3 at Moonshot's list price.
  const kimi = {
    input: 18_751,
    output: 1_863,
    cacheRead: 83_200,
    cacheWrite: 0,
  };
  const usage: Usage = {
    ...none,
    cost: 0.1,
    costReported: true,
    unpriced: { "kimi-k3": kimi },
    images: 0,
    videos: 0,
  };
  const cost = costOf(usage);
  expect(cost.partial).toBe(false);
  expect(cost.usd).toBeCloseTo(0.1 + 0.1092, 3);
  expect(costOf({ ...usage, unpriced: { "no-such-model": kimi } })).toEqual({
    usd: 0.1,
    partial: true,
    known: true,
  });
  // mage reports $0: free, where no report at all is unknown.
  const free = { ...usage, cost: 0, unpriced: {} };
  expect(costOf(free)).toEqual({ usd: 0, partial: false, known: true });
  expect(costOf({ ...free, costReported: false }).known).toBe(false);
});
