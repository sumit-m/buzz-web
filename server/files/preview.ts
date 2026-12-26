// Link previews for the web client: a browser can't read another site's page,
// so the file server reads it for a community member and hands back only what
// a card shows. Ported from the desktop app's `host.readPage` and
// `host.requestBytes` (src-tauri/src/host_request/public_page.rs and
// public_image.rs): HTTPS on port 443 only, every address the name resolves to
// must be public and the connection is pinned to them, no redirect is
// followed (the browser checks each Location and asks again), and a page
// yields its head's preview fields, never its HTML.
import { lookup as resolve } from "node:dns/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { request as httpsRequest, type RequestOptions } from "node:https";
import type { LookupFunction } from "node:net";
import { isIP } from "node:net";

const MAX_URL = 2048;
const MAX_BODY = 4096;
const MAX_HEAD_BYTES = 512 * 1024;
const MAX_IMAGE_BYTES = 4_000_000;
const PAGE_TIMEOUT_MS = 10_000;
const IMAGE_TIMEOUT_MS = 8_000;
const PAGE_ACCEPT = "text/html,application/xhtml+xml";
const IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
];
const USER_AGENT = "Buzz link preview";
/** Reads one viewer may ask for per minute, pages and images together. */
const PER_MINUTE = 60;
const LOCAL_SUFFIXES = [
  "localhost",
  "local",
  "internal",
  "lan",
  "home.arpa",
  "ts.net",
];

type Failure = Error & { status: number };
const failure = (message: string, status: number): Failure =>
  Object.assign(new Error(message), { status });

export type PagePreview = {
  title?: string;
  description?: string;
  siteName?: string;
  image?: string;
  imageAlt?: string;
  icon?: string;
};
export type PageReply = {
  status: number;
  location?: string;
  preview?: PagePreview;
};

function v4Public(octets: number[]) {
  const [a = 0, b = 0, c = 0] = octets;
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && (b & 0xc0) === 64) ||
    (a === 169 && b === 254) ||
    (a === 172 && (b & 0xf0) === 16) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b & 0xfe) === 18) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function v6Segments(address: string): number[] | null {
  let text = address.toLowerCase().split("%")[0] ?? "";
  const dotted = text.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const octets = (dotted[2] ?? "").split(".").map(Number);
    text = `${dotted[1]}${(((octets[0] ?? 0) << 8) | (octets[1] ?? 0)).toString(16)}:${(((octets[2] ?? 0) << 8) | (octets[3] ?? 0)).toString(16)}`;
  }
  const [head = "", tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const fill = tail === undefined ? 0 : 8 - left.length - right.length;
  const parts = [...left, ...Array(fill).fill("0"), ...right];
  if (parts.length !== 8) return null;
  return parts.map((part) => Number.parseInt(part, 16));
}

