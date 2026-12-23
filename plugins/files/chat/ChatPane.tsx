/**
 * A repository's or a Folder's chat with an agent, beside the page, as 0.X's
 * project agent panel: the conversation and the host's composer, with Close
 * over its top corner. The conversation is one thread in the bound channel,
 * shown alone, so it reads as a DM; it continues until Clear
 * conversation. The agent is whoever the question mentions, as in a channel.
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComposerToolProps } from "../../../src/features/conversation/contracts";
import type { Conversation } from "../../../src/features/conversation/service";
import type { ChannelMessage } from "../../../src/features/relay/contracts";
import type { RelaySession } from "../../../src/features/relay/session";
import {
  ChatCircleIcon,
  EyeIcon,
  TrashIcon,
  XIcon,
} from "../../../src/shared/design-system/icons/index";
import { EmptyState } from "../../../src/shared/design-system/ui/EmptyState";
import { IconButton } from "../../../src/shared/design-system/ui/IconButton";
import {
  PopoverPopup,
  PopoverRoot,
  PopoverTrigger,
} from "../../../src/shared/design-system/ui/Popover";
import { communityOrigin } from "../../../web/app/community";
import { LoadingSpinner } from "../../shared/LoadingSpinner";
import styles from "../Files.module.css";
import {
  type ChatPointer,
  pointerKey,
  readPointer,
  restorable,
  writePointer,
} from "./pointer";
import { setOpenChat } from "./source";
import type { ChatSubject } from "./view";

const OPENER_TRIES = 20;
const OPENER_WAIT_MS = 500;

type Pane = Readonly<{
  channelId: string;
  openerId: string | null;
  subject: ChatSubject;
  clear(): void;
}>;

const PaneContext = createContext<Pane | null>(null);

/** In the chat's composers only: what goes with the next message, and Clear
 * conversation once there is one. It also empties the first-question box as
 * it opens. */
export function ChatTools({
  channelId,
  threadRootId,
  clearText,
}: ComposerToolProps) {
  const pane = useContext(PaneContext);
  const mine =
    pane !== null &&
    pane.channelId === channelId &&
    (threadRootId ?? null) === pane.openerId;
  // The first-question box is the channel's own top-level draft, so it opens
  // holding whatever was left unsent there. It starts empty instead, which
  // also empties that draft in the channel. Tried again while the draft can't
  // be edited yet.
  const opening = mine && pane.openerId === null;
  const cleared = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!opening || cleared.current) return;
    cleared.current = clearText?.() ?? true;
  });
  if (!mine) return null;
  return (
    <>
      <PopoverRoot>
        <PopoverTrigger
          render={
            <IconButton
              variant="ghost"
              size="sm"
              ref={trigger}
              aria-label="Preview message context"
              title="Preview message context"
              icon={<EyeIcon size={16} aria-hidden="true" />}
            />
          }
        />
        <PopoverPopup
          side="top"
          sideOffset={10}
          anchor={() => trigger.current?.closest("form") ?? trigger.current}
          style={{
            width: "var(--anchor-width)",
            boxShadow: "var(--shadow-panel)",
          }}
        >
          <p className={`text-caption ${styles.chatPreviewHeading}`}>
            Sent with your next message
          </p>
          <dl className={styles.chatPreview}>
            {pane.subject.preview.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </PopoverPopup>
      </PopoverRoot>
      {pane.openerId ? (
        <IconButton
          variant="ghost"
          size="sm"
          aria-label="Clear conversation"
          title="Clear conversation"
          onClick={pane.clear}
          icon={<TrashIcon size={16} aria-hidden="true" />}
        />
      ) : null}
    </>
  );
}

type Seed = Pick<ChannelMessage, "id" | "mentions">;

/**
 * The pane's own reading of its thread, for two things the host's thread
 * view doesn't hand out. `lost`: the first question is gone (deleted, the
 * channel cleared), which leaves a thread with no composer and so no Clear
 * conversation; it shows beside Close then. The pointer stays, since the read
 * may only have failed. `seed`: the member's latest message there, whose
 * agents a reply box of the pane's own starts addressed to, as the host's
 * does.
 */
function useChatThread(
  session: RelaySession,
  channelId: string,
  openerId: string | null,
) {
  const [state, setState] = useState<{ lost: boolean; seed?: Seed }>({
    lost: false,
  });
  useEffect(() => {
    setState({ lost: false });
    if (!openerId) return;
    let live = true;
    let read = false;
    const view = session.thread(channelId, openerId);
    const follow = () => {
      if (!live) return;
      const { root, replies } = view.snapshot();
      const own = (root ? [root, ...replies] : replies)
        .filter((row) => row.authorId === session.viewer)
        .at(-1);
      setState({
        lost: read && !root,
        ...(own ? { seed: { id: own.id, mentions: own.mentions } } : {}),
      });
    };
    const stop = view.subscribe(follow);
    void view
      .refresh()
      .catch(() => {})
      .then(() => {
        read = true;
        follow();
      });
    return () => {
      live = false;
      stop();
      view.dispose();
    };
  }, [session, channelId, openerId]);
  return state;
}

