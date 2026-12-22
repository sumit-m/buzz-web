// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { TINT_PALETTE_KEY } from "./tint-palette.ts";

const shown = () => document.documentElement.dataset.tintPalette;
const start = async () => {
  vi.resetModules();
  return import("./tint-palette.ts");
};

afterEach(() => localStorage.clear());

test("the chosen palette is painted, kept, and painted again at startup", async () => {
  const { setTintPalette } = await start();
  expect(shown()).toBe("pastel");
  setTintPalette("vivid");
  expect(shown()).toBe("vivid");
  delete document.documentElement.dataset.tintPalette;
  await start();
  expect(shown()).toBe("vivid");
  localStorage.setItem(TINT_PALETTE_KEY, "unknown");
  await start();
  expect(shown()).toBe("pastel");
});
