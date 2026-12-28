import { expect, it } from "vitest";
import { previewLinks } from "../../src/features/messages/preview-links";
import { linkedIn, linkRoute } from "./FilesLink";
import { filesLink } from "./page";
import { mergedMessage, onlyLink, openedMessage } from "./reviews";

const owner = "a".repeat(64);
const id = "b".repeat(64);
const commit = "0948ba4789ec2ebf77575116f3a3ad4f606801b6";
const place = { owner, dtag: "notes", id };
const review = `buzz://pr?id=${id}&owner=${owner}&d=notes`;
const leadsTo = (url: string) => {
  const route = linkRoute(url);
  return route && linkedIn(route);
};

it("draws a review's announcements, or a link alone, as what they are about", () => {
  const merged = mergedMessage('Say "hello"', "main", place);
  expect(merged).toBe(`Merged "Say "hello"" into main\n${review}`);
  expect(onlyLink(merged)).toBe(review);
  const opened = openedMessage('Say "hello"', place);
  expect(opened).toBe(`Opened "Say "hello"" for review\n${review}`);
  expect(onlyLink(opened)).toBe(review);
  expect(onlyLink(`${review}\n`)).toBe(review);
});

it("leaves a sentence as written, with a card for each kind of link", () => {
  const links = [
    review,
    `buzz://issue?id=${id}&owner=${owner}&d=notes`,
    `buzz://repo?owner=${owner}&d=notes&tab=commits&commit=${commit}`,
    `buzz://repo?owner=${owner}&d=notes`,
    filesLink({ folder: "art" }),
  ];
  for (const link of links) {
    const sentence = `Please look at ${link} before Friday`;
    expect(onlyLink(sentence)).toBeUndefined();
    expect(previewLinks(sentence)).toEqual([link]);
  }
});

it("tells what a copied link leads to; one file has its own card", () => {
  const repository = { owner, dtag: "notes" };
  const copied = (route: Parameters<typeof filesLink>[0]) =>
    leadsTo(filesLink(route));
  expect(copied({ ...repository, tab: "review", item: id })).toEqual({
    kind: "review",
    ...place,
  });
  expect(copied({ ...repository, tab: "tasks", item: id })).toEqual({
    kind: "task",
    ...place,
  });
  expect(copied({ ...repository, tab: "commits", commit })).toEqual({
    kind: "commit",
    ...repository,
    commit,
  });
  expect(copied(repository)).toEqual({ kind: "repository", ...repository });
  expect(copied({ ...repository, path: "src/" })).toEqual({
    kind: "directory",
    ...repository,
    path: "src/",
  });
  expect(copied({ folder: "art" })).toEqual({ kind: "folder", folder: "art" });
  expect(copied({ folder: "art", path: "may/" })).toEqual({
    kind: "directory",
    folder: "art",
    path: "may/",
  });
  expect(copied({ ...repository, path: "src/main.ts" })).toBeUndefined();
  expect(copied({ folder: "art", file: "fox.jpg" })).toBeUndefined();
  expect(copied({ folder: "art", archive: "old.zip" })).toBeUndefined();
});
