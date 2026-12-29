// What `buzz … -h` says, as the suggestions show it. The command is asked once
// for each place in it, and again when the program was replaced.
import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { isLeftOut, isLeftOutOption } from "./policy";

export type HelpEntry = { name: string; about: string };
export type HelpOption = HelpEntry & {
  /** What its value is called; none for a switch. */
  value?: string;
  values?: string[];
  required?: boolean;
};
export type Help = {
  commands: HelpEntry[];
  /** Its positional arguments, in order. */
  arguments: HelpEntry[];
  options: HelpOption[];
};

/** The terminal has no input to read, so what says how to is left out. */
const FROM_INPUT =
  /\s*\((?:use )?['`]-['`] to read[^)]*\)|[;,]? use ['`]-['`] to read[^.)]*\.?/gi;

const trimmed = (about: string) =>
  about
    .replace(FROM_INPUT, "")
    .replace(/^\[alias(?:es)?: [^\]]*\]\s*/, "")
    .replace(/\s*\[(?:possible values|env|default|aliases?): [^\]]*\]/g, "")
    .trim();

export function parseHelp(text: string, command: readonly string[]): Help {
  const help: Help = { commands: [], arguments: [], options: [] };
  const usage = /^Usage: (.*)$/m.exec(text)?.[1] ?? "";
  let section = "";
  let last: HelpEntry | undefined;
  for (const line of text.split("\n")) {
    const heading = /^(\S[^:]*):$/.exec(line)?.[1];
    if (heading) {
      section = heading;
      last = undefined;
      continue;
    }
    if (section === "Commands") {
      const entry = /^ {2}(\S+)(?: {2,}(.*))?$/.exec(line);
      if (entry?.[1]) {
        last = { name: entry[1], about: entry[2] ?? "" };
        if (last.name !== "help" && !isLeftOut([...command, last.name]))
          help.commands.push(last);
      } else if (/^ {4}\S/.test(line)) last = undefined;
      else if (last && line.trim()) last.about += ` ${line.trim()}`;
    } else if (section === "Arguments") {
      const entry = /^ {2}[<[](\w+)[>\]](?:\.\.\.)?(?: {2,}(.*))?$/.exec(line);
      if (entry?.[1])
        help.arguments.push({ name: entry[1], about: trimmed(entry[2] ?? "") });
    } else if (section === "Options") {
      const entry =
        /^ {2,6}(?:-\w, )?(--[\w-]+)(?: [<[]([^>\]]+)[>\]](?:\.\.\.)?)?(?: {2,}(.*))?$/.exec(
          line,
        );
      const name = entry?.[1];
      if (!name || name === "--help" || isLeftOutOption(name, command))
        continue;
      const about = entry?.[3] ?? "";
      const values = /\[possible values: ([^\]]*)\]/.exec(about)?.[1];
      help.options.push({
        name,
        about: trimmed(about),
        ...(entry?.[2] ? { value: entry[2] } : {}),
        ...(values ? { values: values.split(", ") } : {}),
        ...(new RegExp(`(?:^| )${name}(?: |$)`).test(
          usage.replace(/\[[^\]]*\]/g, ""),
        )
          ? { required: true }
          : {}),
      });
    }
  }
  for (const entry of help.commands) entry.about = trimmed(entry.about);
  help.options.sort((a, b) => Number(!!b.required) - Number(!!a.required));
  return help;
}

export function createHelp(program: string) {
  const known = new Map<string, Promise<Help>>();
  let version: number | undefined;

  const ask = (command: readonly string[]) =>
    new Promise<Help>((resolve, reject) =>
      execFile(
        program,
        [...command, "-h"],
        { env: { PATH: "/usr/bin", HOME: "/nonexistent" }, timeout: 5_000 },
        (error, stdout) =>
          error ? reject(error) : resolve(parseHelp(stdout, command)),
      ),
    );

  /** Undefined for a command there isn't, which is found from its parent's
   * help, so made-up names never run the program. */
  return async function help(
    command: readonly string[],
  ): Promise<Help | undefined> {
    const changed = (await stat(program)).mtimeMs;
    if (changed !== version) {
      known.clear();
      version = changed;
    }
    if (command.length) {
      const parent = await help(command.slice(0, -1));
      const name = command.at(-1);
      if (!parent?.commands.some((entry) => entry.name === name))
        return undefined;
    }
    const key = command.join(" ");
    let found = known.get(key);
    if (!found) {
      found = ask(command);
      known.set(key, found);
      found.catch(() => known.delete(key));
    }
    return found;
  };
}
