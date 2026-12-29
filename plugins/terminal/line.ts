// The command line as a shell would split it, without a shell: quotes,
// backslashes and the few names that stand for where the person is. Anything
// that would need a shell (pipes, redirects, a second command) is refused.

export type Word = {
  value: string;
  /** Where it is in the text. */
  start: number;
  end: number;
};

export type Line =
  | {
      words: Word[];
      /** Text after the command's line, such as the rest of a paste. */
      rest: string;
      /** The quote the text ends inside of. */
      open?: string;
    }
  | { error: string };

export type Names = Readonly<Record<string, string | undefined>>;

const SHELL_WORD = /^(?:\d?[<>]|\|\|?|&&?|;)/;
const NAME = /^\$(?:\{(BUZZ_\w+)\}|(BUZZ_\w+))/;

const NEEDS_SHELL =
  "One command at a time: pipes, redirects and ; don't work here.";

export function splitLine(text: string, names: Names = {}): Line {
  const words: Word[] = [];
  let word: Word | undefined;
  let quote = "";
  let at = 0;
  const add = (value: string) => {
    word ??= { value: "", start: at, end: at };
    word.value += value;
  };
  for (; at < text.length; at++) {
    const char = text[at] as string;
    if (quote !== "'") {
      const next = text[at + 1];
      if (char === "\\" && next !== undefined) {
        // In double quotes a backslash is itself unless it escapes one of these.
        if (next !== "\n")
          add(quote && !'"\\$`'.includes(next) ? char + next : next);
        at++;
        continue;
      }
      const name = char === "$" ? NAME.exec(text.slice(at)) : null;
      if (name) {
        const key = (name[1] ?? name[2]) as string;
        if (key in names) {
          const value = names[key];
          if (!value)
            return {
              error: `Open a channel first: $${key} stands for the one on screen.`,
            };
          add(value);
          at += name[0].length - 1;
          continue;
        }
      }
    }
    if (quote) {
      if (char === quote) quote = "";
      else add(char);
      continue;
    }
    if (char === '"' || char === "'") {
      add("");
      quote = char;
      continue;
    }
    if (/\s/.test(char)) {
      if (word) words.push({ ...word, end: at });
      word = undefined;
      if (char === "\n" && words.length)
        return { words, rest: text.slice(at + 1).trimStart() };
      continue;
    }
    if (
      (!word && SHELL_WORD.test(text.slice(at))) ||
      (char === ";" && /^;(?:\s|$)/.test(text.slice(at))) ||
      char === "`" ||
      text.startsWith("$(", at)
    )
      return { error: NEEDS_SHELL };
    add(char);
  }
  if (word) words.push({ ...word, end: at });
  return { words, rest: "", ...(quote ? { open: quote } : {}) };
}

/** `value` as one word of a command line. */
export function quoted(value: string) {
  if (/^[\w@%+=:,./{}-]+$/.test(value)) return value;
  return `"${value.replace(/["\\$`]/g, "\\$&")}"`;
}
