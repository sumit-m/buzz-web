import { expect, test } from "vitest";
import { signedMessageTokenTags } from "./message-tokens";
import {
  addOutgoingTagSource,
  offerSourcedTags,
  publishHeld,
  withOutgoingTags,
} from "./outgoing-tags";

test("only the first message built inside withOutgoingTags carries its tags", () => {
  const tag = ["buzz-composer", "mage", '{"v":1}'];
  const built = withOutgoingTags([tag], () => [
    signedMessageTokenTags(),
    signedMessageTokenTags(),
  ]);
  expect(built).toEqual([[tag], []]);
  expect(signedMessageTokenTags()).toEqual([]);
});

test("a source's tags ride a message whichever way it goes out", async () => {
  const message = {
    channelId: "c1",
    text: "hi",
    recipients: [],
    references: [],
    attachments: [],
    picks: {},
  };
  const published: string[] = [];
  const stop = addOutgoingTagSource({
    tags: (sent) => (sent.channelId === "c1" ? [["buzz-repo-chat", "r"]] : []),
    published: (_, id) => published.push(id),
  });
  // The host publishes in the gate's own tick.
  offerSourcedTags(message);
  expect(signedMessageTokenTags()).toEqual([["buzz-repo-chat", "r"]]);
  // A later gate kept it: the offer doesn't leak into the next message.
  offerSourcedTags(message);
  await Promise.resolve();
  expect(signedMessageTokenTags()).toEqual([]);
  // A gate that kept it publishes with its own tags and the source's.
  const id = await publishHeld([["buzz-composer", "mage", "{}"]], message, () =>
    Promise.resolve(JSON.stringify(signedMessageTokenTags())),
  );
  expect(JSON.parse(id)).toEqual([
    ["buzz-composer", "mage", "{}"],
    ["buzz-repo-chat", "r"],
  ]);
  expect(published).toEqual([id]);
  stop();
  offerSourcedTags({ ...message });
  expect(signedMessageTokenTags()).toEqual([]);
});
