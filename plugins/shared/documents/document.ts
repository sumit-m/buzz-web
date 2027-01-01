/**
 * Text files shown in the app: HTML rendered with only its own inline scripts
 * and no network, JSON formatted and highlighted, Markdown and CSV rendered.
 * The browser counterpart of 0.X's `htmlReport.ts` (`HtmlReportDialog`,
 * `htmlDocumentPanel`). Pure: no React.
 */

import {
  fileFormat,
  imageMimeForPath,
  videoMimeForPath,
} from "../file-server/paths";

export type DocumentKind = "html" | "json";

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

/** How a text file is shown: its own view, or as code. */
export type TextView =
  | DocumentKind
  | "markdown"
  | "csv"
  | "tsv"
  | "svg"
  | "code";

export function textView(name: string): TextView {
  const kind = documentKind(name, undefined);
  if (kind) return kind;
  const type = name.toLowerCase().split(".").pop();
  if (type === "md" || type === "markdown") return "markdown";
  if (type === "csv" || type === "tsv" || type === "svg") return type;
  return "code";
}

export const MAX_TEXT_BYTES = 5 * 1024 * 1024;

export type TextRead =
  | { status: "text"; text: string }
  | { status: "binary" }
  | { status: "large"; size: number | undefined };

/** The file at `url` as text, read no further than shows it is binary (a
 * NUL byte, which text never has) or longer than `limit` bytes. */
export async function readTextFile(
  url: string,
  signal: AbortSignal,
  limit = MAX_TEXT_BYTES,
): Promise<TextRead> {
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body)
    throw new Error("Unable to load the file.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const stop = value.includes(0)
      ? "binary"
      : size + value.byteLength > limit
        ? "large"
        : null;
    if (stop) {
      await reader.cancel();
      if (stop === "binary") return { status: stop };
      const length = Number(response.headers.get("content-length"));
      return { status: stop, size: length > 0 ? length : undefined };
    }
    chunks.push(value);
    size += value.byteLength;
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return { status: "text", text: new TextDecoder().decode(bytes) };
}

/** The largest file the editor opens. */
export const MAX_EDIT_BYTES = 1024 * 1024;

/** The file at `url` as text that turns back into the same bytes, a byte
 * order mark included; null when it isn't UTF-8 text. */
export async function readEditable(
  url: string,
  signal: AbortSignal,
): Promise<string | null> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Unable to load the file.");
  const bytes = await response.arrayBuffer();
  try {
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes);
    return text.includes("\0") ? null : text;
  } catch {
    return null;
  }
}

/** CSV or TSV rows: quoted fields may hold the delimiter, line breaks and
 * doubled quotes. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[at + 1] === '"') {
        field += '"';
        at++;
      } else quoted = false;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[at + 1] === "\n") at++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function documentKind(
  name: string | undefined,
  mime: string | undefined,
): DocumentKind | null {
  const lower = name?.toLowerCase() ?? "";
  if (mime === "text/html" || /\.html?$/.test(lower)) return "html";
  if (mime === "application/json" || lower.endsWith(".json")) return "json";
  return null;
}

/** How a file opens in the side tab: as Files shows it. */
export type ViewKind = TextView | "pdf" | "image" | "video" | "database";

const VIEW_KINDS: ReadonlySet<string> = new Set<ViewKind>([
  "html",
  "json",
  "markdown",
  "csv",
  "tsv",
  "svg",
  "code",
  "pdf",
  "image",
  "video",
  "database",
]);

const isViewKind = (kind: string): kind is ViewKind => VIEW_KINDS.has(kind);

/** Text that opens as code: a known extension or a name without one, since
 * "anything not binary" can't be told from a name alone. */
const CODE_EXTENSIONS = new Set(
  "adoc bash bat c cc cfg cjs clj conf cpp cs css cts dart diff env erl ex exs fish go gql gradle graphql h hpp hs ini ipynb java jl js json5 jsonl jsx kt kts less lock log lua m mjs mts ndjson nim php pl properties proto ps1 py r rb rs rst sass scala scss sh sql srt svelte swift tex tf toml ts tsx txt vb vtt vue xml yaml yml zig zsh".split(
    " ",
  ),
);
const CODE_NAMES = new Set(
  "dockerfile makefile gemfile procfile rakefile justfile license readme changelog".split(
    " ",
  ),
);
const CODE_MIME =
  /^(text\/|application\/(xml|javascript|x-javascript|ecmascript|x-yaml|yaml|toml|x-sh|x-shellscript|sql|x-ndjson|x-tex)$)/;

/** Which view a file opens in, from its name and type, or null when the
 * side tab can't show it. A name that tells wins: the relay types an upload
 * by how its text starts, so a README that starts with HTML is `text/html`. */
export function viewKind(
  name: string | undefined,
  mime: string | undefined,
): ViewKind | null {
  return kindOf(name, undefined) ?? (mime ? kindOf(name, mime) : null);
}

function kindOf(
  name: string | undefined,
  mime: string | undefined,
): ViewKind | null {
  const document = documentKind(name, mime);
  if (document) return document;
  const base = (name ?? "").toLowerCase().split("/").pop() ?? "";
  const extension = base.includes(".") ? (base.split(".").pop() ?? "") : "";
  if (mime === "application/pdf" || extension === "pdf") return "pdf";
  if (videoMimeForPath(base)) return "video";
  if (
    fileFormat(base) === "database" ||
    /^application\/(vnd\.|x-)sqlite3$/.test(mime ?? "")
  )
    return "database";
  if (extension !== "svg" && imageMimeForPath(base)) return "image";
  if (["md", "markdown", "csv", "tsv", "svg"].includes(extension))
    return textView(base);
  if (mime === "text/markdown") return "markdown";
  if (mime === "text/csv") return "csv";
  if (mime === "text/tab-separated-values") return "tsv";
  if (mime === "image/svg+xml") return "svg";
  if (
    CODE_EXTENSIONS.has(extension) ||
    (!extension && CODE_NAMES.has(base)) ||
    (mime !== undefined && CODE_MIME.test(mime))
  )
    return "code";
  return null;
}

