import { nip19 } from "nostr-tools";
import { expect, test } from "vitest";
import type { Attachment } from "../../src/features/relay/contracts";
import { mediaPairs } from "../shared/generated/sidecar";
import { bodyText } from "./GeneratedMessage";

const media = "https://relay.test/media/aa.jpg";
const json = "https://relay.test/media/bb.bin";
const attachments: Attachment[] = [
  { url: media, kind: "image", mime: "image/jpeg", name: "6da4.jpg" },
  { url: json, kind: "file", name: "6da4.json" },
];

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