export function ChatPane({
  channelId,
  channelName,
  conversation,
  empty,
  onClose,
  session,
  solo,
  subject,
}: {
  channelId: string;
  channelName: string;
  conversation: Conversation;
  /** What it says before the first question. */
  empty: string;
  onClose(): void;
  session: RelaySession;
  /** The channel is a Solo chat, where the host's thread has no reply box. */
  solo: boolean;
  subject: ChatSubject;
}) {
  const key = pointerKey(communityOrigin(), session.viewer ?? "", subject.id);
  const [pointer, setPointer] = useState<ChatPointer | null>(() =>
    restorable(readPointer(key), channelId),
  );
  const save = (next: ChatPointer | null) => {
    writePointer(key, next);
    setPointer(next);
  };
  const openerId = pointer?.openerId ?? null;
  // The composer reports a question's id as it goes out; a thread opened
  // before the relay has it finds nothing and doesn't look again.
  const [sending, setSending] = useState<string>();
  const start = (id: string) => {
    setSending(id);
    save({ channelId, openerId: id });
  };
  useEffect(() => {
    if (!sending) return;
    let live = true;
    const view = session.thread(channelId, sending);
    void (async () => {
      for (let tries = 0; live && tries < OPENER_TRIES; tries++) {
        await view.refresh().catch(() => {});
        if (view.snapshot().root) break;
        await new Promise((done) => setTimeout(done, OPENER_WAIT_MS));
      }
      if (live) setSending(undefined);
    })();
    return () => {
      live = false;
      view.dispose();
    };
  }, [session, channelId, sending]);
  const started = useRef(start);
  started.current = start;

  // The first question is the chat's only while its composer is where the
  // member last was.
  const composer = useRef<HTMLDivElement>(null);
  const asking = useRef(false);
  useEffect(() => {
    const track = (event: Event) => {
      asking.current =
        event.target instanceof Node &&
        composer.current?.contains(event.target) === true;
    };
    document.addEventListener("pointerdown", track, true);
    document.addEventListener("keydown", track, true);
    return () => {
      document.removeEventListener("pointerdown", track, true);
      document.removeEventListener("keydown", track, true);
    };
  }, []);

  useEffect(() => {
    setOpenChat({
      channelId,
      openerId,
      tags: subject.tags,
      asking: () => asking.current,
      started: (id) => started.current(id),
    });
  }, [channelId, openerId, subject]);
  useEffect(() => () => setOpenChat(null), []);

  const pane = useMemo<Pane>(
    () => ({
      channelId,
      openerId,
      subject,
      clear: () => {
        writePointer(key, null);
        setPointer(null);
      },
    }),
    [channelId, openerId, subject, key],
  );
  const { lost, seed } = useChatThread(
    session,
    channelId,
    sending ? null : openerId,
  );
  const { Composer, Thread } = conversation.ui;
  return (
    <PaneContext.Provider value={pane}>
      <aside
        aria-label="Agent chat"
        className={styles.chatPane}
        data-testid="repo-chat"
      >
        <div className={styles.chatControls}>
          {lost ? (
            <IconButton
              variant="ghost"
              size="sm"
              aria-label="Clear conversation"
              title="Clear conversation"
              onClick={pane.clear}
              icon={<TrashIcon size={16} aria-hidden="true" />}
            />
          ) : null}
          <IconButton
            variant="ghost"
            size="sm"
            aria-label="Close agent chat"
            title="Close agent chat"
            onClick={onClose}
            icon={<XIcon size={16} aria-hidden="true" />}
          />
        </div>
        {sending ? (
          <div className={styles.chatEmpty} role="status">
            <LoadingSpinner />
          </div>
        ) : openerId ? (
          <div className={styles.chatThread}>
            <Thread
              channelId={channelId}
              channelName={channelName}
              messageId={openerId}
              scope={session.scope}
              session={session}
            />
            {solo && !lost ? (
              // A Solo chat shows its threads and continues none ("Solo
              // agents answer at top level"); the chat is a thread there
              // too, so the pane brings the reply box.
              <div className={styles.chatComposer}>
                <Composer
                  channelId={channelId}
                  channelName={channelName}
                  placeholder="Reply in thread"
                  requireMention
                  scope={session.scope}
                  session={session}
                  threadRootId={openerId}
                  threadSeed={seed}
                />
              </div>
            ) : null}
          </div>
        ) : (
          <>
            <div className={styles.chatEmpty} role="status">
              <EmptyState
                frame="none"
                icon={<ChatCircleIcon size={24} />}
                title={empty}
                description="Start a conversation with an agent."
              />
            </div>
            <div className={styles.chatComposer} ref={composer}>
              <Composer
                channelId={channelId}
                channelName={channelName}
                onSend={start}
                placeholder="Message an agent with @"
                requireMention
                scope={session.scope}
                session={session}
              />
            </div>
          </>
        )}
      </aside>
    </PaneContext.Provider>
  );
}
