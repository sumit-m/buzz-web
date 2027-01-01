// What Tab offers at the end of the typed text: commands, options and their
// values, from what `buzz` says about itself (`help`), and the channels.
import type { Help } from "../../server/terminal/help";
import { quoted, splitLine } from "./line";

export type Suggestion = {
  /** What is put in, in place of the word being typed. */
  insert: string;
  label: string;
  about: string;
};

export type Suggestions = {
  /** Where the word being typed starts. */
  start: number;
  items: Suggestion[];
};

export type Channel = { id: string; name: string };

type Ask = (command: readonly string[]) => Promise<Help | undefined>;

const NONE: Suggestions = { start: 0, items: [] };
const FORMATS = ["json", "compact", "agent"];

export async function suggest(
  text: string,
  help: Ask,
  channels: { all: readonly Channel[]; current: string | undefined },
): Promise<Suggestions> {
  const line = splitLine(text);
  if ("error" in line || line.rest) return NONE;
  const typing = !!line.open || !/\s$/.test(text);
  const words = typing ? line.words.slice(0, -1) : line.words;
  const word = (typing && line.words.at(-1)) || {
    value: "",
    start: text.length,
  };
  const starting = (items: Suggestion[]) => ({
    start: word.start,
    items: items.filter(({ label }) =>
      label.toLowerCase().startsWith(word.value.toLowerCase()),
    ),
  });
  if (!words.length)
    return starting([
      { insert: "buzz", label: "buzz", about: "Run a buzz command" },
      { insert: "clear", label: "clear", about: "Clear the terminal" },
    ]);
  if (words[0]?.value !== "buzz") return NONE;

  let at = await help([]);
  const command: string[] = [];
  const used = new Set<string>();
  let awaiting: string | undefined;
  for (const { value } of words.slice(1)) {
    if (awaiting) {
      awaiting = undefined;
      continue;
    }
    if (value.startsWith("-")) {
      used.add(value.split("=")[0] as string);
      if (at?.options.some((one) => one.name === value && one.value))
        awaiting = value;
      continue;
    }
    if (at?.commands.some(({ name }) => name === value)) {
      command.push(value);
      at = await help(command);
    }
  }
  if (!at) return NONE;

  if (awaiting) {
    const option = at.options.find(({ name }) => name === awaiting);
    const values =
      option?.values ?? (awaiting === "--format" ? FORMATS : undefined);
    if (values)
      return starting(
        values.map((value) => ({ insert: value, label: value, about: "" })),
      );
    if (!/channel/i.test(option?.value ?? "")) return NONE;
    const typed = word.value.toLowerCase().replace(/^#/, "");
    const here = channels.all.find(({ id }) => id === channels.current);
    return {
      start: word.start,
      items: [
        ...(channels.current
          ? [
              {
                insert: "$BUZZ_CHANNEL_ID",
                label: "$BUZZ_CHANNEL_ID",
                about: here ? `This channel, ${here.name}` : "This channel",
              },
            ]
          : []),
        ...channels.all.map(({ id, name }) => ({
          insert: id,
          label: name,
          about: id,
        })),
      ].filter(
        ({ insert, label }) =>
          insert.toLowerCase().startsWith(typed) ||
          label.toLowerCase().includes(typed),
      ),
    };
  }

  const options = at.options
    .filter(({ name }) => !used.has(name))
    .map(({ name, about, required }) => ({
      insert: name,
      label: name,
      about: required ? `${about} (required)` : about,
    }));
  if (word.value.startsWith("-")) return starting(options);
  // By name: `buzz` lists some rare ones first.
  const commands = at.commands
    .map(({ name, about }) => ({ insert: quoted(name), label: name, about }))
    .sort((a, b) => a.label.localeCompare(b.label));
  if (commands.length) return starting(commands);
  return word.value ? NONE : starting(options);
}

/** The longest start all of them share. */
export function sharedStart(items: readonly Suggestion[]) {
  const [first = "", ...others] = items.map(({ insert }) => insert);
  let size = first.length;
  for (const other of others)
    while (!other.startsWith(first.slice(0, size))) size--;
  return first.slice(0, size);
}
