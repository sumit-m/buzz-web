import { describe, expect, it } from "vitest";
import {
  isPublicAddress,
  preview,
  providerEndpoint,
  publicUrl,
  scan,
} from "./preview";

describe("link preview reads", () => {
  it("connects only to public addresses", () => {
    for (const ip of [
      "93.184.216.34",
      "8.8.8.8",
      "2606:4700::6812:41b",
      "::ffff:93.184.216.34",
    ])
      expect(isPublicAddress(ip), ip).toBe(true);
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "192.168.1.1",
      "100.64.0.1",
      "169.254.169.254",
      "0.0.0.0",
      "224.0.0.1",
      "::1",
      "::",
      "fc00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "::ffff:10.0.0.1",
      "64:ff9b::a00:1",
      "2002:7f00:1::",
      "2001:db8::1",
    ])
      expect(isPublicAddress(ip), ip).toBe(false);
  });

  it("reads only HTTPS pages on public names at port 443", () => {
    expect(publicUrl("https://example.org/a?b#c").href).toBe(
      "https://example.org/a?b",
    );
    for (const url of [
      "http://example.org/",
      "https://example.org:8443/",
      "https://user:pw@example.org/",
      "https://127.0.0.1/",
      "https://[::1]/",
      "https://intranet/",
      "https://printer.local/",
      "https://host.internal/",
      "https://box.tail1234.ts.net/",
      `https://example.org/${"a".repeat(2100)}`,
      42,
    ])
      expect(() => publicUrl(url), String(url).slice(0, 40)).toThrow();
  });

  it("takes the head's preview fields, Open Graph first", () => {
    const page = preview(
      `<html><head><title>Plain &amp; title</title>
      <meta name="description" content="plain">
      <meta property="og:description" content="Open  Graph&#39;s &quot;words&quot;">
      <meta name="twitter:image" content="https://cdn.example.org/t.png">
      <meta property="og:image" content="/og.png">
      <meta property="og:site_name" content="Example">
      <script>"<meta property='og:title' content='not this'>"</script>
      </head><body><meta property="og:title" content="nor this"></body></html>`,
      new URL("https://example.org/post"),
    );
    expect(page).toEqual({
      title: "Plain & title",
      description: `Open Graph's "words"`,
      siteName: "Example",
      image: "https://example.org/og.png",
    });
  });

  it("asks known sites' oEmbed endpoints, and finds the one a page offers", () => {
    expect(providerEndpoint(new URL("https://youtu.be/abc123"))).toBe(
      "https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fyoutu.be%2Fabc123",
    );
    expect(
      providerEndpoint(new URL("https://example.org/watch?v=1")),
    ).toBeUndefined();
    expect(
      scan(
        '<head><link rel="alternate" type="application/json+oembed" href="https://example.org/oembed?url=x"></head>',
      ).oembed,
    ).toBe("https://example.org/oembed?url=x");
  });
});
