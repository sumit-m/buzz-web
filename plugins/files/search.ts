/** Files of a repository by name and by the text in them. Names are matched on
 * the page, which has them all; text by the repository server, in the commit on
 * screen. */
import { useEffect, useMemo, useState } from "react";
import { type FileKind, fileKind } from "../shared/FileIcon";
import { ask } from "./history";
import {
  fileName,
  folderOf,
  imageMimeForPath,
  type RepoFile,
  sidecarOf,
  videoMimeForPath,
} from "../shared/file-server/paths";

type Coordinate = Readonly<{ owner: string; dtag: string }>;

export type FoundFile = Readonly<{ path: string; count: number }>;
export type FoundLine = Readonly<{ at: number; text: string; hit?: true }>;
type Lines = Readonly<Record<string, readonly FoundLine[]>>;

const MIN_QUERY = 2;
const TYPING_MS = 250;
/** Files the server reads the lines of at once. */
const PAGE = 20;

export const searchWords = (query: string) => [
  ...new Set(query.trim().toLowerCase().split(/\s+/).filter(Boolean)),
];

/** The files whose path has every word, one of them in the name; those whose
 * name starts with it first. A picture's details go by the picture. */
export function namesFound(files: readonly RepoFile[], query: string) {
  const words = searchWords(query);
  const [first] = words;
  if (!first || query.trim().length < MIN_QUERY) return [];
  const details = new Set(
    files
      .filter(({ path }) => imageMimeForPath(path) ?? videoMimeForPath(path))
      .map(({ path }) => sidecarOf(path)),
  );
  const starts = (path: string) =>
    Number(fileName(path).toLowerCase().startsWith(first));
  return files
    .filter(({ path }) => {
      const whole = path.toLowerCase();
      const name = fileName(whole);
      return (
        words.every((word) => whole.includes(word)) &&
        words.some((word) => name.includes(word)) &&
        !details.has(path)
      );
    })
    .sort(
      (a, b) => starts(b.path) - starts(a.path) || a.path.localeCompare(b.path),
    );
}

/** What the marks in a file's lines are for: the query as typed where the file
 * has it, else each word. */
export function markedTerms(query: string, lines: readonly FoundLine[]) {
  const typed = query.trim().toLowerCase().replace(/\s+/g, " ");
  return lines.some(({ text }) => text.toLowerCase().includes(typed))
    ? [typed]
    : searchWords(query);
}

