import { expect, test, vi } from "vitest";
import {
  documentKind,
  jsonTokens,
  linkedDocument,
  parseDelimited,
  parseViewTarget,
  readEditable,
  readTextFile,
  sandboxedHtml,
  viewerPage,
  viewKind,
  viewTarget,
} from "./document";

test("which files open in the viewer", () => {
  expect(documentKind("report.HTML", undefined)).toBe("html");
  expect(documentKind("x.bin", "text/html")).toBe("html");
  expect(documentKind("data.json", "application/octet-stream")).toBe("json");
  expect(documentKind("a.png", "image/png")).toBe(null);
  expect(viewKind("data.json", "application/octet-stream")).toBe("json");
  expect(viewKind("notes.MD", undefined)).toBe("markdown");
  expect(viewKind("rows.csv", "application/octet-stream")).toBe("csv");
  // The relay calls Markdown that starts with HTML a page.
  expect(viewKind("README.md", "text/html")).toBe("markdown");
  expect(viewKind("logo.svg", undefined)).toBe("svg");
  expect(viewKind("report.pdf", "application/octet-stream")).toBe("pdf");
  expect(viewKind("x.bin", "application/pdf")).toBe("pdf");
  expect(viewKind("main.py", undefined)).toBe("code");
  expect(viewKind("Dockerfile", undefined)).toBe("code");
  expect(viewKind("upload", "text/plain")).toBe("code");
  expect(viewKind("archive.zip", "application/zip")).toBe(null);
  expect(viewKind("app.db", "application/octet-stream")).toBe("database");
  expect(viewKind("song.mp3", "audio/mpeg")).toBe(null);
});

test("the policy goes first, after the doctype", () => {
  const page = sandboxedHtml("<!DOCTYPE html><html><body>hi</body></html>");
  expect(
    page.startsWith(
      '<!DOCTYPE html><meta http-equiv="Content-Security-Policy"',
    ),
  ).toBe(true);
  expect(page).toContain("default-src 'none'");
  // Inline scripts only: a script src matches no source.
  expect(page).toMatch(/script-src 'unsafe-inline';/);
  expect(sandboxedHtml("<p>x</p>").startsWith("<meta")).toBe(true);
});

test("the document stays inside its own frame's srcdoc", () => {
  const html = 'a"></iframe><script>parent.x=1</script>&quot;';
  const page = viewerPage(html);
  const srcdoc = page.match(/ srcdoc="([^"]*)"><\/iframe>$/)?.[1];
  expect(srcdoc?.replaceAll("&quot;", '"').replaceAll("&amp;", "&")).toBe(
    sandboxedHtml(html),
  );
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
  const big = JSON.stringify(Array.from({ length: 25_000 }, (_, n) => n));
  expect(jsonTokens(big)).toEqual([
    { text: JSON.stringify(JSON.parse(big), null, 2), kind: "plain" },
  ]);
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
  const pdf = viewTarget({ source: "/m?u=2", name: "r.pdf", kind: "pdf" });
  expect(parseViewTarget(pdf, origin)?.kind).toBe("pdf");
  expect(parseViewTarget(pdf.replace("kind=pdf", "kind=zip"), origin)).toBe(
    null,
  );
});

test("links to this server's files open in the viewer", () => {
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
  expect(linkedDocument(`${origin}/media/notes.md`, origin)).toEqual({
    name: "notes.md",
    kind: "markdown",
  });
  expect(linkedDocument(`${origin}/media/photo.png`, origin)).toEqual({
    name: "photo.png",
    kind: "image",
  });
  expect(linkedDocument("not a url", origin)).toBeNull();
});

test("CSV fields may quote delimiters, quotes and line breaks", () => {
  expect(
    parseDelimited('name,note\r\n"Smith, J","said ""hi""\nthen left"\n', ","),
  ).toEqual([
    ["name", "note"],
    ["Smith, J", 'said "hi"\nthen left'],
  ]);
  expect(parseDelimited("a\tb\n1\t", "\t")).toEqual([
    ["a", "b"],
    ["1", ""],
  ]);
});

test("a file reads as text unless its bytes are binary or too long", async () => {
  const served = (bytes: Uint8Array<ArrayBuffer>) =>
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(bytes));
  const signal = new AbortController().signal;
  served(new TextEncoder().encode("FROM node:22\n"));
  expect(await readTextFile("/f", signal)).toEqual({
    status: "text",
    text: "FROM node:22\n",
  });
  served(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]));
  expect(await readTextFile("/f", signal)).toEqual({ status: "binary" });
  served(new TextEncoder().encode("x".repeat(11)));
  expect(await readTextFile("/f", signal, 10)).toMatchObject({
    status: "large",
  });
  vi.restoreAllMocks();
});

test("opens for editing only text that is saved back byte for byte", async () => {
  const read = (bytes: number[]) => {
    vi.stubGlobal("fetch", async () => new Response(new Uint8Array(bytes)));
    return readEditable("/file", new AbortController().signal);
  };
  const marked = [0xef, 0xbb, 0xbf, 0x61, 0x0d, 0x0a];
  const text = await read(marked);
  expect([...new TextEncoder().encode(text ?? "")]).toEqual(marked);
  expect(await read([0x63, 0x61, 0x66, 0xe9])).toBeNull();
  expect(await read([0x61, 0x00, 0x62])).toBeNull();
  vi.unstubAllGlobals();
});
