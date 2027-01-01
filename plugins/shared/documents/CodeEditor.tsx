/** A text file in @pierre/diffs' own editor, coloured and numbered as
 * `CodeFile` shows it: undo, find and replace, comments, brackets. It fills
 * its container and scrolls in it, drawing only the lines near the screen. */
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { getHighlighterIfLoaded, preloadHighlighter } from "@pierre/diffs";
import { Editor, EditStateManager } from "@pierre/diffs/edit";
import {
  EditProvider,
  File as PierreFile,
  Virtualizer,
  WorkerPoolContext,
} from "@pierre/diffs/react";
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

/** The key an editor's undo history is held under while another view of the
 * same text is on screen, a new one whenever the language changes: the editor
 * for a new language opens with the text so far, never with what an earlier one
 * held. Let go of when the owner unmounts; in memory only. */
export function useEditHistory(language: string) {
  const [held] = useState(() => ({ language: "", keys: [] as string[] }));
  if (held.language !== language) {
    held.language = language;
    held.keys.push(crypto.randomUUID());
  }
  useEffect(
    () => () => {
      // The editor lets go of its history as it unmounts, after its owner.
      setTimeout(() => {
        for (const key of held.keys) EditStateManager.clear("file", key);
      });
    },
    [held],
  );
  return held.keys.at(-1) ?? "";
}

export function CodeEditor({
  focus = true,
  history,
  name,
  onChange,
  text,
}: {
  /** Takes the keyboard as it opens. */
  focus?: boolean;
  /** From `useEditHistory`. */
  history: string;
  name: string;
  onChange(text: string): void;
  /** What it opens with, as `name`; it holds the text itself from then on. */
  text: string;
}) {
  // Given another name or text, the library would start over with it.
  const [file] = useState(() => ({
    name,
    contents: text,
    lang: languageFor(name),
  }));
  const { lang } = file;
  const [ready, setReady] = useState(
    () => !!getHighlighterIfLoaded({ theme, langs: [lang] }),
  );
  useEffect(() => {
    let active = true;
    const show = () => active && setReady(true);
    void preloadHighlighter({
      themes: [theme.light, theme.dark],
      langs: [lang],
      preferredHighlighter: "shiki-js",
    }).then(show, show);
    return () => {
      active = false;
    };
  }, [lang]);
  const themeType = useColorMode();
  const workers = useHighlightWorker();
  const editor = useRef<Editor<"file">>(undefined);
  const [editorOptions] = useState(() => ({
    ownsVerticalViewport: true,
    onAttach(attached: Editor<"file">) {
      const first = editor.current === undefined;
      editor.current = attached;
      if (first && focus)
        requestAnimationFrame(() => attached.focus({ preventScroll: true }));
    },
  }));
  // Tab indents, so Escape and then Tab is the keyboard's way out.
  const leaves = useRef(false);
  const onKeyDownCapture = (event: KeyboardEvent) => {
    if (event.key === "Tab" && leaves.current) event.stopPropagation();
    if (event.key !== "Shift") leaves.current = event.key === "Escape";
  };
  // A press below the last line goes to the end of the text.
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const at = editor.current;
    if (!at || !(event.target as Element).matches(`.${styles.editorScroll}`))
      return;
    if (event.nativeEvent.offsetX >= (event.target as Element).clientWidth)
      return;
    event.preventDefault();
    const lines = at.getText().split(/\r\n|\r|\n/);
    const end = {
      line: lines.length - 1,
      character: lines.at(-1)?.length ?? 0,
    };
    at.setSelections([{ start: end, end, direction: "none" }]);
    at.focus();
  };
  if (!ready) return null;
  return (
    <div
      className={`${styles.codeFile} ${styles.editor}`}
      data-testid="viewer-editor"
      onKeyDownCapture={onKeyDownCapture}
      onPointerDown={onPointerDown}
    >
      <WorkerPoolContext.Provider value={workers}>
        <EditProvider
          createEditor={(type, options, key) => new Editor(type, options, key)}
        >
          <Virtualizer className={styles.editorScroll ?? ""}>
            <PierreFile
              edit
              editorOptions={editorOptions}
              editStateKey={history}
              file={file}
              key={workers ? "worker" : "main"}
              onEditChange={(event) => onChange(event.file.contents)}
              onEditComplete={() => "accept"}
              options={{
                theme,
                themeType,
                disableFileHeader: true,
                overflow: WRAPS.has(lang) ? "wrap" : "scroll",
                tokenizeMaxLineLength: MAX_LINE_HIGHLIGHTED,
                unsafeCSS: BACKGROUND,
              }}
            />
          </Virtualizer>
        </EditProvider>
      </WorkerPoolContext.Provider>
    </div>
  );
}
