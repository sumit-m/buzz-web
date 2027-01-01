// The commands of this visit and what they answered, in memory only: a reload
// or another community starts empty.
import { run, stop, type TerminalEvent } from "./client";
import { splitLine } from "./line";
import { createStore } from "../shared/store";

export type Signing = Extract<TerminalEvent, { type: "signed" }>;

export type Entry = {
  id: number;
  line: string;
  out: string;
  err: string;
  signed: Signing[];
  /** Said by the terminal itself: why it didn't run or was ended. */
  note?: string;
  running?: boolean;
  /** It was given up on before it ended, or never run. */
  interrupted?: boolean;
  code?: number | null;
  ms?: number;
};

type Session = { entries: Entry[]; running: boolean };

const CUT = {
  time: "Stopped: a command can run for 2 minutes at most.",
  size: "Stopped: the output is over 1 MB. Try a smaller --limit.",
  binary: "Not shown: the output isn't text.",
};
const MAX_ENTRIES = 200;

const store = createStore<Session>({ entries: [], running: false });
export const { snapshot, subscribe } = store;

const history: string[] = [];
let serial = 0;
let current: { id: number; run?: string; stopping?: boolean } | undefined;

export const typedBefore = (): readonly string[] => history;

function add(entry: Omit<Entry, "id" | "out" | "err" | "signed">) {
  const id = ++serial;
  store.change({
    entries: [
      ...store.snapshot().entries,
      { id, out: "", err: "", signed: [], ...entry },
    ].slice(-MAX_ENTRIES),
  });
  return id;
}

function change(id: number, next: (entry: Entry) => Partial<Entry>) {
  store.change({
    entries: store
      .snapshot()
      .entries.map((entry) =>
        entry.id === id ? { ...entry, ...next(entry) } : entry,
      ),
  });
}

export function clear() {
  store.change({ entries: store.snapshot().entries.filter((e) => e.running) });
}

export function reset() {
  interrupt();
  history.length = 0;
  store.change({ entries: [] });
}

/** A line given up on with Ctrl+C, as a shell leaves it. */
export const abandon = (line: string) => add({ line, interrupted: true });

export function interrupt() {
  if (!current || current.stopping) return;
  current.stopping = true;
  if (current.run) void stop(current.run).catch(() => {});
}

/** Runs what `text` says; answers with what it leaves for the next line. */
export function submit(text: string, channel: string | undefined): string {
  const line = splitLine(text, { BUZZ_CHANNEL_ID: channel });
  const typed = (
    "error" in line || !line.rest
      ? text
      : text.slice(0, text.length - line.rest.length)
  ).trim();
  if (!typed) return "";
  if (history.at(-1) !== typed) history.push(typed);
  if ("error" in line || line.open) {
    add({
      line: typed,
      note: "error" in line ? line.error : `A closing ${line.open} is missing.`,
    });
    return "";
  }
  const [program, ...args] = line.words.map(({ value }) => value);
  if (program === "clear" && !args.length) clear();
  else if (program !== "buzz")
    add({
      line: typed,
      note: "Only buzz commands work here (e.g., buzz channels list).",
    });
  else void start(typed, args);
  return line.rest;
}

async function start(line: string, args: readonly string[]) {
  const id = add({ line, running: true });
  const mine = { id } as NonNullable<typeof current>;
  current = mine;
  store.change({ running: true });
  try {
    await run(args, (event) => {
      if (event.type === "start") {
        mine.run = event.run;
        if (mine.stopping) void stop(event.run).catch(() => {});
      } else if (event.type === "signed")
        change(id, ({ signed }) => ({ signed: [...signed, event] }));
      else if (event.type === "out" || event.type === "err")
        change(id, (entry) => ({
          [event.type]: entry[event.type] + event.text,
        }));
      else if (event.type === "cut")
        change(id, () => ({ note: CUT[event.why] }));
      else if (event.type === "end")
        change(id, () => ({ code: event.code, ms: event.ms }));
    });
  } catch (error) {
    change(id, () => ({ note: (error as Error).message }));
  }
  change(id, () => ({
    running: false,
    ...(mine.stopping ? { interrupted: true } : {}),
  }));
  current = undefined;
  store.change({ running: false });
}

const TRACES: Record<Exclude<Signing["what"], "event">, string> = {
  "sign-in": "sign-in to the relay",
  encrypted: "encrypted",
  decrypted: "decrypted",
  refused: "refused to sign",
};

/** What was done with the key for a command, how long it took, and how it
 * ended when that wasn't well. */
export function traceOf({ signed, ms, code }: Entry) {
  const counts = new Map<string, number>();
  for (const one of signed) {
    const name =
      one.what === "event" ? `event of kind ${one.kind}` : TRACES[one.what];
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const signatures = signed.filter(
    ({ what }) => what === "sign-in" || what === "event",
  ).length;
  return [
    signatures === 1 ? "1 signature" : `${signatures || "No"} signatures`,
    [...counts]
      .map(([name, count]) => (count > 1 ? `${name} ×${count}` : name))
      .join(", "),
    ms === undefined ? "" : `${(ms / 1000).toFixed(2)} s`,
    code ? `exit code ${code}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
