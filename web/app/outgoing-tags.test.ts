import { expect, test } from "vitest";
import { signedMessageTokenTags } from "./message-tokens";
import { withOutgoingTags } from "./outgoing-tags";

test("only the first message built inside withOutgoingTags carries its tags", () => {
  const tag = ["buzz-composer", "mage", '{"v":1}'];
  const built = withOutgoingTags([tag], () => [
    signedMessageTokenTags(),
    signedMessageTokenTags(),
  ]);
  expect(built).toEqual([[tag], []]);
  expect(signedMessageTokenTags()).toEqual([]);
});
