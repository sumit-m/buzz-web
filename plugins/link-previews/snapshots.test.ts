import { describe, expect, it } from "vitest";
import { claimsLink } from "./links";
import { clip, keepReady, readSnapshots, snapshotTags } from "./snapshots";

const ORIGIN = "https://buzz.example.org";
const sha = "a".repeat(64);

describe("link preview snapshot tags", () => {
  it("builds the tag the relay accepts for a link written in the message", () => {
    keepReady({
      url: "https://example.org/post",
      title: "Title\twith a tab",
      site: "Example",
      description: "Line one\nline two\u0007",
      image: { url: `${ORIGIN}/media/${sha}.webp`, sha256: sha },
    });
    const tags = snapshotTags("see https://example.org/post", ORIGIN);
    expect(tags).toEqual([
      [
        "link-preview",
        "snapshot",
        "1",
        "https://example.org/post",
        "Title with a tab",
        "Example",
        "Line one\nline two ",
        `${ORIGIN}/media/${sha}.webp`,
        sha,
        "",
        "",
      ],
    ]);
    expect(readSnapshots(tags)).toEqual([
      {
        url: "https://example.org/post",
        title: "Title with a tab",
        site: "Example",
        description: "Line one\nline two ",
        image: { url: `${ORIGIN}/media/${sha}.webp`, sha256: sha },
      },
    ]);
  });

  it("leaves out links sent without a card and media from elsewhere", () => {
    keepReady({
      url: "https://example.org/other",
      title: "Other",
      site: "",
      description: "",
      image: {
        url: `https://elsewhere.example/media/${sha}.webp`,
        sha256: sha,
      },
    });
    expect(snapshotTags("see <https://example.org/post>", ORIGIN)).toEqual([]);
    expect(snapshotTags("`https://example.org/post`", ORIGIN)).toEqual([]);
    const [tag] = snapshotTags("https://example.org/other", ORIGIN);
    expect(tag?.slice(7)).toEqual(["", "", "", ""]);
  });

  it("names a link with a fragment without it, as the relay requires", () => {
    keepReady({
      url: "https://example.org/doc#part",
      title: "Doc",
      site: "",
      description: "",
    });
    const [tag] = snapshotTags("read https://example.org/doc#part", ORIGIN);
    expect(tag?.[3]).toBe("https://example.org/doc");
  });

  it("names a bare domain as the message writes it", () => {
    keepReady({
      url: "https://example.net/",
      title: "Example",
      site: "",
      description: "",
    });
    const [tag] = snapshotTags("see https://example.net", ORIGIN);
    expect(tag?.[3]).toBe("https://example.net");
  });

  it("cuts text to the relay's byte limits on a character boundary", () => {
    const cut = clip("é".repeat(400), 300);
    expect(new TextEncoder().encode(cut).length).toBeLessThanOrEqual(300);
    expect(cut.endsWith("…")).toBe(true);
  });

  it("draws no card for a message its author suppressed", () => {
    expect(readSnapshots([["link-preview", "none"]])).toEqual([]);
  });

  it("cards YouTube videos but not other labelled services", () => {
    expect(claimsLink("https://www.youtube.com/watch?v=abc")).toBe(true);
    expect(claimsLink("https://youtu.be/abc")).toBe(true);
    expect(claimsLink("https://www.youtube.com/@channel")).toBe(false);
    expect(claimsLink("https://github.com/example-org/example")).toBe(false);
  });
});
