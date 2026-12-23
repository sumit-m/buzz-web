/**
 * The chat button and the pane beside a page, the same for a repository and
 * a Folder: the host's split, whether the pane is open (remembered), and no
 * chat where the bound channel is a DM, since neither is reached from one.
 */
import { useState } from "react";
import type { Conversation } from "../../../src/features/conversation/service";
import type { Panels } from "../../../src/features/panels/service";
import type { RelaySession } from "../../../src/features/relay/session";
import { ChatCircleIcon } from "../../../src/shared/design-system/icons/index";
import { IconButton } from "../../../src/shared/design-system/ui/IconButton";
import styles from "../Files.module.css";
import { ChatPane } from "./ChatPane";
import type { ChatSubject } from "./view";

/** What the chat needs from the host. */
export type ChatHost = Readonly<{
  conversation: Conversation;
  useSplit: Panels["ui"]["useSplit"];
}>;

const OPEN_KEY = "buzz-web.files.chat.open";
const readOpen = () => {
  try {
    return localStorage.getItem(OPEN_KEY) === "1";
  } catch {
    return false;
  }
};
const writeOpen = (open: boolean) => {
  try {
    if (open) localStorage.setItem(OPEN_KEY, "1");
    else localStorage.removeItem(OPEN_KEY);
  } catch {
    // The pane still opens for this visit.
  }
};

/** `ref` and `chatting` go on the page's split container (`repoSplit`, with
 * `data-chat`), `toggle` at the end of its header, `side` after its content. */
export function useChatSide({
  chat,
  channelId,
  channelName,
  empty,
  session,
  subject,
}: {
  chat: ChatHost;
  /** The bound channel, when there is one and it is known. */
  channelId: string | null | undefined;
  channelName: string;
  /** What the pane says before the first question. */
  empty: string;
  session: RelaySession;
  subject: ChatSubject;
}) {
  const split = chat.useSplit(session.scope, "buzz-web.files.chat", 416, 320);
  const [open, setOpen] = useState(readOpen);
  const show = (shown: boolean) => {
    writeOpen(shown);
    setOpen(shown);
  };
  const type = channelId
    ? session.channels.get?.(channelId)?.channelType
    : undefined;
  const can = !!channelId && type !== "dm";
  const chatting = open && can;
  return {
    ref: split.ref,
    chatting,
    toggle: can ? (
      <span className={styles.chatToggle}>
        <IconButton
          aria-label="Agent chat"
          aria-pressed={chatting}
          icon={<ChatCircleIcon size={16} aria-hidden="true" />}
          onClick={() => show(!open)}
          size="sm"
          title="Agent chat"
          variant="ghost"
        />
      </span>
    ) : null,
    side:
      chatting && channelId ? (
        <div className={styles.chatSide}>
          {split.handle}
          <ChatPane
            channelId={channelId}
            channelName={channelName}
            conversation={chat.conversation}
            empty={empty}
            // One Folder's or repository's chat never shows as another's.
            key={subject.id}
            onClose={() => show(false)}
            session={session}
            solo={type === "solo"}
            subject={subject}
          />
        </div>
      ) : null,
  };
}