/** Whether `address` is on the public internet: the desktop's `is_public`. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return v4Public(address.split(".").map(Number));
  if (family !== 6) return false;
  const s = v6Segments(address);
  if (!s) return false;
  const v4 = (high: number, low: number) =>
    v4Public([high >> 8, high & 0xff, low >> 8, low & 0xff]);
  if (
    s.every((x) => x === 0) ||
    (s.slice(0, 7).every((x) => x === 0) && s[7] === 1)
  )
    return false;
  if (s.slice(0, 5).every((x) => x === 0) && s[5] === 0xffff)
    return v4(s[6] ?? 0, s[7] ?? 0);
  if (s.slice(0, 4).every((x) => x === 0) && s[4] === 0xffff && s[5] === 0)
    return v4(s[6] ?? 0, s[7] ?? 0);
  if (s[0] === 0x64 && s[1] === 0xff9b && s.slice(2, 6).every((x) => x === 0))
    return v4(s[6] ?? 0, s[7] ?? 0);
  if (s[0] === 0x2002) return v4(s[1] ?? 0, s[2] ?? 0);
  const [a = 0, b = 0, c = 0] = s;
  return !(
    (a & 0xff00) === 0xff00 ||
    (a & 0xfe00) === 0xfc00 ||
    (a & 0xffc0) === 0xfe80 ||
    (a & 0xffc0) === 0xfec0 ||
    (a === 0x2001 && b < 0x0200) ||
    (a === 0x2001 && b === 0x0db8) ||
    (a === 0x64 && b === 0xff9b && c === 1) ||
    (a === 0x100 && s.slice(1, 4).every((x) => x === 0)) ||
    (a & 0xff00) === 0
  );
}

/** `raw` as a URL the server may read, or a refusal. */
export function publicUrl(raw: unknown): URL {
  if (typeof raw !== "string" || raw.length > MAX_URL)
    throw failure("Not a public page", 400);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw failure("Not a public page", 400);
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (
    url.protocol !== "https:" ||
    (url.port !== "" && url.port !== "443") ||
    url.username ||
    url.password ||
    isIP(host.replace(/^\[|\]$/g, "")) ||
    !host.includes(".") ||
    LOCAL_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`),
    )
  )
    throw failure("Not a public page", 400);
  url.hash = "";
  return url;
}

type Pinned = { address: string; family: number };

async function publicAddresses(url: URL): Promise<Pinned[]> {
  let found: Pinned[];
  try {
    found = await resolve(url.hostname, { all: true, verbatim: true });
  } catch {
    throw failure("The site did not resolve", 502);
  }
  if (!found.length || !found.every(({ address }) => isPublicAddress(address)))
    throw failure("Not a public page", 400);
  return found;
}

type Upstream = {
  status: number;
  header(name: string): string | undefined;
  body: AsyncIterable<Buffer>;
  close(): void;
};

/** `get`, tried once more when the connection fails. */
const getOnce = (...args: Parameters<typeof get>) =>
  get(...args).catch(() => get(...args));

/** One GET for `url`, connecting only to `pinned`, with no cookies, proxy or
 * redirect. */
function get(url: URL, pinned: Pinned[], accept: string, timeoutMs: number) {
  const pin: LookupFunction = (_name, options, callback) => {
    if ((options as { all?: boolean }).all) callback(null, pinned as never);
    else callback(null, pinned[0]?.address ?? "", pinned[0]?.family ?? 4);
  };
  return new Promise<Upstream>((done, fail) => {
    const req = httpsRequest(
      {
        host: url.hostname,
        servername: url.hostname,
        port: 443,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers: { accept, "user-agent": USER_AGENT },
        lookup: pin,
        // Node gives each address 250 ms before trying the next, too short
        // for some links: the read failed now and then.
        autoSelectFamilyAttemptTimeout: 2000,
        agent: false,
        signal: AbortSignal.timeout(timeoutMs),
      } as RequestOptions,
      (res) =>
        done({
          status: res.statusCode ?? 0,
          header: (name) => {
            const value = res.headers[name];
            return Array.isArray(value) ? value[0] : value;
          },
          body: res,
          close: () => res.destroy(),
        }),
    );
    req.on("error", (error: NodeJS.ErrnoException) =>
      fail(
        Object.assign(failure("The site could not be read", 502), {
          detail: error.code ?? error.message,
        }),
      ),
    );
    req.end();
  });
}

const mediaType = (value: string | undefined) =>
  value?.split(";")[0]?.trim().toLowerCase();

function redirectTo(location: string | undefined) {
  return location && location.length <= MAX_URL ? location : undefined;
}

/** `readPage`: a redirect's Location, a page's preview, or its status. */
export async function readPage(raw: unknown): Promise<PageReply> {
  const url = publicUrl(raw);
  const endpoint = providerEndpoint(url);
  if (endpoint) {
    const found = await readOembed(endpoint, url).catch(() => undefined);
    if (found?.title) return { status: 200, preview: found };
  }
  const upstream = await getOnce(
    url,
    await publicAddresses(url),
    PAGE_ACCEPT,
    PAGE_TIMEOUT_MS,
  );
  try {
    const { status } = upstream;
    if (status >= 300 && status < 400) {
      const location = redirectTo(upstream.header("location"));
      return location ? { status, location } : { status };
    }
    const type = mediaType(upstream.header("content-type"));
    if (
      status < 200 ||
      status >= 300 ||
      (type !== "text/html" && type !== "application/xhtml+xml")
    )
      return { status };
    const chunks: Buffer[] = [];
    let size = 0;
    let tail = "";
    for await (const chunk of upstream.body) {
      const piece = chunk.subarray(0, MAX_HEAD_BYTES - size);
      chunks.push(piece);
      size += piece.length;
      const seen = `${tail}${piece.toString("latin1")}`;
      tail = seen.slice(-6);
      if (size >= MAX_HEAD_BYTES) break;
      if (
        /<\/head|<body/i.test(seen) &&
        scan(Buffer.concat(chunks).toString("utf8")).ended
      )
        break;
    }
    const html = Buffer.concat(chunks).toString("utf8");
    const found = preview(html, url);
    const discovered = scan(html).oembed;
    const href = discovered === undefined ? undefined : https(discovered, url);
    if (href && (!found.title || !found.description || !found.image)) {
      const extra = await readOembed(href, url).catch(() => undefined);
      return { status, preview: { ...extra, ...found } };
    }
    return { status, preview: found };
  } finally {
    upstream.close();
  }
}

const SIGNATURES: [string, (b: Buffer) => boolean][] = [
  [
    "image/png",
    (b) =>
      b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  ],
  ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/gif", (b) => b.subarray(0, 4).toString("latin1") === "GIF8"],
  [
    "image/webp",
    (b) =>
      b.subarray(0, 4).toString("latin1") === "RIFF" &&
      b.subarray(8, 12).toString("latin1") === "WEBP",
  ],
  [
    "image/avif",
    (b) => b.subarray(4, 12).toString("latin1").startsWith("ftypavi"),
  ],
];

export type ImageReply = {
  status: number;
  location?: string;
  type?: string;
  body?: Buffer;
};

/** `requestBytes` for an image: a redirect's Location, a raster image whose
 * bytes match its type, or the status alone. */
export async function readImage(
  raw: unknown,
  maxBytes: unknown,
): Promise<ImageReply> {
  const url = publicUrl(raw);
  const cap =
    typeof maxBytes === "number" && Number.isInteger(maxBytes) && maxBytes > 0
      ? Math.min(maxBytes, MAX_IMAGE_BYTES)
      : MAX_IMAGE_BYTES;
  const upstream = await getOnce(
    url,
    await publicAddresses(url),
    IMAGE_TYPES.join(","),
    IMAGE_TIMEOUT_MS,
  );
  try {
    const { status } = upstream;
    if (status >= 300 && status < 400) {
      const location = redirectTo(upstream.header("location"));
      return location ? { status, location } : { status };
    }
    const type = mediaType(upstream.header("content-type"));
    if (status < 200 || status >= 300 || !type || !IMAGE_TYPES.includes(type))
      return { status };
    if (Number(upstream.header("content-length") ?? 0) > cap)
      throw failure("The image is too large", 413);
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of upstream.body) {
      size += chunk.length;
      if (size > cap) throw failure("The image is too large", 413);
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    if (!SIGNATURES.find(([kind]) => kind === type)?.[1](body))
      return { status: 415 };
    return { status, type, body };
  } finally {
    upstream.close();
  }
}

// ── oEmbed: a page's card from the site's own description of it. ──

const MAX_OEMBED_BYTES = 256 * 1024;
const encode = encodeURIComponent;

/** Sites whose pages don't give a server their preview fields, by the oEmbed
 * endpoint that does. */
const PROVIDERS: readonly [RegExp, RegExp, (url: string) => string][] = [
  [
    /^(www\.|m\.|music\.)?youtube\.com$/,
    /^\/(watch|shorts\/|live\/)/,
    (url) => `https://www.youtube.com/oembed?format=json&url=${encode(url)}`,
  ],
  [
    /^youtu\.be$/,
    /^\/[\w-]+/,
    (url) => `https://www.youtube.com/oembed?format=json&url=${encode(url)}`,
  ],
  [
    /^(www\.)?vimeo\.com$/,
    /^\/\d+/,
    (url) => `https://vimeo.com/api/oembed.json?url=${encode(url)}`,
  ],
  [
    /^open\.spotify\.com$/,
    /^\/(intl-[\w-]+\/)?(track|album|playlist|episode|show|artist)\//,
    (url) => `https://open.spotify.com/oembed?url=${encode(url)}`,
  ],
  [
    /^(www\.|m\.)?soundcloud\.com$/,
    /^\/[^/]+\/[^/]+/,
    (url) => `https://soundcloud.com/oembed?format=json&url=${encode(url)}`,
  ],
  [
    /^(www\.|mobile\.)?(x|twitter)\.com$/,
    /^\/[^/]+\/status\/\d+/,
    (url) =>
      `https://publish.twitter.com/oembed?omit_script=1&url=${encode(url)}`,
  ],
  [
    /^(www\.|old\.)?reddit\.com$/,
    /^\/r\/[^/]+\/comments\//,
    (url) => `https://www.reddit.com/oembed?url=${encode(url)}`,
  ],
];

