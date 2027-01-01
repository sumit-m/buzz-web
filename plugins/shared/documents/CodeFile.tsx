/** A text file with line numbers, highlighted by the diff viewer's Shiki
 * worker when its language has a grammar; plain when it is too long. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { getHighlighterIfLoaded, preloadHighlighter } from "@pierre/diffs";
import { File as PierreFile, WorkerPoolContext } from "@pierre/diffs/react";
import { useHighlightWorker } from "../../../src/bundled/diffs/highlight-worker";
import { useColorMode } from "../../../src/shared/color-mode";
import { BACKGROUND, languageFor, MAX_LINE_HIGHLIGHTED, theme } from "./code";
import styles from "./Viewer.module.css";

/** Bigger files show as plain text: every line is drawn at once, and
 * highlighting grows with size. */
const MAX_LINES_DRAWN = 20_000;
const MAX_CHARS_HIGHLIGHTED = 1024 * 1024;

/** A line of the file on screen, marked and scrolled to; a new one each time it
 * is asked for. */
export type ShownLine = Readonly<{ line: number }>;

export function CodeFile({
  line,
  name,
  text,
}: {
  line?: ShownLine | null;
  name: string;
  text: string;
}) {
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
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(line);
  latest.current = line;
  const scrolled = useRef<ShownLine>(undefined);
  const scroll = useCallback(() => {
    const wanted = latest.current;
    if (!wanted || scrolled.current === wanted) return;
    // The number, not the line: a long one would scroll the code sideways.
    const number = box.current
      ?.querySelector("diffs-container")
      ?.shadowRoot?.querySelector(`[data-column-number="${wanted.line}"]`);
    if (!number) return;
    scrolled.current = wanted;
    number.scrollIntoView({ block: "center" });
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `line` is what is scrolled to
  useEffect(scroll, [line, scroll]);
  const selected = useMemo(
    () => (line ? { start: line.line, end: line.line } : null),
    [line],
  );
  if (!drawable || failed || !ready)
    return (
      <pre className={`text-code ${styles.code}`} data-testid="viewer-code">
        {text}
      </pre>
    );
  return (
    <div className={styles.codeFile} data-testid="viewer-code" ref={box}>
      <WorkerPoolContext.Provider value={workers}>
        <PierreFile
          key={`${workers ? "worker" : "main"}-${themeType}`}
          file={file}
          selectedLines={selected}
          options={{
            onPostRender: scroll,
            theme,
            themeType,
            disableFileHeader: true,
            overflow: lang === "text" ? "wrap" : "scroll",
            tokenizeMaxLineLength: MAX_LINE_HIGHLIGHTED,
            unsafeCSS: BACKGROUND,
          }}
        />
      </WorkerPoolContext.Provider>
    </div>
  );
}
