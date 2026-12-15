import { describe, expect, test } from "vitest";
import { namedCommunity, navigable, navigationHeaders } from "./navigation";

describe("a navigation", () => {
  test("may only read a file or media", () => {
    expect(navigable("GET", "/api/web/folder/blob")).toBe(true);
    expect(navigable("GET", "/api/web/repo/archive/entry")).toBe(true);
    expect(navigable("GET", "/api/relay/media")).toBe(true);
    expect(navigable("GET", "/api/relay/abc/media")).toBe(true);
    expect(navigable("POST", "/api/web/folder/blob")).toBe(false);
    expect(navigable("POST", "/api/web/repo/delete")).toBe(false);
    expect(navigable("GET", "/api/web/folder/list")).toBe(false);
    expect(navigable("GET", "/api/relay/identity")).toBe(false);
  });

  test("names a community as an origin, or a value that is none", () => {
    const at = (query: string) =>
      namedCommunity(
        new URL(`https://app.example.org/api/web/repo/blob${query}`),
      );
    expect(at("")).toBeNull();
    expect(at("?community=wss%3A%2F%2Frelay.example.org")).toBe(
      "https://relay.example.org",
    );
    expect(
      at("?community=https%3A%2F%2Frelay.example.org%2Fpath"),
    ).toBeUndefined();
  });
});

describe("a navigation response", () => {
  const headersFor = (type: string, disposition?: string) =>
    new Map(
      navigationHeaders([
        ["content-type", type],
        ...(disposition
          ? [["content-disposition", disposition] as [string, string]]
          : []),
        ["content-length", "10"],
      ]),
    );

  test("shows safe types, never sniffed", () => {
    const pdf = headersFor("application/pdf", 'inline; filename="a.pdf"');
    expect(pdf.get("content-type")).toBe("application/pdf");
    expect(pdf.get("content-disposition")).toBe('inline; filename="a.pdf"');
    expect(pdf.get("x-content-type-options")).toBe("nosniff");
    expect(pdf.get("content-length")).toBe("10");
    expect(headersFor("video/mp4").get("content-type")).toBe("video/mp4");
  });

  test("sandboxes an SVG", () => {
    const svg = headersFor("image/svg+xml");
    expect(svg.get("content-type")).toBe("image/svg+xml");
    expect(svg.get("content-security-policy")).toBe("sandbox");
  });

  test("downloads anything that could run as our page", () => {
    for (const type of [
      "text/html",
      "TEXT/HTML; charset=utf-8",
      "application/xhtml+xml",
      "",
    ]) {
      const shown = headersFor(type, 'inline; filename="page.html"');
      expect(shown.get("content-type")).toBe("application/octet-stream");
      expect(shown.get("content-disposition")).toBe(
        'attachment; filename="page.html"',
      );
    }
  });
});
