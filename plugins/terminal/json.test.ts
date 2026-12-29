import { expect, it } from "vitest";
import { layJson } from "./json";

const laid = (text: string, columns: number) =>
  layJson(text, columns)
    ?.map(({ text }) => text)
    .join("");

it("breaks only what doesn't fit, and keeps every value as written", () => {
  const text =
    '[{"id":12345678901234567890,"s":"a\\u00e9\\n, {x}"},{"id":1.50,"tags":[],"on":true}]';
  expect(laid(text, 60)).toBe(`[
  { "id": 12345678901234567890, "s": "a\\u00e9\\n, {x}" },
  { "id": 1.50, "tags": [], "on": true }
]`);
  expect(laid(text, 200)).not.toContain("\n");
});

it("colours keys, texts and numbers", () => {
  expect(layJson('{"a":"b","c":-1}', 80)?.filter(({ kind }) => kind)).toEqual([
    { text: '"a"', kind: "key" },
    { text: '"b"', kind: "string" },
    { text: '"c"', kind: "key" },
    { text: "-1", kind: "number" },
  ]);
});

it("lays out one value a line, and leaves alone what isn't JSON", () => {
  expect(laid('{"a":1}\n{"b":2}\n', 80)).toBe('{ "a": 1 }\n{ "b": 2 }');
  for (const text of ["", "hello", "[draft] note", '{"a":1', '{"a" 1}', "[1,]"])
    expect(laid(text, 80), text).toBeUndefined();
});
