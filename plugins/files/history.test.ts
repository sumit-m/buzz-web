// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useHistory } from "./history";

const repository = { owner: "a".repeat(64), dtag: "site" };
afterEach(() => vi.unstubAllGlobals());

/** A branch of numbered commits, newest first, served two at a time. */
function server(newest: number) {
  const branch = { newest };
  vi.stubGlobal("fetch", async (url: string) => {
    const query = new URL(url, "https://x.example").searchParams;
    const skip = Number(query.get("skip") ?? 0);
    const all = Array.from({ length: branch.newest }, (_, n) => ({
      hash: String(branch.newest - n),
      author: "Asha",
      date: 0,
      subject: query.get("path"),
    }));
    return Response.json({
      head: String(branch.newest),
      commits: all.slice(skip, skip + 2),
      more: all.length > skip + 2,
    });
  });
  return branch;
}

const shown = (history: ReturnType<typeof useHistory>) =>
  history.commits.map((commit) => commit.hash).join();

test("a file's history grows by pages, and starts over when a push came between", async () => {
  const branch = server(5);
  const { result, rerender } = renderHook(
    ({ head, path }) => useHistory(repository, { head, path, ref: undefined }),
    { initialProps: { head: "5", path: "a.md" } },
  );
  await waitFor(() => expect(shown(result.current)).toBe("5,4"));
  act(() => result.current.older());
  await waitFor(() => expect(shown(result.current)).toBe("5,4,3,2"));

  branch.newest = 6;
  act(() => result.current.older());
  await waitFor(() => expect(shown(result.current)).toBe("6,5"));

  rerender({ head: "6", path: "b.md" });
  expect(result.current.commits).toEqual([]);
  await waitFor(() => expect(result.current.commits[0]?.subject).toBe("b.md"));
});

test("older commits follow the ones already listed, and never leave a gap", async () => {
  const branch = server(6);
  const known = (...hashes: string[]) =>
    hashes.map((hash) => ({ hash, author: "", date: 0, subject: "" }));
  const { result, rerender } = renderHook(
    ({ head, listed }) =>
      useHistory(repository, { head, known: listed, path: "", ref: undefined }),
    { initialProps: { head: "6", listed: known("6", "5") } },
  );
  expect(result.current.more).toBe(true);
  act(() => result.current.older());
  await waitFor(() => expect(shown(result.current)).toBe("6,5,4,3"));

  branch.newest = 7;
  rerender({ head: "7", listed: known("7", "6") });
  expect(shown(result.current)).toBe("7,6");
  act(() => result.current.older());
  await waitFor(() => expect(shown(result.current)).toBe("7,6,5,4"));
});
