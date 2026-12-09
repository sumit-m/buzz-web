import { nip19 } from "nostr-tools";
import { expect, test } from "vitest";
import type { Attachment } from "../../src/features/relay/contracts";
import { bodyText, withoutMentions } from "./GeneratedMessage";
import {
  canRegenerate,
  mediaPairs,
  parseImageSidecar,
  publicLink,
  regenerateSetup,
} from "./sidecar";

const media = "https://relay.test/media/aa.jpg";
const json = "https://relay.test/media/bb.bin";
const attachments: Attachment[] = [
  { url: media, kind: "image", mime: "image/jpeg", name: "6da4.jpg" },
  // mage-agent on Linux posts its sidecar with no JSON type.
  {
    url: json,
    kind: "file",
    mime: "application/octet-stream",
    name: "6da4.json",
  },
  { url: "https://relay.test/media/cc.png", kind: "image", name: "other.png" },
];

test("pairs each generated image with the sidecar of the same name", () => {
  expect(mediaPairs(attachments)).toEqual([
    { media: attachments[0], sidecar: attachments[1] },
  ]);
});

test("reads what mage-agent writes into a sidecar", () => {
  const sidecar = parseImageSidecar(
    JSON.stringify({
      prompt: "a small red cube",
      model_id: "mango-v4",
      width: 896,
      height: 1152,
      resolution: "1K",
      result_url: "https://cdn.test/x.jpg",
      history_id: "6da4",
      output_tokens: 515,
      buzz: {
        mode: "edit",
        sources: [
          { url: "https://relay.test/media/src.jpg", m: "image/jpeg", x: "ab" },
          { url: "file:///etc/passwd" },
        ],
      },
    }),
  );
  expect(sidecar?.prompt).toBe("a small red cube");
  expect(sidecar?.fields).toEqual([
    { label: "Model", value: "mango-v4" },
    { label: "Dimensions", value: "896 × 1152" },
    { label: "Resolution", value: "1K" },
  ]);
  expect(sidecar?.origin).toEqual({
    mode: "edit",
    sources: [
      { url: "https://relay.test/media/src.jpg", m: "image/jpeg", x: "ab" },
    ],
    frame: null,
    repo: null,
  });
  expect(canRegenerate(sidecar?.origin ?? null)).toBe(true);
  expect(parseImageSidecar("not json")).toBeNull();
});

test("a video extend regenerates in Video mode with its action", () => {
  expect(
    regenerateSetup({
      mode: "video-extend",
      sources: [{ url: "https://relay.test/v.mp4", m: "video/mp4", x: "cd" }],
      frame: null,
      repo: null,
    }),
  ).toEqual({
    images: 0,
    options: { mode: "video", picks: { action: "extend" }, videos: 1 },
  });
});

test("the message text loses the media links its boxes stand for", () => {
  const pairs = mediaPairs(attachments);
  const owner = "ab".repeat(32);
  const npub = nip19.npubEncode(owner);
  expect(
    bodyText(
      `nostr:${npub}\n![6da4.jpg](<${media}>)\n[6da4.json](<${json}>)\n[keep](https://x.test/)`,
      pairs,
      (pubkey) => (pubkey === owner ? "Owner" : undefined),
    ),
  ).toBe("@Owner\n\n[keep](https://x.test/)");
});

test("a mention link stays for the host to draw as a chip", () => {
  const npub = nip19.npubEncode("ab".repeat(32));
  expect(
    bodyText(
      `[@Owner](nostr:${npub})\n![6da4.jpg](<${media}>)`,
      mediaPairs(attachments),
      () => "Other",
    ),
  ).toBe(`[@Owner](nostr:${npub})`);
});

test("a request made again mentions the agent once", () => {
  expect(withoutMentions("@mage @Mage a red fox", ["mage"])).toBe("a red fox");
  expect(withoutMentions("@mages a red fox", ["mage"])).toBe(
    "@mages a red fox",
  );
});

test("the public link shows until the sidecar's expiry", () => {
  const now = Date.parse("2026-11-30T12:00:00Z");
  const link = "https://cdn.example/fox.png";
  // mage: 30 days.
  expect(
    publicLink({ result_url: link, expires_at: "2026-12-30T12:00:00Z" }, now)
      ?.href,
  ).toBe(link);
  // imagine: minutes, so gone soon after.
  const minutes = { result_url: link, expires_at: "2026-11-30T12:05:00Z" };
  expect(publicLink(minutes, now)?.href).toBe(link);
  expect(publicLink(minutes, now + 6 * 60_000)).toBe(null);
  expect(publicLink({ result_url: "javascript:alert(1)" }, now)).toBe(null);
});
