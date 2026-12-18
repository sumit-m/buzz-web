/** A text file with line numbers, highlighted by the diff viewer's Shiki
 * worker when its language has a grammar; plain when it is too long. */
import { useEffect, useMemo, useState } from "react";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import {
  getFiletypeFromFileName,
  getHighlighterIfLoaded,
  preloadHighlighter,
} from "@pierre/diffs";
import { File as PierreFile, WorkerPoolContext } from "@pierre/diffs/react";
import { bundledLanguages } from "../../src/bundled/diffs/grammars";
import { useHighlightWorker } from "../../src/bundled/diffs/highlight-worker";
import { useColorMode } from "../../src/shared/color-mode";
import styles from "./Viewer.module.css";

const theme = { light: "pierre-light", dark: "pierre-dark" } as const;

/** The colour behind the code, in place of the theme's own black or white,
 * which an ancestor in the shadow root computes for the code to inherit:
 * `--viewer-code-surface` when a container sets it, else the panel's own in
 * dark and the inset grey in light. */
const BACKGROUND = {
  dark: "pre { --diffs-bg: var(--viewer-code-surface, var(--surface-panel)) !important; }",
  light:
    "pre { --diffs-bg: var(--viewer-code-surface, var(--surface-inset)) !important; }",
} as const;

/** Bigger files show as plain text: every line is drawn at once, and
 * highlighting grows with size. */
const MAX_LINES_DRAWN = 20_000;
const MAX_CHARS_HIGHLIGHTED = 1024 * 1024;

/** Extensions @pierre/diffs doesn't map, as a grammar it has. */
const LANGUAGE_BY_EXTENSION: Record<string, string> = { svg: "xml" };

function languageFor(name: string) {
  const extension = name.toLowerCase().split(".").pop() ?? "";
  const language =
    LANGUAGE_BY_EXTENSION[extension] ?? getFiletypeFromFileName(name);
  return Object.hasOwn(bundledLanguages, language) ? language : "text";
}

export function CodeFile({ name, text }: { name: string; text: string }) {
  const lang = useMemo(() => languageFor(name), [name]);
  const file = useMemo(
    () => ({
      name,
      contents: text,
      lang,
      cacheKey: bytesToHex(sha256(utf8ToBytes(`${lang}\n${text}`))),
    }),
    [lang, name, text],
  );
  const drawable = useMemo(
    () =>
      text.length <= MAX_CHARS_HIGHLIGHTED &&
      text.split("\n", MAX_LINES_DRAWN + 1).length <= MAX_LINES_DRAWN,
    [text],
  );
  const [ready, setReady] = useState(
    () => !!getHighlighterIfLoaded({ theme, langs: [lang] }),
  );
  const [failed, setFailed] = useState(false);
  const themeType = useColorMode();
  const workers = useHighlightWorker();
  useEffect(() => {
    if (!drawable) return;
    let active = true;
    void preloadHighlighter({
      themes: [theme.light, theme.dark],
      langs: [lang],
      preferredHighlighter: "shiki-js",
    }).then(
      () => active && setReady(true),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, [drawable, lang]);
  if (!drawable || failed || !ready)
    return (
      <pre className={`text-code ${styles.code}`} data-testid="viewer-code">
        {text}
      </pre>
    );
  return (
    <div className={styles.codeFile} data-testid="viewer-code">
      <WorkerPoolContext.Provider value={workers}>
        <PierreFile
          key={`${workers ? "worker" : "main"}-${themeType}`}
          file={file}
          options={{
            theme,
            themeType,
            disableFileHeader: true,
            overflow: lang === "text" ? "wrap" : "scroll",
            tokenizeMaxLineLength: 2_000,
            unsafeCSS: BACKGROUND[themeType],
          }}
        />
      </WorkerPoolContext.Provider>
    </div>
  );
}
