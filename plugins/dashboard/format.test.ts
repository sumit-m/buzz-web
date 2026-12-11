import { expect, test } from "vitest";
import {
  changePercent,
  formatBytes,
  formatBytesOf,
  formatChange,
  formatDateTime,
  formatAge,
  formatDuration,
  formatTokens,
  formatUsd,
  formatWhen,
} from "./format";

const at = Date.UTC(2026, 10, 30, 3, 30) / 1000;

test("sizes use one decimal below 10 and a shared unit when they can", () => {
  expect(formatBytes(512)).toBe("512 B");
  expect(formatBytes(1.2 * 1024 ** 3)).toBe("1.2 GB");
  expect(formatBytes(42 * 1024 ** 2)).toBe("42 MB");
  expect(formatBytesOf(1.4 * 1024 ** 3, 100 * 1024 ** 3)).toBe("1.4 of 100 GB");
  expect(formatBytesOf(35 * 1024 ** 3, 1024 ** 4)).toBe("35 GB of 1.0 TB");
});

test("dates are UTC, near ones by day name", () => {
  expect(formatDateTime(at)).toBe("30 Nov 2026, 03:30 UTC");
  expect(formatWhen(at + 240, at + 3600)).toBe("today at 03:34 UTC");
  expect(formatWhen(at + 86_400, at)).toBe("tomorrow at 03:30 UTC");
  expect(formatWhen(at - 3 * 86_400, at)).toBe("27 Nov 2026, 03:30 UTC");
});

test("durations", () => {
  expect(formatDuration(130)).toBe("2 min 10 s");
  expect(formatDuration(73_850)).toBe("20 h 30 min");
  expect(formatDuration(86_400)).toBe("1 day");
});

test("changes need a base and carry their sign", () => {
  expect(changePercent(5, 0)).toBeNull();
  expect(formatChange(changePercent(150, 100) ?? 0)).toBe("+50%");
  expect(formatChange(changePercent(92, 100) ?? 0)).toBe("−8%");
});

test("tokens and dollars read short", () => {
  expect([354, 44_012, 1_436_000].map(formatTokens)).toEqual([
    "354",
    "44k",
    "1.4M",
  ]);
  expect([0, 0.004, 31.6].map(formatUsd)).toEqual([
    "$0.00",
    "<$0.01",
    "$31.60",
  ]);
});

test("figures' age reads coarse, as the page updates every minute", () => {
  expect(formatAge(3)).toBe("just now");
  expect(formatAge(47)).toBe("40 seconds ago");
  expect(formatAge(65)).toBe("1 minute ago");
  expect(formatAge(185)).toBe("3 minutes ago");
  expect(formatAge(2 * 3600 + 5)).toBe("2 hours ago");
});
