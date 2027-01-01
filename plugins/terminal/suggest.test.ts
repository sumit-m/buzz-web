import { expect, it } from "vitest";
import type { Help } from "../../server/terminal/help";
import { sharedStart, suggest } from "./suggest";

const command = (name: string) => ({ name, about: `About ${name}` });
const HELP: Record<string, Partial<Help>> = {
  "": { commands: [command("messages"), command("media")] },
  messages: { commands: [command("search"), command("send")] },
  "messages send": {
    options: [
      { name: "--channel", about: "Where", value: "CHANNEL", required: true },
      { name: "--content", about: "What", value: "CONTENT", required: true },
      { name: "--broadcast", about: "" },
      { name: "--as", about: "", value: "AS", values: ["text", "code"] },
    ],
  },
};
const help = async (words: readonly string[]) => ({
  commands: [],
  arguments: [],
  options: [],
  ...HELP[words.join(" ")],
});
const channels = {
  all: [
    { id: "1a", name: "website" },
    { id: "2b", name: "mobile-app" },
  ],
  current: "1a",
};
const offered = async (text: string) => {
  const { start, items } = await suggest(text, help, channels);
  return [text.slice(start), items.map(({ insert }) => insert)];
};

it("offers commands by name, then options that aren't there yet", async () => {
  expect(await offered("bu")).toEqual(["bu", ["buzz"]]);
  expect(await offered("buzz me")).toEqual(["me", ["media", "messages"]]);
  expect(await offered("buzz messages ")).toEqual(["", ["search", "send"]]);
  expect(await offered("buzz messages send --channel x --")).toEqual([
    "--",
    ["--content", "--broadcast", "--as"],
  ]);
});

it("offers an option's values, and channels by name", async () => {
  const send = "buzz messages send ";
  expect((await offered(`${send}--as `))[1]).toEqual(["text", "code"]);
  expect((await offered(`${send}--channel `))[1]).toEqual([
    "$BUZZ_CHANNEL_ID",
    "1a",
    "2b",
  ]);
  expect((await offered(`${send}--channel mobile`))[1]).toEqual(["2b"]);
  expect((await offered(`${send}--content `))[1]).toEqual([]);
  // A command's name as an option's value is not a command.
  expect((await offered(`${send}--content search --b`))[1]).toEqual([
    "--broadcast",
  ]);
});

it("completes what all of them share", async () => {
  const { items } = await suggest("buzz messages s", help, channels);
  expect(sharedStart(items)).toBe("se");
});