/** No network: scripts, images, fonts and styles only from inside the
 * document. A script `src` matches no source, so no outside code loads. */
const POLICY =
  "default-src 'none'; script-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; style-src 'unsafe-inline'";

/** The document with the policy as the first thing in its head, after any
 * doctype so the page keeps its rendering mode. */
export function sandboxedHtml(html: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${POLICY}">`;
  const doctype = html.match(/^\s*<!doctype[^>]*>/i)?.[0] ?? "";
  return `${doctype}${meta}${html.slice(doctype.length)}`;
}

/** The page the viewer frames: the document in a sandboxed frame of its
 * own, inside a page whose policy loads no frame from anywhere. A policy
 * cannot stop a page navigating itself, but the page that holds the frame
 * refuses the load, so the document never reaches the network that way. */
export function viewerPage(html: string): string {
  const inner = sandboxedHtml(html)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;");
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${POLICY}"><style>html,body{margin:0;height:100%;overflow:hidden}iframe{display:block;border:0;width:100%;height:100%}</style><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${inner}"></iframe>`;
}

export type JsonToken = Readonly<{
  text: string;
  kind: "key" | "string" | "number" | "literal" | "plain";
}>;

const TOKEN =
  /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

/** Past these, JSON is shown pretty-printed but without colours: a span per
 * token would make the page too heavy to scroll. */
const MAX_COLOURED_JSON_CHARS = 1_000_000;
const MAX_COLOURED_JSON_LINES = 20_000;

/** The JSON pretty-printed and split into highlightable tokens, or null when
 * it isn't JSON. A large one comes back as one plain token. */
export function jsonTokens(text: string): JsonToken[] | null {
  let pretty: string;
  try {
    pretty = JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return null;
  }
  if (
    pretty.length > MAX_COLOURED_JSON_CHARS ||
    pretty.split("\n", MAX_COLOURED_JSON_LINES + 1).length >
      MAX_COLOURED_JSON_LINES
  )
    return [{ text: pretty, kind: "plain" }];
  const tokens: JsonToken[] = [];
  let at = 0;
  for (const match of pretty.matchAll(TOKEN)) {
    const start = match.index ?? 0;
    if (start > at)
      tokens.push({ text: pretty.slice(at, start), kind: "plain" });
    const [whole, quoted, colon] = match;
    if (quoted && colon) {
      tokens.push({ text: quoted, kind: "key" });
      tokens.push({ text: colon, kind: "plain" });
    } else if (quoted) tokens.push({ text: quoted, kind: "string" });
    else if (/^[tfn]/.test(whole))
      tokens.push({ text: whole, kind: "literal" });
    else tokens.push({ text: whole, kind: "number" });
    at = start + whole.length;
  }
  if (at < pretty.length)
    tokens.push({ text: pretty.slice(at), kind: "plain" });
  return tokens;
}

const TARGET = "buzz-web-view:";

export type ViewTarget = Readonly<{
  source: string;
  name: string;
  kind: ViewKind;
}>;

/** The side tab's target for a file: the panel opens whatever it names. */
export function viewTarget(view: ViewTarget): string {
  const query = new URLSearchParams({
    source: view.source,
    name: view.name,
    kind: view.kind,
  });
  return `${TARGET}?${query}`;
}

/** Only same-origin sources: the broker's media route or the page's own. */
export function parseViewTarget(
  target: string,
  origin: string,
): ViewTarget | null {
  if (!target.startsWith(`${TARGET}?`)) return null;
  const query = new URLSearchParams(target.slice(TARGET.length + 1));
  const source = query.get("source") ?? "";
  const name = query.get("name") ?? "";
  const kind = query.get("kind");
  let url: URL;
  try {
    url = new URL(source, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin || !kind || !isViewKind(kind)) return null;
  return { source: url.href, name: name || "Document", kind };
}

const UPLOAD = /^\/media\/[0-9a-f]{64}(?:\.([a-z0-9]{1,8}))?$/;

/** A link in message text to a file on this server (where the relay keeps
 * its media) that the side tab shows: its name and kind, or null. Other
 * servers' files can't be read from here. An upload's address holds no name,
 * and `.bin` for most text, so `called`, what the link says, names it. */
export function linkedDocument(
  url: string,
  origin: string,
  called?: string,
): { name: string; kind: ViewKind } | null {
  let parsed: URL;
  let last: string;
  try {
    parsed = new URL(url);
    last = decodeURIComponent(parsed.pathname.split("/").pop() ?? "");
  } catch {
    return null;
  }
  if (parsed.origin !== origin) return null;
  const upload = UPLOAD.exec(parsed.pathname);
  if (!upload) {
    const kind = viewKind(last, undefined);
    return kind && last ? { name: last, kind } : null;
  }
  const type = upload[1] === "bin" ? undefined : upload[1];
  const named = called && /\.[a-z0-9]{1,8}$/i.test(called);
  const kind =
    (named ? viewKind(called, undefined) : null) ??
    (type ? viewKind(`.${type}`, undefined) : named ? null : "code");
  return kind && { name: called ?? (type ? `File.${type}` : "File"), kind };
}
