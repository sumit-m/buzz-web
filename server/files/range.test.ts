import { expect, test } from "vitest";
import { byteRange } from "./range";

test("byte ranges for video seeking", () => {
  expect(byteRange("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 });
  expect(byteRange("bytes=900-", 1000)).toEqual({ start: 900, end: 999 });
  expect(byteRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
  expect(byteRange("bytes=0-5000", 1000)).toEqual({ start: 0, end: 999 });
  expect(byteRange("bytes=2000-", 1000)).toBe(null);
  expect(byteRange("bytes=-", 1000)).toBe(null);
  expect(byteRange(undefined, 1000)).toBe(null);
});