export function providerEndpoint(url: URL) {
  const found = PROVIDERS.find(
    ([host, path]) => host.test(url.hostname) && path.test(url.pathname),
  );
  return found?.[2](url.href);
}

/** A string field's text, without the markup some providers put in it. */
const field = (value: unknown) =>
  typeof value === "string"
    ? value.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "")
    : undefined;

/** The text of an embed's first paragraph, as X's posts give it; the embed
 * itself is never kept. */
function firstParagraph(html: string | undefined) {
  const inner = html?.match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1];
  return inner?.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "");
}

/** The preview fields an oEmbed endpoint gives for `page`: its title, a line
 * of description (or who made it), the provider and the thumbnail. Only
 * these; the embed HTML it offers is never used. */
export async function readOembed(
  endpoint: string,
  page: URL,
): Promise<PagePreview> {
  const url = publicUrl(endpoint);
  const upstream = await getOnce(
    url,
    await publicAddresses(url),
    "application/json",
    PAGE_TIMEOUT_MS,
  );
  try {
    const type = mediaType(upstream.header("content-type"));
    if (upstream.status !== 200 || !type || !/json|javascript/.test(type))
      return {};
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of upstream.body) {
      size += chunk.length;
      if (size > MAX_OEMBED_BYTES) return {};
      chunks.push(chunk);
    }
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return {};
    }
    if (!data || typeof data !== "object") return {};
    const author = field(data.author_name);
    const post = firstParagraph(
      typeof data.html === "string" ? data.html : undefined,
    );
    const found: Record<keyof PagePreview, string | undefined> = {
      title: text(field(data.title) ?? (post ? author : undefined), 300),
      description: text(field(data.description) ?? post ?? author, 600),
      siteName: text(field(data.provider_name), 100),
      image:
        typeof data.thumbnail_url === "string"
          ? https(data.thumbnail_url, page)
          : undefined,
      imageAlt: undefined,
      icon: undefined,
    };
    return Object.fromEntries(
      Object.entries(found).filter(([, value]) => value !== undefined),
    );
  } finally {
    upstream.close();
  }
}

