// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import {
  foldersOf,
  markedTerms,
  marksIn,
  namesFound,
  useSearch,
} from "./search";

afterEach(() => vi.unstubAllGlobals());
const files = (...paths: string[]) =>
  paths.map((path) => ({ path, hash: path, size: 1 }));

test("files are found by the words in their path, a picture's details by the picture", () => {
  const all = files(
    "docs/my-fox.md",
    "fox/readme.md",
    "art/fox.png",
    "art/fox.json",
    "art/red/Fox den.md",
  );
  const found = (query: string) =>
    namesFound(all, query).map(({ path }) => path);
  expect(found("fox")).toEqual([
    "art/fox.png",
    "art/red/Fox den.md",
    "docs/my-fox.md",
  ]);
  expect(found("ART den")).toEqual(["art/red/Fox den.md"]);
  expect(found("f")).toEqual([]);
  expect(foldersOf(found("fox"))).toEqual(["art/", "art/red/", "docs/"]);
});

test("the query is marked as typed where the file has it, else each word", () => {
  const line = (text: string) => ({ at: 1, text });
  expect(markedTerms("Opening  hours", [line("our opening hours")])).toEqual([
    "opening hours",
  ]);
  const words = markedTerms("opening hours", [line("hours of opening")]);
  expect(marksIn("Hours of opening", words)).toEqual([
    [0, 5],
    [9, 16],
  ]);
  expect(marksIn("a.b* aXb", ["a.b*"])).toEqual([[0, 4]]);
});

test("results are narrowed on the page, and their lines read as they come on show", async () => {
  const asked: URLSearchParams[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const { pathname, searchParams } = new URL(url, "https://x.example");
    asked.push(searchParams);
    const paths = searchParams.getAll("path");
    const lines = (all: string[]) =>
      Object.fromEntries(
        all.map((path) => [path, [{ at: 1, text: "bread", hit: true }]]),
      );
    return Response.json(
      pathname.endsWith("/lines")
        ? { lines: lines(paths) }
        : {
            found: [
              { path: "a.md", count: 1 },
              { path: "docs/b.html", count: 4 },
            ],
            more: false,
            lines: lines(["a.md"]),
          },
    );
  });
  const { result, rerender } = renderHook(
    ({ commit }) =>
      useSearch(
        { owner: "a".repeat(64), dtag: "site" },
        { active: true, commit, files: NONE },
      ),
    { initialProps: { commit: "1" } },
  );
  act(() => result.current.setText("bread"));
  const shown = () => result.current.shown.map(({ path }) => path);
  await waitFor(() => expect(shown()).toEqual(["a.md", "docs/b.html"]));
  // The second one's lines did not come with the answer.
  await waitFor(() => expect(result.current.lines["docs/b.html"]).toBeTruthy());
  expect(asked.at(-1)?.getAll("path")).toEqual(["docs/b.html"]);

  act(() => result.current.setKind("code"));
  expect(shown()).toEqual(["docs/b.html"]);
  act(() => result.current.setFolder("other/"));
  expect(shown()).toEqual([]);
  act(() => result.current.setFolder("docs/"));
  expect(shown()).toEqual(["docs/b.html"]);

  rerender({ commit: "2" });
  await waitFor(() => expect(asked.at(-1)?.get("commit")).toBe("2"));
});
const NONE = files();
