// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { ComposerSession } from "../../src/features/messages/composer-session";
import type { DraftMedia } from "../shared/generated/drafts";
import { attachUploaded, useDraftMedia } from "./host";

afterEach(() => vi.restoreAllMocks());

/** Videos whose metadata arrives when the test says so. */
function slowVideos() {
  const loaded: (() => void)[] = [];
  const create = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
    if (tag !== "video") return create(tag);
    const video = {
      preload: "",
      duration: 7,
      onloadedmetadata: null as null | (() => void),
      onerror: null as null | (() => void),
      set src(_: string) {
        loaded.push(() => video.onloadedmetadata?.());
      },
    };
    return video as unknown as HTMLVideoElement;
  });
  URL.createObjectURL = () => "blob:video";
  URL.revokeObjectURL = () => {};
  return () => {
    for (const load of loaded.splice(0)) load();
  };
}

test("a composer opened again learns a video's length read for the one before", async () => {
  const load = slowVideos();
  const session = { attachments: {} } as unknown as ComposerSession;
  attachUploaded(session, "scope", "channel", undefined, [
    {
      url: "https://relay.example.org/clip.mp4",
      name: "clip.mp4",
      type: "video/mp4",
    },
  ] as never);

  const closed: DraftMedia[] = [];
  const first = renderHook(() =>
    useDraftMedia(session, "scope", "channel", undefined, (media) =>
      closed.push(media),
    ),
  );
  first.unmount();
  const heardBeforeLoad = closed.length;

  const seen: DraftMedia[] = [];
  renderHook(() =>
    useDraftMedia(session, "scope", "channel", undefined, (media) =>
      seen.push(media),
    ),
  );
  load();
  await new Promise((resolve) => setTimeout(resolve));

  expect(seen.at(-1)?.shortestVideo).toBe(7);
  expect(closed).toHaveLength(heardBeforeLoad);
});
