// Finding text in a repository's files as one commit has them. Upper and lower
// case count as the same, and nothing in the query is a pattern. Files with the
// words as they were typed come first, then those with every word somewhere;
// among each, those with a word in their name.
import type { Git } from "./review";

export type FoundFile = {
  path: string;
  /** Lines with a match. */
  count: number;
};

export type FoundLine = {
  at: number;
  text: string;
  /** It matches; the others are around one that does. */
  hit?: true;
};

const MAX_QUERY = 200;
/** A longer line shows the part around its match. */
const LINE_CHARS = 240;
const BEFORE_MATCH = 60;
/** A bigger file is listed without its lines. */
const MAX_READ = 8 * 1024 * 1024;

const refused = (message: string, status: number) =>
  Object.assign(new Error(message), { status });

/** What is looked for: the text as typed, and each word of it. */
export function searchTerms(query: string) {
  const whole = query.trim().replace(/\s+/g, " ");
  if (whole.length < 2 || whole.length > MAX_QUERY || whole.includes("\0"))
    throw refused("Invalid search", 400);
  return { whole, words: [...new Set(whole.toLowerCase().split(" "))] };
}

/** Each file with a line that has one of `terms`, and with `all` only those
 * that have every one of them somewhere. */
async function grep(git: Git, commit: string, terms: string[], all = false) {
  const { code, out, err } = await git(
    [
      "grep",
      "--count",
      "-z",
      "-I",
      "--ignore-case",
      "--fixed-strings",
      ...(all ? ["--all-match"] : []),
      ...terms.flatMap((term) => ["-e", term]),
      commit,
      "--",
    ],
    { env: { LC_ALL: "C.UTF-8" } },
  );
  // 1 says that nothing matched.
  if (code > 1)
    throw Object.assign(refused("Unable to run the repository command", 502), {
      detail: err,
    });
  const found: FoundFile[] = [];
  for (const line of out.toString("utf8").split("\n")) {
    const end = line.lastIndexOf("\0");
    if (end > 0)
      found.push({
        path: line.slice(commit.length + 1, end),
        count: Number(line.slice(end + 1)),
      });
  }
  return found;
}

/** The files in `commit` that have `query`, the best first, at most `limit`. */
export async function findFiles(
  git: Git,
  { commit, limit, query }: { commit: string; limit: number; query: string },
): Promise<{ found: FoundFile[]; more: boolean }> {
  const { whole, words } = searchTerms(query);
  const [typed, every] = await Promise.all([
    grep(git, commit, [whole]),
    words.length > 1 ? grep(git, commit, words, true) : [],
  ]);
  const first = new Set(typed.map((file) => file.path));
  const named = ({ path }: FoundFile) => {
    const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
    return Number(words.some((word) => name.includes(word)));
  };
  const best = (files: FoundFile[]) =>
    files.sort((a, b) => named(b) - named(a));
  const found = [
    ...best(typed),
    ...best(every.filter((file) => !first.has(file.path))),
  ];
  return { found: found.slice(0, limit), more: found.length > limit };
}

function shorten(line: string, terms: readonly string[]) {
  if (line.length <= LINE_CHARS) return line;
  const lower = line.toLowerCase();
  const at = Math.min(
    ...terms.map((term) => lower.indexOf(term)).filter((found) => found >= 0),
    line.length,
  );
  const from =
    at === line.length || at < LINE_CHARS - BEFORE_MATCH
      ? 0
      : at - BEFORE_MATCH;
  const to = from + LINE_CHARS;
  return `${from ? "…" : ""}${line.slice(from, to)}${to < line.length ? "…" : ""}`;
}

/** The first `most` lines of the file at `path` that have `query`, those with
 * more of its words before others, each with the line before and after it; in
 * the file's order. */
export async function linesFound(
  git: Git,
  {
    commit,
    most,
    path,
    query,
  }: { commit: string; most: number; path: string; query: string },
): Promise<FoundLine[]> {
  const { whole, words } = searchTerms(query);
  const object = `${commit}:${path}`;
  const size = await git(["cat-file", "-s", object]);
  if (size.code) throw refused("No such file", 404);
  if (Number(size.out.toString("utf8")) > MAX_READ) return [];
  const lines = (await git(["cat-file", "blob", object])).out
    .toString("utf8")
    .split(/\r?\n/);
  const lower = lines.map((line) => line.toLowerCase());
  const typed = [whole.toLowerCase()];
  const terms = lower.some((line) => line.includes(typed[0] as string))
    ? typed
    : words;
  const hits = lower
    .map((line, index) => ({
      index,
      has: terms.filter((term) => line.includes(term)).length,
    }))
    .filter(({ has }) => has > 0)
    .sort((a, b) => b.has - a.has || a.index - b.index)
    .slice(0, most);
  const hit = new Set(hits.map(({ index }) => index));
  const shown = new Set(
    [...hit].flatMap((index) => [index - 1, index, index + 1]),
  );
  // What follows the last line's end is no line.
  const last = lines.at(-1) === "" ? lines.length - 1 : lines.length;
  return [...shown]
    .filter((index) => index >= 0 && index < last)
    .sort((a, b) => a - b)
    .map((index) => ({
      at: index + 1,
      text: shorten(lines[index] ?? "", terms),
      ...(hit.has(index) ? { hit: true as const } : {}),
    }));
}
