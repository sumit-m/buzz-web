import { expect, it } from "vitest";
import { parseFilesRoute } from "./Browser";
import { linkedItem, parseFilesLink } from "./FilesLink";
import { commitHref, filesLink } from "./page";

const origin = "https://example.org";
const owner = "a".repeat(64);
const commit = "0948ba4789ec2ebf77575116f3a3ad4f606801b6";
const clone = `${origin}/git/${owner}/notes.git`;

const route = (href: string | null) => {
  if (!href?.startsWith("#buzz=")) return null;
  const address = JSON.parse(decodeURIComponent(href.slice(6)));
  return parseFilesRoute(address.route.params);
};

it("links a commit in this server's repository to Files, and nothing else", () => {
  expect(route(commitHref(clone, commit, origin))).toEqual({
    owner,
    dtag: "notes",
    tab: "commits",
    commit,
  });
  expect(route(commitHref(clone, "0948ba4", origin))).toEqual({
    owner,
    dtag: "notes",
    tab: "commits",
  });
  expect(commitHref(clone, commit, "https://other.example.org")).toBeNull();
  expect(
    commitHref("https://example.org/owner/notes", commit, origin),
  ).toBeNull();
});

it("links to a Folder, a repository and what is in them, by name", () => {
  const opens = (route: Parameters<typeof filesLink>[0], name: string) => {
    const read = parseFilesLink(filesLink(route));
    expect(read).toEqual(route);
    expect(read && linkedItem(read).name).toBe(name);
  };
  opens({ folder: "art" }, "art");
  opens({ folder: "art", path: "drafts/may/" }, "may");
  opens(
    { folder: "art", path: "a & b/", file: "a & b/50% + (final) é.png" },
    "50% + (final) é.png",
  );
  opens({ owner, dtag: "notes" }, "notes");
  opens(
    { owner, dtag: "notes", path: "src/main.ts", ref: "refs/heads/fix/one" },
    "main.ts",
  );
  expect(
    parseFilesLink(filesLink({ folder: "art", path: "../other/" })),
  ).toBeNull();
  expect(parseFilesLink("buzz://plugin?id=other&route.folder=art")).toBeNull();
});
