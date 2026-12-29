// What the terminal leaves out of `buzz`: commands and options that need a
// disk or a key of their own, or another community. The person's own rights
// are the relay's business, as everywhere else.

/** Commands left out, each with all of its subcommands. */
const LEFT_OUT = [
  "auth",
  "emoji import",
  "folders",
  "mem",
  "pack",
  "patches send",
  "raw publish",
  "repo clone",
  "repo link",
  "repos clone",
  "repos link",
  "upload",
];

/** `messages send-diff --file` is a name in the diff, not a file here. */
const FILE_IS_A_NAME = "messages send-diff";
const FILE_OPTION = /^--(?:[a-z]+-)?files?$/;
const DISK_OPTIONS = new Set(["--output", "-o", "--repos-dir"]);
const IDENTITY_OPTIONS = new Set(["--relay", "--private-key", "--auth-tag"]);
/** Options of `buzz` itself that take a value, before the command. */
const GLOBAL_VALUES = new Set(["--format"]);

/** The command and subcommands `args` begins with, options skipped. */
export function commandOf(args: readonly string[]): string[] {
  const words: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const arg = args[at] as string;
    if (GLOBAL_VALUES.has(arg)) at++;
    else if (arg.startsWith("-")) {
      if (words.length) break;
    } else words.push(arg);
  }
  return words;
}

export const isLeftOut = (command: readonly string[]) =>
  LEFT_OUT.some((left) =>
    left.split(" ").every((word, at) => command[at] === word),
  );

export function isLeftOutOption(name: string, command: readonly string[]) {
  if (IDENTITY_OPTIONS.has(name) || DISK_OPTIONS.has(name)) return true;
  return (
    FILE_OPTION.test(name) &&
    !(name === "--file" && command.slice(0, 2).join(" ") === FILE_IS_A_NAME)
  );
}

/** Why `args` isn't run, in the words the terminal shows; undefined when it
 * is. */
export function refusal(args: readonly string[]): string | undefined {
  const command = commandOf(args);
  if (isLeftOut(command)) {
    const left = LEFT_OUT.find((one) =>
      `${command.join(" ")} `.startsWith(`${one} `),
    );
    return `buzz ${left} doesn't work here.`;
  }
  for (const arg of args) {
    if (arg === "-") return "Write the text itself instead of -.";
    const name = /^(--[^=]+|-o)/.exec(arg)?.[1];
    if (!name || !isLeftOutOption(name, command)) continue;
    return IDENTITY_OPTIONS.has(name)
      ? `${name} doesn't work here: commands always run as you, in this community.`
      : `${name} doesn't work here: the terminal can't read or save files.`;
  }
  return undefined;
}
