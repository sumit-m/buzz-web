/** How the viewer and the editor draw code with @pierre/diffs, alike. */
import { getFiletypeFromFileName } from "@pierre/diffs";
import { bundledLanguages } from "../../../src/bundled/diffs/grammars";

export const theme = { light: "pierre-light", dark: "pierre-dark" } as const;

/** The colour behind the code, in place of the theme's own black or white,
 * which an ancestor in the shadow root computes for the code to inherit:
 * `--viewer-code-surface` when a container sets it, else the inset colour. */
export const BACKGROUND =
  "pre { --diffs-bg: var(--viewer-code-surface, var(--surface-inset)) !important; }";

/** Longer lines stay one colour. */
export const MAX_LINE_HIGHLIGHTED = 2_000;

/** Prose wraps while it is written; code scrolls sideways. */
export const WRAPS = new Set(["text", "markdown", "mdx"]);

/** Extensions @pierre/diffs doesn't map, as a grammar it has. */
const LANGUAGE_BY_EXTENSION: Record<string, string> = { svg: "xml" };

export function languageFor(name: string) {
  const extension = name.toLowerCase().split(".").pop() ?? "";
  const language =
    LANGUAGE_BY_EXTENSION[extension] ?? getFiletypeFromFileName(name);
  return Object.hasOwn(bundledLanguages, language) ? language : "text";
}
