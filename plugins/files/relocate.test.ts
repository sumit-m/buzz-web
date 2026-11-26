// Ported from 0.X's `generatedImage.test.mjs` (repositories are now keyed by
// owner and name, not a project id).
import { expect, test } from "vitest";
import {
  candidateRepositories,
  findRepository,
  locationFromMatches,
  parseRepoValue,
  planRelocation,
  type Repository,
  repoValueFor,
  sourceRepoPath,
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

test("candidates: viewed repository, saved one, then the channel's", () => {
  const all = [site, art, other];
  expect(
    candidateRepositories(all, {
      channelId: "c1",
      current: null,
      originRepo: "ef/other",
    }).map((r) => r.dtag),
  ).toEqual(["other", "site", "art"]);
  expect(
    candidateRepositories(all, {
      channelId: null,
      current: art,
      originRepo: "cd/art",
    }).map((r) => r.dtag),
  ).toEqual(["art"]);
});

test("locationFromMatches prefers the viewed copy and finds the sidecar", () => {
  const paths = ["old/h1.jpg", "new/h1.jpg", "new/h1.json"];
  expect(locationFromMatches(site, paths, "h1.jpg", "new/h1.jpg")).toEqual(
    at(site, "new/h1.jpg", "new/h1.json"),
  );
  expect(locationFromMatches(site, paths, "h1.jpg")?.sidecarPath).toBe(null);
  expect(locationFromMatches(site, ["h1.json"], "h1.jpg")).toBe(null);
});

test("planRelocation: rename in one repository, copy and remove across", () => {
  const moved = planRelocation({
    attachments: null,
    folder: "art/",
    imageName: "h1.jpg",
    location: at(site, "assets/h1.jpg", "assets/h1.json"),
    target: site,
  });
  expect(moved?.commits[0]?.renames).toEqual([
    { from: "assets/h1.jpg", to: "art/h1.jpg" },
    { from: "assets/h1.json", to: "art/h1.json" },
  ]);
  expect(moved?.commits[0]?.message).toBe("Move h1.jpg to art/");
  expect(moved?.destination).toEqual({
    repository: site,
    imagePath: "art/h1.jpg",
  });

  const sha = "a".repeat(64);
  const across = planRelocation({
    attachments: null,
    folder: "",
    imageName: "h1.jpg",
    location: at(site, "assets/h1.jpg"),
    sources: [{ url: "https://r/m/a", x: sha, m: "image/png" }],
    target: art,
  });
  expect(across?.commits).toHaveLength(2);
  expect(across?.commits[0]?.repository).toBe(art);
  expect(across?.commits[0]?.adds).toEqual([
    { path: "h1.jpg", from: { repository: site, path: "assets/h1.jpg" } },
    {
      path: `.sources/${sha}.png`,
      from: { repository: site, path: `.sources/${sha}.png` },
      optional: true,
    },
  ]);
  expect(across?.commits[1]?.deletes).toEqual(["assets/h1.jpg"]);
  expect(across?.commits[1]?.message).toBe("Move h1.jpg to art: /");

  expect(
    planRelocation({
      attachments: null,
      folder: "assets/",
      imageName: "h1.jpg",
      location: at(site, "assets/h1.jpg"),
      target: site,
    }),
  ).toBe(null);
});

test("planRelocation copies a chat file's uploads when it isn't saved", () => {
  const copied = planRelocation({
    attachments: {
      imageUrl: "https://r/media/i.jpg",
      sidecarUrl: "https://r/media/s.json",
    },
    folder: "art/",
    imageName: "h1.jpg",
    location: null,
    target: art,
  });
  expect(copied?.commits[0]?.adds).toEqual([
    { path: "art/h1.jpg", url: "https://r/media/i.jpg" },
    { path: "art/h1.json", url: "https://r/media/s.json" },
  ]);
  expect(
    planRelocation({
      attachments: null,
      folder: "art/",
      imageName: "h1.jpg",
      location: null,
      target: art,
    }),
  ).toBe(null);
});

test("a source's repository path", () => {
  const sha = "B".repeat(64);
  expect(sourceRepoPath({ url: "u", x: sha, m: "video/mp4" })).toBe(
    `.sources/${"b".repeat(64)}.mp4`,
  );
  expect(sourceRepoPath({ url: "u", x: sha })).toBe(
    `.sources/${"b".repeat(64)}.jpg`,
  );
  expect(sourceRepoPath({ url: "u", path: ".sources/x.png" })).toBe(
    ".sources/x.png",
  );
  expect(sourceRepoPath({ url: "u", x: "short" })).toBe(null);
});