// ── The head reader: the desktop's `scan`, `preview`, `text` and `decode`. ──

type Ranked = { rank: number; value: string } | undefined;

function tagEnd(html: string, start: number) {
  let quote: string | null = null;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === ">") return i;
  }
  return -1;
}

function attributes(tag: string) {
  const out = new Map<string, string>();
  const pattern =
    /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  const body = tag.replace(/^<[a-z0-9]+/i, "");
  for (const match of body.matchAll(pattern)) {
    const name = match[1]?.toLowerCase();
    if (name && !out.has(name))
      out.set(name, match[2] ?? match[3] ?? match[4] ?? "");
  }
  return out;
}

export function scan(html: string) {
  const lower = html.toLowerCase();
  const meta = {
    title: undefined as Ranked,
    description: undefined as Ranked,
    siteName: undefined as Ranked,
    imageAlt: undefined as Ranked,
    images: [] as { rank: number; value: string }[],
  };
  let title: string | undefined;
  let icon: string | undefined;
  let oembed: string | undefined;
  let ended = false;
  const set = (
    field: "title" | "description" | "siteName" | "imageAlt",
    rank: number,
    value: string,
  ) => {
    const held = meta[field];
    if (value.trim() && (!held || rank < held.rank))
      meta[field] = { rank, value };
  };
  let at = 0;
  for (;;) {
    const start = lower.indexOf("<", at);
    if (start < 0) break;
    if (lower.startsWith("<!--", start)) {
      const end = lower.indexOf("-->", start);
      at = end < 0 ? lower.length : end + 3;
      continue;
    }
    const end = tagEnd(lower, start);
    if (end < 0) break;
    const name = lower.slice(start + 1).match(/^[a-z0-9/]*/)?.[0] ?? "";
    at = end + 1;
    if (name === "/head" || name === "body") {
      ended = true;
      break;
    }
    if (name === "meta") {
      const attrs = attributes(html.slice(start, end));
      const key = (attrs.get("property") ?? attrs.get("name"))?.toLowerCase();
      const content = attrs.get("content");
      if (!key || content === undefined) continue;
      if (key === "og:title") set("title", 0, content);
      else if (key === "twitter:title") set("title", 1, content);
      else if (key === "og:description") set("description", 0, content);
      else if (key === "twitter:description") set("description", 1, content);
      else if (key === "description") set("description", 2, content);
      else if (key === "og:site_name") set("siteName", 0, content);
      else if (key === "og:image:alt") set("imageAlt", 0, content);
      else if (key === "twitter:image:alt") set("imageAlt", 1, content);
      else if (
        [
          "og:image",
          "og:image:url",
          "og:image:secure_url",
          "twitter:image",
          "twitter:image:src",
        ].includes(key)
      ) {
        if (content.trim() && meta.images.length < 8)
          meta.images.push({
            rank: key.startsWith("og:") ? 0 : 1,
            value: content,
          });
      }
    } else if (name === "link") {
      const attrs = attributes(html.slice(start, end));
      const rels = attrs.get("rel")?.toLowerCase().split(/\s+/) ?? [];
      if (
        !oembed &&
        rels.includes("alternate") &&
        attrs.get("type")?.toLowerCase() === "application/json+oembed"
      )
        oembed = attrs.get("href");
      if (
        !icon &&
        attrs.get("rel")?.toLowerCase().split(/\s+/).includes("icon")
      )
        icon = attrs.get("href");
    } else if (name === "title" && title === undefined) {
      const close = lower.indexOf("</title", at);
      const stop = close < 0 ? lower.length : close;
      title = html.slice(at, stop);
      at = stop;
    } else if (["script", "style", "noscript", "template"].includes(name)) {
      const close = lower.indexOf(`</${name}`, at);
      at = close < 0 ? lower.length : close;
    }
  }
  return { meta, title, icon, oembed, ended };
}

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decode(raw: string) {
  return raw.replace(
    /&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,8});/gi,
    (whole, name: string) => {
      if (name[0] !== "#") return NAMED[name] ?? whole;
      const code =
        name[1] === "x" || name[1] === "X"
          ? Number.parseInt(name.slice(2), 16)
          : Number(name.slice(1));
      try {
        return String.fromCodePoint(code);
      } catch {
        return whole;
      }
    },
  );
}

