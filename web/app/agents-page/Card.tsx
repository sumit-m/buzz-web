/** One agent of the Agents page, one's own or someone else's. */
import type { ComponentProps, ReactNode } from "react";
import { Hint } from "../../../plugins/shared/Hint";
import { listCard } from "../../../plugins/shared/ListCard";
import { timeAgo } from "../../../plugins/shared/time-ago";
import { AgentPortrait } from "../../../src/bundled/agents/AgentCard";
import { useProfileMessage } from "../../../src/features/profiles/useProfileMessage";
import type { RelaySession } from "../../../src/features/relay/session";
import {
  BestieIcon,
  ChatCircleIcon,
  type DefinedIcon,
} from "../../../src/shared/design-system/icons";
import { IconButton } from "../../../src/shared/design-system/ui/IconButton";
import { AgentAccessChip, AgentOwner, ownerOnly } from "../agent-access";
import { type ListedAgent, mayUse } from "../agent-directory";
import { useAvatarTone } from "../avatar-tone";
import styles from "./Card.module.css";
import { AgentLogo, aboutBesideLogo } from "./logo";

/** What the cards need of the page around them, once it is connected. */
export type CardReader = Readonly<{
  session: RelaySession;
  viewer: string | undefined;
  /** Opens the conversation Message leads to. */
  openLink(link: string): void;
  /** Where it works now, if it does. */
  working: ReadonlyMap<string, string>;
  /** In Unix seconds. */
  lastActive(agent: string): number | undefined;
}>;

type Kind = Readonly<{ title: string; icon?: DefinedIcon | undefined }>;

function Badge({
  corner,
  title,
  icon: Icon,
  celebrate,
  onCelebrated,
}: Kind & {
  corner: "top" | "bottom";
  celebrate?: boolean | undefined;
  onCelebrated?: (() => void) | undefined;
}) {
  return Icon ? (
    <Hint text={title}>
      <span
        className={styles.badge}
        role="img"
        aria-label={title}
        data-corner={corner}
        data-celebrating={celebrate || undefined}
        onAnimationEnd={onCelebrated}
      >
        <Icon size={20} aria-hidden="true" />
      </span>
    </Hint>
  ) : null;
}

function Status({ agent, reader }: { agent: string; reader: CardReader }) {
  const working = reader.working.get(agent);
  const at = reader.lastActive(agent);
  if (working)
    return (
      <Hint text={working}>
        <span className={styles.working}>
          <span className={listCard.cut}>{working}</span>
        </span>
      </Hint>
    );
  return at ? (
    <Hint text={`Last active ${timeAgo(at)}`}>
      <span className={listCard.cut}>{timeAgo(at)}</span>
    </Hint>
  ) : null;
}

export function Card({
  agent,
  community,
  owner,
  listed,
  note,
  type,
  isBestie,
  celebrateBestie,
  onBestieCelebrated,
  archived,
  menu,
  reader,
  error,
  ...props
}: Omit<ComponentProps<"div">, "className" | "children"> & {
  agent: { pubkey: string; name: string; picture?: string | undefined };
  community?: string | undefined;
  owner: string;
  /** Its entry in the server's list; other agents of one's own have none. */
  listed: ListedAgent | undefined;
  /** The line under the name of one that isn't in the list. */
  note?: ReactNode;
  /** Where it runs, as a badge in the lower corner. */
  type?: Kind | undefined;
  isBestie?: boolean | undefined;
  celebrateBestie?: boolean | undefined;
  onBestieCelebrated?: (() => void) | undefined;
  archived?: boolean | undefined;
  menu?: ReactNode;
  reader: CardReader | undefined;
  error?: string | undefined;
}) {
  const viewer = reader?.viewer;
  const tint = useAvatarTone(agent.name);
  const message = useProfileMessage({
    session: reader?.session,
    pubkey: agent.pubkey,
    viewer,
    agent: false,
    enabled:
      !archived && (owner === viewer || (!!listed && mayUse(listed, viewer))),
    onOpened: (link) => reader?.openLink(link),
  });
  const failure = message.error || error;
  const own = owner === viewer;
  const line = listed ? aboutBesideLogo(listed) : note;
  return (
    <div
      {...props}
      className={styles.card}
      data-tint={tint}
      data-archived={archived || undefined}
      data-bestie={isBestie || undefined}
    >
      {listed && <AgentLogo agent={listed} />}
      <div className={styles.content}>
        <span className={styles.portrait} aria-hidden="true">
          <AgentPortrait agent={agent} community={community} />
        </span>
        <div className={styles.text}>
          <span
            className={styles.name}
            data-actions={message.available || menu ? "" : undefined}
          >
            {agent.name}
          </span>
          {line && <span className={styles.line}>{line}</span>}
          <span className={styles.meta}>
            {archived
              ? "Disabled"
              : reader && (
                  <>
                    {listed && <AgentAccessChip agent={listed} {...reader} />}
                    {own ? (
                      <Status agent={agent.pubkey} reader={reader} />
                    ) : (
                      listed &&
                      !ownerOnly(listed) && (
                        <AgentOwner owner={owner} {...reader} />
                      )
                    )}
                  </>
                )}
          </span>
          {failure && (
            <span className={styles.error} role="alert">
              {failure}
            </span>
          )}
        </div>
      </div>
      {isBestie && (
        <Badge
          corner="top"
          title="Bestie"
          icon={BestieIcon}
          celebrate={celebrateBestie}
          onCelebrated={onBestieCelebrated}
        />
      )}
      {type && <Badge corner="bottom" {...type} />}
      <span className={styles.actions} data-card-control="">
        {message.available && (
          <IconButton
            aria-label={`Message ${agent.name}`}
            title="Message"
            variant="ghost"
            size="sm"
            loading={message.opening}
            icon={<ChatCircleIcon size={16} aria-hidden="true" />}
            onClick={() => void message.open()}
          />
        )}
        {menu}
      </span>
    </div>
  );
}
