/** Which set of tints web/app/theme.css paints with: a choice of this
 * device's, as the accent colour is. `bundled.ts` loads it at startup. */
import { createStore } from "../../plugins/shared/store";

export const TINT_PALETTES = ["pastel", "vivid"] as const;
export type TintPalette = (typeof TINT_PALETTES)[number];

export const TINT_PALETTE_KEY = "buzz-web-tint-palette.v1";

const parse = (value: unknown): TintPalette =>
  value === "vivid" ? "vivid" : "pastel";

function saved(): TintPalette {
  try {
    return parse(localStorage.getItem(TINT_PALETTE_KEY));
  } catch {
    return "pastel";
  }
}

const palette = createStore<TintPalette>("pastel");

function show(next: TintPalette) {
  document.documentElement.dataset.tintPalette = next;
  palette.set(next);
}

if (typeof document !== "undefined") {
  show(saved());
  window.addEventListener("storage", ({ key }) => {
    if (key === null || key === TINT_PALETTE_KEY) show(saved());
  });
}

export function setTintPalette(next: TintPalette) {
  show(next);
  try {
    localStorage.setItem(TINT_PALETTE_KEY, next);
  } catch {
    // Without storage the choice lasts until this page closes.
  }
}

export const useTintPalette = palette.use;
