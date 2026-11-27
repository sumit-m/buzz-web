import { expect, test } from "vitest";
import {
  documentKind,
  jsonTokens,
  linkedDocument,
  parseViewTarget,
  sandboxedHtml,
  viewTarget,
} from "./document";

test("which files open in the viewer", () => {
  expect(documentKind("report.HTML", undefined)).toBe("html");
  expect(documentKind("x.bin", "text/html")).toBe("html");
  expect(documentKind("data.json", "application/octet-stream")).toBe("json");
  expect(documentKind("a.png", "image/png")).toBe(null);
});

test("the policy goes first, after the doctype", () => {
  const page = sandboxedHtml("<!DOCTYPE html><html><body>hi</body></html>");
  expect(
    page.startsWith(
      '<!DOCTYPE html><meta http-equiv="Content-Security-Policy"',
    ),
  ).toBe(true);
  expect(page).toContain("default-src 'none'");
  expect(sandboxedHtml("<p>x</p>").startsWith("<meta")).toBe(true);
});

test("JSON tokens", () => {
  const tokens = jsonTokens('{"a":"b","n":-1.5,"t":true,"z":null}');
  expect(
    tokens?.filter((t) => t.kind !== "plain").map((t) => `${t.kind}:${t.text}`),
  ).toEqual([
    'key:"a"',
    'string:"b"',
    'key:"n"',
    "number:-1.5",
    'key:"t"',
    "literal:true",
    'key:"z"',
    "literal:null",
  ]);
  expect(tokens?.map((t) => t.text).join("")).toBe(
    JSON.stringify({ a: "b", n: -1.5, t: true, z: null }, null, 2),
  );
  expect(jsonTokens("not json")).toBe(null);
});

test("view targets stay on the page's origin", () => {
  const origin = "https://buzz.test";
  const target = viewTarget({
    source: "/api/relay/x/media?u=1",
    name: "r.html",
    kind: "html",
  });
  expect(parseViewTarget(target, origin)).toEqual({
    source: "https://buzz.test/api/relay/x/media?u=1",
    name: "r.html",
    kind: "html",
  });
  expect(
    parseViewTarget(
      viewTarget({
        source: "https://evil.test/r.html",
        name: "r",
        kind: "html",
      }),
      origin,
    ),
  ).toBe(null);
  expect(parseViewTarget("https://buzz.test/a.html", origin)).toBe(null);
});

test("links to this server's HTML and JSON files open in the viewer", () => {
  const origin = "https://buzz.example";
  expect(linkedDocument(`${origin}/media/report%20one.html`, origin)).toEqual({
    name: "report one.html",
    kind: "html",
  });
  expect(linkedDocument(`${origin}/media/data.json?x=1`, origin)).toEqual({
    name: "data.json",
    kind: "json",
  });
  expect(linkedDocument("https://elsewhere.example/a.html", origin)).toBeNull();
  expect(linkedDocument(`${origin}/media/photo.png`, origin)).toBeNull();
  expect(linkedDocument("not a url", origin)).toBeNull();
});
