// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { type FilesBeside, withPageFiles } from "./page-files";

const FILES: Record<string, string> = {
  "site/css/site.css":
    '@import "more.css" print;\n.hero { background: url(../img/fox.png) }',
  "site/css/more.css": "p { color: teal }",
  "site/js/late.js": "document.title = '</script>'",
  "site/img/fox.png": "PNG",
};

/** Files of `site/`, whose addresses are their paths. */
const beside: FilesBeside = (target, from = "site/index.html") => {
  const path = new URL(target, `https://x/${from}`).pathname.slice(1);
  return { path, url: () => path };
};

afterEach(() => vi.unstubAllGlobals());

const made = async (html: string) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (path: string) => {
    asked.push(path);
    return path in FILES
      ? new Response(FILES[path])
      : new Response("", { status: 404 });
  });
  const page = await withPageFiles(html, beside, new AbortController().signal);
  return {
    asked,
    page: new DOMParser().parseFromString(page, "text/html"),
    text: page,
  };
};

test("a page gets its own stylesheets, scripts and pictures", async () => {
  const { page, text } = await made(
    '<!DOCTYPE html><head><link rel="stylesheet" href="css/site.css"><script defer src="js/late.js"></script></head><body><img src="img/fox.png" srcset="img/big.png 2x"><p>Hi</p></body>',
  );
  const picture = `data:image/png;base64,${btoa("PNG")}`;
  expect(text).toMatch(/^<!DOCTYPE html>/);
  const css = page.querySelector("style")?.textContent;
  expect(css).toContain(`url("${picture}")`);
  expect(css).toMatch(/@media print \{\s*p \{ color: teal \}/);
  expect(page.querySelector("img")?.getAttribute("src")).toBe(picture);
  expect(page.querySelector("img")?.hasAttribute("srcset")).toBe(false);
  // It ran after the page, and its text doesn't end it.
  expect(page.body.lastElementChild?.textContent).toBe(
    "document.title = '<\\/script>'",
  );
});

test("what isn't there, or is elsewhere, stays as it was", async () => {
  const html =
    '<link rel="stylesheet" href="gone.css"><script src="https://cdn.example/x.js"></script><img src="//elsewhere.example/a.png">';
  const { asked, page } = await made(html);
  expect(asked).toEqual(["site/gone.css"]);
  expect(page.querySelector("link")?.getAttribute("href")).toBe("gone.css");
  expect(page.querySelector("script")?.getAttribute("src")).toBe(
    "https://cdn.example/x.js",
  );
  expect(page.querySelector("img")?.getAttribute("src")).toBe(
    "//elsewhere.example/a.png",
  );
});