/** Where `text` has one of `terms`, as start and end. */
export function marksIn(text: string, terms: readonly string[]) {
  if (!terms.length) return [];
  const wanted = [...terms]
    .sort((a, b) => b.length - a.length)
    .map((term) => term.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"));
  return [...text.matchAll(new RegExp(wanted.join("|"), "giu"))].map(
    (match) => [match.index, match.index + match[0].length] as const,
  );
}

/** Every folder the files at `paths` are in, theirs and those around it. */
export function foldersOf(paths: Iterable<string>) {
  const folders = new Set<string>();
  for (const path of paths)
    for (
      let folder = folderOf(path);
      folder && !folders.has(folder);
      folder = folderOf(folder.slice(0, -1))
    )
      folders.add(folder);
  return [...folders].sort((a, b) => a.localeCompare(b));
}

type Answer = Readonly<{
  /** What was asked, and in which commit. */
  query: string;
  commit: string;
  found: readonly FoundFile[];
  more: boolean;
}>;

/** A search that lasts while the repository is open: closed and opened again,
 * it is as it was left. It asks the server only while `active`. */
export function useSearch(
  { owner, dtag }: Coordinate,
  {
    active,
    commit,
    files,
  }: {
    active: boolean;
    commit: string | null | undefined;
    files: readonly RepoFile[];
  },
) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<FileKind>();
  const [folder, setFolder] = useState("");
  const [cards, setCards] = useState(PAGE);
  const [answer, setAnswer] = useState<Answer>();
  const [lines, setLines] = useState<Lines>({});
  /** Files with all their matches on show, and those folded. */
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [status, setStatus] = useState<"searching" | "failed">();
  const [tries, setTries] = useState(0);
  const query = text.trim();
  const wanted = query.length >= MIN_QUERY;
  const current = answer?.query === query && answer.commit === commit;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tries` searches again
  useEffect(() => {
    if (!active || !commit || !wanted) return setStatus(undefined);
    if (current) return;
    const controller = new AbortController();
    setStatus("searching");
    const timer = setTimeout(
      () =>
        ask<Omit<Answer, "query" | "commit"> & { lines: Lines }>(
          "search",
          { owner, dtag },
          { commit, q: query },
          controller.signal,
        ).then(
          ({ found, lines: read, more }) => {
            setAnswer({ query, commit, found, more });
            setLines(read);
            setOpened(new Set());
            setFolded(new Set());
            setCards(PAGE);
            setStatus(undefined);
          },
          () => controller.signal.aborted || setStatus("failed"),
        ),
      TYPING_MS,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, owner, dtag, commit, query, wanted, current, tries]);

  const names = useMemo(() => namesFound(files, text), [files, text]);
  const found = wanted && answer ? answer.found : [];
  const inFolder = ({ path }: { path: string }) => path.startsWith(folder);
  const here = {
    names: names.filter(inFolder),
    found: found.filter(inFolder),
  };
  const kinds = new Map<FileKind, number>();
  const all = new Set([...here.names, ...here.found].map(({ path }) => path));
  for (const path of all) {
    const one = fileKind(path);
    kinds.set(one, (kinds.get(one) ?? 0) + 1);
  }
  // A kind that isn't among the results hides nothing.
  const only = kind && kinds.has(kind) ? kind : undefined;
  const ofKind = ({ path }: { path: string }) =>
    !only || fileKind(path) === only;
  const texts = here.found.filter(ofKind);
  const shown = texts.slice(0, cards);

  // The first cards come with the answer; these are of files further down, or
  // brought up by a filter.
  const unread = current
    ? shown.filter(({ path }) => !lines[path]).map(({ path }) => path)
    : [];
  const next = unread.slice(0, PAGE).join("\0");
  const read = (paths: string[], signal: AbortSignal, every = false) =>
    ask<{ lines: Lines }>(
      "search/lines",
      { owner, dtag },
      {
        commit: commit ?? "",
        q: query,
        path: paths,
        ...(every ? { all: "" } : {}),
      },
      signal,
    ).then((answered) => setLines((had) => ({ ...had, ...answered.lines })));
  // biome-ignore lint/correctness/useExhaustiveDependencies: `next` stands for what is asked
  useEffect(() => {
    if (!next) return;
    const controller = new AbortController();
    read(next.split("\0"), controller.signal).catch(
      () => controller.signal.aborted || setStatus("failed"),
    );
    return () => controller.abort();
  }, [next, commit, query, tries]);

  return {
    commit,
    /** How many files there are of each kind, in the folder chosen. */
    kinds,
    kind: only,
    setKind,
    folder,
    setFolder,
    folders: foldersOf(
      [...names, ...found].map(({ path }) => path).concat(folder),
    ),
    files: all.size,
    /** There are more files with the text than the server lists. */
    more: wanted && answer?.more === true,
    names: here.names.filter(ofKind),
    texts,
    shown,
    showMore: () => setCards((count) => count + PAGE),
    lines,
    /** What the lines on show were found by. */
    query: answer?.query ?? "",
    opened,
    /** Shows every match in the file at `path`. */
    open: (path: string) => {
      setOpened((had) => new Set(had).add(path));
      read([path], AbortSignal.timeout(60_000), true).catch(() => {
        setOpened((had) => new Set([...had].filter((one) => one !== path)));
        setStatus("failed");
      });
    },
    folded,
    fold: (path: string) =>
      setFolded((had) => {
        const left = new Set(had);
        if (!left.delete(path)) left.add(path);
        return left;
      }),
    status,
    retry: () => {
      setStatus(undefined);
      setTries((count) => count + 1);
    },
    text,
    setText,
    /** Enough is typed to search for. */
    wanted,
  };
}

export type Search = ReturnType<typeof useSearch>;
