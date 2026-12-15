/**
 * Text files shown in the app: HTML rendered with only its own inline scripts
 * and no network, JSON formatted and highlighted, Markdown and CSV rendered.
 * The browser counterpart of 0.X's `htmlReport.ts` (`HtmlReportDialog`,
 * `htmlDocumentPanel`). Pure: no React.
 */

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
    throw new Error("The file could not be read");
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
  kind: DocumentKind;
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
  if (url.origin !== origin || (kind !== "html" && kind !== "json"))
    return null;
  return { source: url.href, name: name || "Document", kind };
}

/** A link in message text to an HTML or JSON file on this server (where the
 * relay keeps its media): its name and kind, or null. Other servers' files
 * can't be read from here. */
export function linkedDocument(
  url: string,
  origin: string,
): { name: string; kind: DocumentKind } | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.origin !== origin) return null;
  const name = decodeURIComponent(parsed.pathname.split("/").pop() ?? "");
  const kind = documentKind(name, undefined);
  return kind && name ? { name, kind } : null;
}
