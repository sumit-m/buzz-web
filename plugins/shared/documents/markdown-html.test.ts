// @vitest-environment jsdom
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { MarkdownFile } from "./MarkdownFile";

const shown = (text: string) =>
  new DOMParser().parseFromString(
    renderToStaticMarkup(
      createElement(MarkdownFile, {
        text,
        resolveImage: (path: string) => `/files/${path}`,
      }),
    ),
    "text/html",
  ).body;

test("a README's HTML shows as the Markdown it stands for", () => {
  const page =
    shown(`<h1 align="center"><img src="icon.svg" width="40"> Channel <b>Tasks</b></h1>

<div align="center">

A board for [everyone](https://example.org).

</div>

Not centred, press <kbd>Ctrl</kbd>, see <a href="https://example.org/docs"><img src="a.png"></a>.

<details><summary>More</summary><ul><li>One</li><li>Two</li></ul></details>
<table><tr><th>Day</th></tr><tr><td>Monday</td></tr></table>
`);
  const title = page.querySelector("h1");
  expect(title?.textContent?.trim()).toBe("Channel Tasks");
  expect(title?.getAttribute("align")).toBe("center");
  expect(title?.querySelector("img")?.getAttribute("src")).toBe(
    "/files/icon.svg",
  );
  expect(title?.querySelector("img")?.style.width).toBe("40px");
  const [centred, plain] = page.querySelectorAll("p");
  expect(centred?.getAttribute("align")).toBe("center");
  expect(centred?.querySelector("a")?.getAttribute("href")).toBe(
    "https://example.org",
  );
  expect(plain?.getAttribute("align")).toBeNull();
  expect(plain?.textContent).toContain("press Ctrl, see");
  expect(
    plain?.querySelector('a[href="https://example.org/docs"] img'),
  ).not.toBeNull();
  expect([...page.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
    "One",
    "Two",
  ]);
  expect(page.querySelector("td")?.textContent).toBe("Monday");
});

test("nothing in a file's HTML runs, loads or leads elsewhere", () => {
  const page = shown(`<p onclick="x()">Hi<script>alert(1)</script></p>

<iframe src="https://elsewhere.example"></iframe>
<style>body { display: none }</style>
<svg onload="x()"><text>drawn</text></svg>

<img src="https://elsewhere.example/a.png" onerror="x()" alt="a picture">
<a href="javascript:alert(1)">press</a>
`);
  expect(page.querySelector("script, style, iframe, svg, img")).toBeNull();
  expect(page.innerHTML).not.toMatch(/onclick|onerror|onload|javascript|alert/);
  expect(page.textContent).toContain("Hi");
  expect(page.textContent).toContain("a picture");
  expect(page.textContent).toContain("press");
});
