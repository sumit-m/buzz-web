/** A page's own stylesheets, scripts and pictures, put into the page: the
 * viewer lets a page load nothing, so what it names beside itself is read
 * first and written in. What can't be read is left as it was. */

/** A file's bytes, served as `type`. */
export type FileUrl = (type: string) => string;

/** The file `target` names in the file at `from` (the page when absent). */
export type FilesBeside = (
  target: string,
  from?: string,
) => { path: string; url: FileUrl } | null;

/** All a page's files together, before they are written in. */
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 100;
const MAX_IMPORTS = 4;

const MIME: Record<string, string> = {
  avif: "image/avif",
  gif: "image/gif",
  ico: "image/x-icon",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  otf: "font/otf",
  png: "image/png",
  svg: "image/svg+xml",
  ttf: "font/ttf",
  webp: "image/webp",
  woff: "font/woff",
  woff2: "font/woff2",
};

const beside = (target: string | null): target is string =>
  !!target && !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(target);

const URLS = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)/g;
const IMPORTS =
  /@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^"')\s;]+))\s*\)?([^;]*);/g;

async function replaceAll(
  text: string,
  pattern: RegExp,
  replace: (match: RegExpMatchArray) => Promise<string>,
) {
  const matches = [...text.matchAll(pattern)];
  const made = await Promise.all(matches.map(replace));
  let at = 0;
  let out = "";
  matches.forEach((match, index) => {
    out += text.slice(at, match.index) + made[index];
    at = (match.index ?? 0) + match[0].length;
  });
  return out + text.slice(at);
}

export async function withPageFiles(
  html: string,
  files: FilesBeside,
  signal: AbortSignal,
): Promise<string> {
  const page = new DOMParser().parseFromString(html, "text/html");
  let count = 0;
  let bytes = 0;
  const read = async (target: string, from: string | undefined) => {
    const found = beside(target) ? files(target, from) : null;
    if (!found || ++count > MAX_FILES) return null;
    const response = await fetch(found.url("application/octet-stream"), {
      signal,
    }).catch(() => null);
    if (!response?.ok) return null;
    const content = await response.arrayBuffer().catch(() => null);
    if (!content) return null;
    bytes += content.byteLength;
    return bytes > MAX_BYTES ? null : { path: found.path, content };
  };
  const readText = async (target: string, from?: string) => {
    const found = await read(target, from);
    return (
      found && {
        path: found.path,
        text: new TextDecoder().decode(found.content),
      }
    );
  };
  const dataUrls = new Map<string, Promise<string | null>>();
  const dataUrl = (target: string, from?: string) => {
    const path = beside(target) ? files(target, from)?.path : undefined;
    const type = MIME[path?.split(".").pop()?.toLowerCase() ?? ""];
    if (!path || !type) return Promise.resolve(null);
    const known = dataUrls.get(path);
    if (known) return known;
    const made = read(target, from).then((found) => {
      if (!found) return null;
      let binary = "";
      const view = new Uint8Array(found.content);
      for (let at = 0; at < view.length; at += 0x8000)
        binary += String.fromCharCode(...view.subarray(at, at + 0x8000));
      return `data:${type};base64,${btoa(binary)}`;
    });
    dataUrls.set(path, made);
    return made;
  };
  const styled = async (
    css: string,
    from?: string,
    depth = 0,
  ): Promise<string> => {
    const imported = await replaceAll(css, IMPORTS, async (match) => {
      const target = match[1] ?? match[2] ?? match[3] ?? "";
      const sheet =
        depth < MAX_IMPORTS ? await readText(target, from) : undefined;
      if (!sheet) return match[0];
      const text = await styled(sheet.text, sheet.path, depth + 1);
      const media = match[4]?.trim();
      return media ? `@media ${media} {\n${text}\n}` : text;
    });
    return replaceAll(imported, URLS, async (match) => {
      const made = await dataUrl(match[1] ?? match[2] ?? match[3] ?? "", from);
      return made ? `url("${made}")` : match[0];
    });
  };
  const work: Promise<void>[] = [];
  for (const link of page.querySelectorAll<HTMLLinkElement>(
    'link[rel~="stylesheet" i][href]',
  ))
    work.push(
      readText(link.getAttribute("href") ?? "").then(async (sheet) => {
        if (!sheet) return;
        const style = page.createElement("style");
        const media = link.getAttribute("media");
        if (media) style.setAttribute("media", media);
        style.textContent = (await styled(sheet.text, sheet.path)).replace(
          /<\/style/gi,
          "<\\/style",
        );
        link.replaceWith(style);
      }),
    );
  for (const style of page.querySelectorAll("style"))
    work.push(
      styled(style.textContent ?? "").then((css) => {
        style.textContent = css;
      }),
    );
  for (const script of page.querySelectorAll<HTMLScriptElement>("script[src]"))
    work.push(
      readText(script.getAttribute("src") ?? "").then((source) => {
        if (!source) return;
        // An inline script runs where it stands; these wait for the page.
        const waits = script.hasAttribute("defer") || script.type === "module";
        script.removeAttribute("src");
        script.removeAttribute("defer");
        script.removeAttribute("async");
        script.textContent = source.text.replace(/<\/script/gi, "<\\/script");
        if (waits) page.body.append(script);
      }),
    );
  for (const [selector, name] of [
    ["img[src]", "src"],
    ["input[type=image][src]", "src"],
    ["video[poster]", "poster"],
  ] as const)
    for (const element of page.querySelectorAll(selector))
      work.push(
        dataUrl(element.getAttribute(name) ?? "").then((made) => {
          if (!made) return;
          element.setAttribute(name, made);
          element.removeAttribute("srcset");
          element.removeAttribute("loading");
        }),
      );
  for (const element of page.querySelectorAll<HTMLElement>('[style*="url("]'))
    work.push(
      styled(element.getAttribute("style") ?? "").then((css) =>
        element.setAttribute("style", css),
      ),
    );
  await Promise.all(work);
  signal.throwIfAborted();
  const doctype = html.match(/^\s*<!doctype[^>]*>/i)?.[0] ?? "";
  return `${doctype}${page.documentElement.outerHTML}`;
}
