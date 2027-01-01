// Ported from 0.X's `generatedImage.test.mjs` (repositories are now keyed by
// owner and name, not a project id).
import { expect, test } from "vitest";
import {
  candidateRepositories,
  findRepository,
  locationFromMatches,
  parseRepoValue,
  type Repository,
  repoValueFor,
} from "./relocate";

const repo = (
  dtag: string,
  owner = "ab",
  channelId: string | null = null,
): Repository => ({
  dtag,
  owner,
  name: dtag,
  channelId,
});
const site = repo("site", "ab", "c1");
const art = repo("art", "cd", "c1");
const other = repo("other", "ef", "c2");
const at = (
  repository: Repository,
  imagePath: string,
  sidecarPath: string | null = null,
) => ({
  repository,
  imagePath,
  sidecarPath,
});

test("repository values", () => {
  expect(parseRepoValue("ab/site:assets")).toEqual({
    owner: "ab",
    dtag: "site",
    folder: "assets/",
  });
  expect(parseRepoValue("site:/")).toEqual({
    owner: null,
    dtag: "site",
    folder: "",
  });
  expect(parseRepoValue("no-colon")).toBe(null);
  expect(findRepository([site, art], "CD/art")).toBe(art);
  expect(findRepository([site, art], "site")).toBe(site);
  expect(findRepository([site, art], "zz/site")).toBe(null);
  expect(repoValueFor(at(site, "a/h1.jpg"))).toBe("ab/site:a/");
});

test("candidates: the channel's repositories, the saved one first", () => {
  const all = [site, art, other];
  const candidates = (originRepo: string) =>
    candidateRepositories(all, { channelId: "c1", originRepo }).map(
      (r) => r.dtag,
    );
  expect(candidates("CD/art")).toEqual(["art", "site"]);
  // Saved in another channel's repository: not a candidate here.
  expect(candidates("ef/other")).toEqual(["site", "art"]);
});

test("locationFromMatches finds the file and the sidecar beside it", () => {
  expect(
    locationFromMatches(site, ["new/h1.jpg", "new/h1.json"], "h1.jpg"),
  ).toEqual(at(site, "new/h1.jpg", "new/h1.json"));
  expect(locationFromMatches(site, ["old/h1.jpg"], "h1.jpg")?.sidecarPath).toBe(
    null,
  );
  expect(locationFromMatches(site, ["h1.json"], "h1.jpg")).toBe(null);
});
