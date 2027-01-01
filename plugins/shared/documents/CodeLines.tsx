/** Some lines of a file, coloured as `CodeFile` colours them, with marks. */
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { getHighlighterIfLoaded, preloadHighlighter } from "@pierre/diffs";
import { useColorMode } from "../../../src/shared/color-mode";
import { languageFor, MAX_LINE_HIGHLIGHTED, theme } from "./code";

type Run = Readonly<{ content: string; color?: string | undefined }>;

/** Each of `lines`' coloured runs, plain until the language is loaded. Lines
 * that follow each other are read together. */
export function useColoured(
  name: string,
  lines: readonly Readonly<{ at: number; text: string }>[],
): readonly (readonly Run[])[] {
  const lang = useMemo(() => languageFor(name), [name]);
  const mode = useColorMode();
  const [loaded, setLoaded] = useState(
    () => !!getHighlighterIfLoaded({ theme, langs: [lang] }),
  );
  useEffect(() => {
    let live = true;
    void preloadHighlighter({
      themes: [theme.light, theme.dark],
      langs: [lang],
      preferredHighlighter: "shiki-js",
    }).then(
      () => live && setLoaded(true),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [lang]);
  return useMemo(() => {
    const highlighter = loaded
      ? getHighlighterIfLoaded({ theme, langs: [lang] })
      : undefined;
    if (!highlighter) return lines.map(({ text }) => [{ content: text }]);
    const runs: (readonly Run[])[] = [];
    for (let start = 0; start < lines.length; ) {
      let end = start + 1;
      while (lines[end]?.at === (lines[end - 1]?.at ?? 0) + 1) end++;
      const { tokens } = highlighter.codeToTokens(
        lines
          .slice(start, end)
          .map(({ text }) => text)
          .join("\n"),
        {
          lang,
          theme: theme[mode],
          tokenizeMaxLineLength: MAX_LINE_HIGHLIGHTED,
        } as Parameters<typeof highlighter.codeToTokens>[1],
      );
      for (let at = 0; at < end - start; at++) runs.push(tokens[at] ?? []);
      start = end;
    }
    return runs;
  }, [loaded, lang, lines, mode]);
}

/** One line's runs, cut where a mark starts or ends. */
export function Marked({
  marks,
  runs,
}: {
  marks: readonly (readonly [number, number])[];
  runs: readonly Run[];
}) {
  let at = 0;
  return runs.flatMap(({ color, content }) => {
    const parts: ReactNode[] = [];
    const end = at + content.length;
    const cut = (to: number, marked: boolean) => {
      if (to <= at) return;
      const text = content.slice(content.length - (end - at)).slice(0, to - at);
      parts.push(
        marked ? (
          <mark key={at}>{text}</mark>
        ) : (
          <span key={at} style={{ color }}>
            {text}
          </span>
        ),
      );
      at = to;
    };
    for (const [from, to] of marks) {
      if (to <= at || from >= end) continue;
      cut(from, false);
      cut(Math.min(to, end), true);
    }
    cut(end, false);
    return parts;
  });
}
