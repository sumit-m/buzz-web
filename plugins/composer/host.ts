/**
 * The 1.x internals this plugin relies on, kept in one place because the
 * plugin API has no contract for them (expect breakage on upstream updates):
 * - the composer's attachment draft, to follow the attached images and
 *   videos as 0.X's panel did;
 * - extra tags on an outgoing message, through the web host's hook
 *   (`web/app/outgoing-tags.ts`).
 */
import { useEffect } from "react";
import type { ComposerSession } from "../../src/features/messages/composer-session";
import {
  attachmentDraft,
  type DraftAttachment,
  subscribeAttachmentDraftCounts,
} from "../../src/features/messages/attachment-draft";
import { threadDraftKey } from "../../src/features/messages/reply-target";
import type { UploadedAttachment } from "../../src/features/relay/attachments";
import { withOutgoingTags } from "../../web/app/outgoing-tags";
import { type DraftImage, type DraftMedia, NO_MEDIA } from "./drafts";

export { withOutgoingTags };

/** The key the host's composer keeps its files under (`MessageComposer`). */
function attachmentKey(
  scope: string,
  channelId: string,
  threadRootId?: string,
) {
  const draft = threadRootId
    ? threadDraftKey(channelId, threadRootId)
    : `draft:${channelId}`;
  return `${scope}:${draft}`;
}

/** Puts files already on the relay into one composer's draft. */
export function attachUploaded(
  session: ComposerSession,
  scope: string,
  channelId: string,
  threadRootId: string | undefined,
  files: readonly UploadedAttachment[],
) {
  const store = attachmentDraft(
    session,
    attachmentKey(scope, channelId, threadRootId),
    channelId,
  );
  for (const file of files) store.addUploaded(file);
}

/** Removes every file from one composer's draft. */
export function detachAll(
  session: ComposerSession,
  scope: string,
  channelId: string,
  threadRootId: string | undefined,
) {
  attachmentDraft(
    session,
    attachmentKey(scope, channelId, threadRootId),
    channelId,
  ).clear();
}

const durations = new Map<File, number | null>();
/** Attached videos' lengths in seconds, by uploaded URL: the send gate sees
 * only the uploaded attachments, after the composer has let go of its files. */
export const videoLengths = new Map<string, number>();

function videoDuration(file: File, done: () => void): number | null {
  if (durations.has(file)) return durations.get(file) ?? null;
  durations.set(file, null);
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "metadata";
  const finish = (seconds: number | null) => {
    URL.revokeObjectURL(url);
    durations.set(file, seconds);
    done();
  };
  video.onloadedmetadata = () =>
    finish(Number.isFinite(video.duration) ? video.duration : null);
  video.onerror = () => finish(null);
  video.src = url;
  return null;
}

/**
 * Follows the files attached to one composer: images in order (with a local
 * thumbnail) and videos with their length. Calls `onChange` with each new
 * summary while mounted.
 */
export function useDraftMedia(
  session: ComposerSession,
  scope: string,
  channelId: string,
  threadRootId: string | undefined,
  onChange: (media: DraftMedia) => void,
) {
  useEffect(() => {
    const key = attachmentKey(scope, channelId, threadRootId);
    // The composer made this store before mounting its tools.
    const store = attachmentDraft(session, key, channelId);
    const thumbs = new Map<File, string>();
    let last = "";
    const read = () => {
      const items = store
        .snapshot()
        .filter((item: DraftAttachment) => item.status !== "error");
      for (const [file, url] of thumbs)
        if (!items.some((item) => item.file === file)) {
          URL.revokeObjectURL(url);
          thumbs.delete(file);
        }
      const images: DraftImage[] = [];
      const lengths: number[] = [];
      let videos = 0;
      for (const item of items) {
        const type = item.uploaded?.type ?? item.file.type;
        if (type.startsWith("image/")) {
          // A file attached from the relay (Edit) has no local bytes.
          let thumb =
            item.file.size === 0 && item.uploaded
              ? session.media(item.uploaded.url, "small", channelId)
              : thumbs.get(item.file);
          if (!thumb) {
            thumb = URL.createObjectURL(item.file);
            thumbs.set(item.file, thumb);
          }
          images.push({ id: item.id, thumb });
        } else if (type.startsWith("video/")) {
          videos++;
          const seconds = videoDuration(item.file, read);
          if (seconds === null) continue;
          lengths.push(seconds);
          if (item.uploaded) videoLengths.set(item.uploaded.url, seconds);
        }
      }
      const media: DraftMedia =
        images.length || videos
          ? {
              images,
              videos,
              shortestVideo: lengths.length ? Math.min(...lengths) : null,
            }
          : NO_MEDIA;
      const signature = JSON.stringify(media);
      if (signature === last) return;
      last = signature;
      onChange(media);
    };
    const stopItems = store.subscribe(read);
    const stopCounts = subscribeAttachmentDraftCounts(session, read);
    read();
    return () => {
      stopItems();
      stopCounts();
      for (const url of thumbs.values()) URL.revokeObjectURL(url);
      onChange(NO_MEDIA);
    };
  }, [session, scope, channelId, threadRootId, onChange]);
}
