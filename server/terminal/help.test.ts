import { expect, it } from "vitest";
import { parseHelp } from "./help";

it("reads commands with their explanations, without those left out", () => {
  const help = parseHelp(
    `Buzz CLI

Usage: buzz [OPTIONS] <COMMAND>

Commands:
  sidebar                       Organize your own sidebar: sections, sort modes, and
                                project pins
    sections                    List sections
      list                      List them
  repos                         [alias: repo] Announce and discover git repositories
  folders                       List the Folders
  help                          Print this message
`,
    [],
  );
  expect(help.commands).toEqual([
    {
      name: "sidebar",
      about:
        "Organize your own sidebar: sections, sort modes, and project pins",
    },
    { name: "repos", about: "Announce and discover git repositories" },
  ]);
});

it("leaves out how to read from an input there isn't", () => {
  const abouts = parseHelp(
    `Usage: buzz x [OPTIONS]

Options:
      --a <A>  Message text — with markdown. Use '-' to read from stdin
      --b <B>  Canvas content (markdown; use '-' to read from stdin)
      --c <C>  Diff/patch content (use '-' to read from stdin)
      --d <D>  Event content. Use \`-\` to read it from stdin
      --e <E>  Markdown context for the change ('-' to read from stdin)
`,
    ["x"],
  ).options.map(({ about }) => about);
  expect(abouts).toEqual([
    "Message text — with markdown.",
    "Canvas content (markdown)",
    "Diff/patch content",
    "Event content.",
    "Markdown context for the change",
  ]);
});

it("reads options: required ones first, values and choices", () => {
  const help = parseHelp(
    `Create a channel

Usage: buzz channels create [OPTIONS] --name <NAME> <PATH>

Arguments:
  <PATH>  Path of the file

Options:
      --type <TYPE>       Channel type [possible values: stream, forum]
      --relay <RELAY>     Relay URL [env: BUZZ_RELAY_URL=]
      --file <FILES>      Attach files
  -l, --limit <LIMIT>     How many [default: 30]
      --unlisted          Left out of lists
      --name <NAME>       Channel name
  -h, --help              Print help

Examples:
  buzz channels create --name general
`,
    ["channels", "create"],
  );
  expect(help.arguments).toEqual([{ name: "PATH", about: "Path of the file" }]);
  expect(help.options).toEqual([
    { name: "--name", about: "Channel name", value: "NAME", required: true },
    {
      name: "--type",
      about: "Channel type",
      value: "TYPE",
      values: ["stream", "forum"],
    },
    { name: "--limit", about: "How many", value: "LIMIT" },
    { name: "--unlisted", about: "Left out of lists" },
  ]);
});
