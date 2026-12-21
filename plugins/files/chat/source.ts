/**
 * Which outgoing messages are the open chat's (a repository's or a Folder's), for the tags they
 * carry (`web/app/outgoing-tags.ts`). A reply is the chat's by its thread.
 * The question that opens a chat has no thread yet, and a message says only
 * its channel, so it counts while the chat's own composer was the last thing
 * the member touched.
 */
import type { OutgoingMessage } from "../../../src/features/messages/outgoing-message";
import type { OutgoingTagSource } from "../../../web/app/outgoing-tags";

export type OpenChat = Readonly<{
  channelId: string;
  /** Null until the first question is sent. */
  openerId: string | null;
  /** What the next message says is in view. */
  tags: readonly (readonly string[])[];
  /** Whether the member is in the chat's first-question composer. */
  asking(): boolean;
  started(openerId: string): void;
}>;

let open: OpenChat | null = null;
let awaitingOpener = false;

export function setOpenChat(next: OpenChat | null) {
  open = next;
  if (!next || next.openerId) awaitingOpener = false;
}

const opens = (chat: OpenChat, message: OutgoingMessage) =>
  chat.openerId === null &&
  message.channelId === chat.channelId &&
  !message.threadRootId;

export const chatSource: OutgoingTagSource = {
  tags(message) {
    if (!open || message.channelId !== open.channelId) return [];
    if (message.threadRootId)
      return message.threadRootId === open.openerId ? open.tags : [];
    if (!opens(open, message) || !open.asking()) return [];
    awaitingOpener = true;
    return open.tags;
  },
  published(message, id) {
    if (!open || !awaitingOpener || !opens(open, message)) return;
    awaitingOpener = false;
    open.started(id);
  },
};
