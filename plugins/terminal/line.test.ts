import { expect, it } from "vitest";
import { quoted, splitLine } from "./line";

const values = (text: string, names = {}) => {
  const line = splitLine(text, names);
  return "error" in line ? line.error : line.words.map(({ value }) => value);
};

it("splits words as a shell does: quotes, backslashes, empty values", () => {
  expect(values(`buzz  a "b c" 'd "e"' f\\ g "" "x\\"y\\n"`)).toEqual([
    "buzz",
    "a",
    "b c",
    'd "e"',
    "f g",
    "",
    'x"y\\n',
  ]);
  expect(values(`buzz raw query '{"kinds":[9],"limit":2}'`)).toEqual([
    "buzz",
    "raw",
    "query",
    '{"kinds":[9],"limit":2}',
  ]);
});

it("fills in the channel, but not in single quotes or for other names", () => {
  const names = { BUZZ_CHANNEL_ID: "abc" };
  expect(
    values(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: What a person types.
      "$BUZZ_CHANNEL_ID \"${BUZZ_CHANNEL_ID}!\" '$BUZZ_CHANNEL_ID' $5 $HOME",
      names,
    ),
  ).toEqual(["abc", "abc!", "$BUZZ_CHANNEL_ID", "$5", "$HOME"]);
  expect(values("$BUZZ_CHANNEL_ID", { BUZZ_CHANNEL_ID: undefined })).toMatch(
    /Open a channel/,
  );
});

it("refuses what needs a shell, and leaves such characters inside words alone", () => {
  for (const text of [
    "buzz a | jq",
    "buzz a > x",
    "buzz a 2>x",
    "buzz a && buzz b",
    "buzz a; buzz b",
    "buzz $(x)",
    "buzz `x`",
  ])
    expect(typeof values(text), text).toBe("string");
  expect(values("buzz buzz://message?channel=a&id=b 'a | b; c'")).toEqual([
    "buzz",
    "buzz://message?channel=a&id=b",
    "a | b; c",
  ]);
});

it("ends at a line, keeping the rest, unless the line goes on", () => {
  expect(splitLine("buzz a \\\n  b\nbuzz c\nbuzz d")).toMatchObject({
    words: [{ value: "buzz" }, { value: "a" }, { value: "b" }],
    rest: "buzz c\nbuzz d",
  });
  expect(values('buzz "one\ntwo"')).toEqual(["buzz", "one\ntwo"]);
  expect(splitLine('buzz "one')).toMatchObject({ open: '"' });
});

it("quotes a value so that it reads back the same", () => {
  for (const value of ["plain-1", 'a "b" $c \\ `d`', "it's"])
    expect(values(quoted(value))).toEqual([value]);
});
