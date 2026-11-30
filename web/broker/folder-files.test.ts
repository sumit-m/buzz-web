// Folder requests sent together (a page of thumbnails) must share a token:
// the relay takes each signed event once.
import { generateSecretKey } from "nostr-tools";
import { afterEach, expect, it, vi } from "vitest";
import { FOLDER_ROUTES, folderFiles, forgetFolderTokens } from "./folder-files";

const context = {
  community: {
    origin: "https://community.example",
    socket: "wss://community.example",
  },
  key: generateSecretKey(),
};
const get = (route: string) =>
  folderFiles(context, {
    method: "GET",
    url: `${FOLDER_ROUTES}${route}`,
    headers: {},
    body: null,
  });

afterEach(() => {
  forgetFolderTokens();
  vi.unstubAllGlobals();
});

it("shares one token among requests sent together, and re-signs once when it's refused", async () => {
  const seen: string[] = [];
  const refused = new Set<string>();
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const token = new Headers(init.headers).get("authorization") ?? "";
    seen.push(token);
    if (refused.has(token)) return new Response("{}", { status: 401 });
    return new Response("{}", { status: 200 });
  });

  const paths = [
    "list?folder=a&path=",
    "blob?folder=a&path=1.png",
    "blob?folder=a&path=2.png",
  ];
  const first = await Promise.all(paths.map(get));
  expect(first.map((r) => r.status)).toEqual([200, 200, 200]);
  expect(new Set(seen).size).toBe(1);

  // The folder server restarted and the relay won't take that token again.
  refused.add(seen[0] ?? "");
  seen.length = 0;
  const second = await Promise.all(paths.map(get));
  expect(second.map((r) => r.status)).toEqual([200, 200, 200]);
  expect(new Set(seen).size).toBe(2);
});
