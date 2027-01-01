/** What changed in a text file, framed and coloured as `CodeFile` and the
 * editor show it. `patch` is of that one file. */
import { PatchDiff, WorkerPoolContext } from "@pierre/diffs/react";
import { useHighlightWorker } from "../../../src/bundled/diffs/highlight-worker";
import { useColorMode } from "../../../src/shared/color-mode";
import {
  BACKGROUND,
  languageFor,
  MAX_LINE_HIGHLIGHTED,
  theme,
  WRAPS,
} from "./code";
import styles from "./Viewer.module.css";

export function CodeChanges({ name, patch }: { name: string; patch: string }) {
  const themeType = useColorMode();
  const workers = useHighlightWorker();
  return (
    <section
      aria-label={`Changes to ${name}`}
      className={styles.codeFile}
      data-testid="viewer-changes"
    >
      <WorkerPoolContext.Provider value={workers}>
        <PatchDiff
          key={`${workers ? "worker" : "main"}-${themeType}`}
          options={{
            theme,
            themeType,
            diffStyle: "unified",
            diffIndicators: "classic",
            disableFileHeader: true,
            overflow: WRAPS.has(languageFor(name)) ? "wrap" : "scroll",
            tokenizeMaxLineLength: MAX_LINE_HIGHLIGHTED,
            unsafeCSS: BACKGROUND,
          }}
          patch={patch}
        />
      </WorkerPoolContext.Provider>
    </section>
  );
}