function text(raw: string | undefined, max: number) {
  if (raw === undefined) return undefined;
  const chars = [...decode(raw).split(/\s+/).filter(Boolean).join(" ")];
  const out =
    chars.length > max
      ? `${chars.slice(0, max - 1).join("")}…`
      : chars.join("");
  return out || undefined;
}

function https(raw: string, base: URL) {
  try {
    const url = new URL(decode(raw).trim(), base);
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      url.href.length <= MAX_URL
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

export function preview(html: string, base: URL): PagePreview {
  const { meta, title, icon } = scan(html);
  const images = [...meta.images].sort((a, b) => a.rank - b.rank);
  const found: Record<keyof PagePreview, string | undefined> = {
    title: text(meta.title?.value ?? title, 300),
    description: text(meta.description?.value, 600),
    siteName: text(meta.siteName?.value, 100),
    image: images.map(({ value }) => https(value, base)).find(Boolean),
    imageAlt: text(meta.imageAlt?.value, 300),
    icon: icon === undefined ? undefined : https(icon, base),
  };
  return Object.fromEntries(
    Object.entries(found).filter(([, value]) => value !== undefined),
  );
}

// ── The routes. ──

const reads = new Map<string, number[]>();

function admit(viewer: string) {
  const now = Date.now();
  const recent = (reads.get(viewer) ?? []).filter((at) => now - at < 60_000);
  if (recent.length >= PER_MINUTE)
    throw failure("Too many link previews. Try again in a minute.", 429);
  recent.push(now);
  reads.set(viewer, recent);
  if (reads.size > 1000)
    for (const [key, times] of reads)
      if (!times.some((at) => now - at < 60_000)) reads.delete(key);
}

async function jsonBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw failure("Request too large", 413);
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<
      string,
      unknown
    >;
  } catch {
    throw failure("Invalid request", 400);
  }
}

/** Answers the preview routes; false for any other. `viewer` signs in the
 * member asking (the Folders token check). */
export async function previewRoute(
  route: string,
  viewer: () => Promise<string>,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<boolean> {
  if (
    route !== "POST /buzz-files/preview/page" &&
    route !== "POST /buzz-files/preview/image"
  )
    return false;
  admit(await viewer());
  const body = await jsonBody(request);
  if (route.endsWith("/page")) {
    const reply = await readPage(body.url);
    response.writeHead(200, {
      "content-type": "application/json",
      "cache-control": "no-store",
    });
    response.end(JSON.stringify(reply));
    return true;
  }
  const reply = await readImage(body.url, body.maxBytes);
  response.writeHead(200, {
    "content-type": reply.type ?? "application/octet-stream",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-preview-status": String(reply.status),
    ...(reply.location ? { "x-preview-location": reply.location } : {}),
  });
  response.end(reply.body ?? Buffer.alloc(0));
  return true;
}
