// What the service worker lets the browser open as a page on our origin.
// Broker routes answer the page's own requests; a navigation can come from
// anywhere (a link or form on another site), so it may only read a file or
// media, and what comes back must not run as our page.
import { relayOrigin } from "../../src/features/communities/destination.ts";

const NAVIGABLE =
  /^\/api\/(web\/((repo|folder)\/(blob|archive\/entry|sqlite)|media\/sqlite)|relay\/([^/]+\/)?media)$/;

/** Whether a navigation may reach the broker at all: reads only. */
export const navigable = (method: string, path: string) =>
  method === "GET" && NAVIGABLE.test(path);

/** The community a request names in its `community` query, as an origin;
 * null when it names none, undefined when the value is not one. */
export function namedCommunity(url: URL): string | null | undefined {
  const named = url.searchParams.get("community");
  if (!named) return null;
  try {
    return relayOrigin(named);
  } catch {
    return undefined;
  }
}

const MEDIA = /^\/api\/relay\/([^/]+\/)?media$/;

/** The address that downloads the relay media at `href` as `name`, or as the
 * relay names it; undefined when `href` is no such media of `origin`. */
export function mediaDownload(
  href: string,
  name: string,
  origin: string,
): string | undefined {
  const url = new URL(href, origin);
  if (url.origin !== origin || !MEDIA.test(url.pathname)) return undefined;
  const stored = url.searchParams.get("url")?.split("/").at(-1);
  url.searchParams.set("download", name || stored || "File");
  return url.href;
}

const SHOWN =
  /^(application\/(pdf|json|octet-stream)|image\/(?!svg)|video\/|audio\/|text\/plain)/;

/** As RFC 8187 writes a parameter's value. */
const encoded = (value: string) =>
  encodeURIComponent(value).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/** A navigation response's headers: never sniffed; types a browser shows
 * safely pass, an SVG is sandboxed, and anything else is downloaded, as is
 * everything asked for under a name, `download`. */
export function navigationHeaders(
  headers: readonly (readonly [string, string])[],
  download?: string | null,
): [string, string][] {
  const find = (name: string) =>
    headers.find(([key]) => key.toLowerCase() === name)?.[1];
  const type = (find("content-type") ?? "").trim().toLowerCase();
  const disposition = find("content-disposition");
  const rest = headers.filter(
    ([key]) =>
      ![
        "content-type",
        "content-disposition",
        "content-security-policy",
        "x-content-type-options",
      ].includes(key.toLowerCase()),
  ) as [string, string][];
  rest.push(["x-content-type-options", "nosniff"]);
  if (download)
    return [
      ...rest,
      ["content-type", "application/octet-stream"],
      [
        "content-disposition",
        `attachment; filename*=UTF-8''${encoded(download)}`,
      ],
    ];
  if (type.startsWith("image/svg+xml")) {
    rest.push(["content-type", type], ["content-security-policy", "sandbox"]);
    if (disposition) rest.push(["content-disposition", disposition]);
  } else if (SHOWN.test(type)) {
    rest.push(["content-type", type]);
    if (disposition) rest.push(["content-disposition", disposition]);
  } else {
    const filename = disposition?.match(/;\s*filename\*?=.*$/i)?.[0] ?? "";
    rest.push(
      ["content-type", "application/octet-stream"],
      ["content-disposition", `attachment${filename}`],
    );
  }
  return rest;
}
