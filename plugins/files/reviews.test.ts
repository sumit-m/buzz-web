import { expect, it } from "vitest";
import { previewLinks } from "../../src/features/messages/preview-links";
import { announcedReview, mergedMessage, openedMessage } from "./reviews";

const place = { owner: "a".repeat(64), dtag: "notes", id: "b".repeat(64) };
const link = `buzz://pr?id=${place.id}&owner=${place.owner}&d=${place.dtag}`;

it("draws a review's announcements, or its link alone, as the review", () => {
  const merged = mergedMessage('Say "hello"', "main", place);
  expect(merged).toBe(`Merged "Say "hello"" into main\n${link}`);
  expect(announcedReview(merged)).toEqual(place);
  const opened = openedMessage('Say "hello"', place);
  expect(opened).toBe(`Opened "Say "hello"" for review\n${link}`);
  expect(announcedReview(opened)).toEqual(place);
  expect(announcedReview(link)).toEqual(place);
});

it("leaves a sentence with a review's link as written, with a card", () => {
  const sentence = `Please look at ${link} before Friday`;
  expect(announcedReview(sentence)).toBeUndefined();
  expect(previewLinks(sentence)).toEqual([link]);
  expect(announcedReview(link.replace("//pr", "//issue"))).toBeUndefined();
});
