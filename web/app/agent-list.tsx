// LOCAL DIVERGENCE (buzz-web): the Agents page as rows, beside upstream's
// cards, and the agents of other people in both. The page draws its own
// agents' rows and cards (their menus and settings are its), with `AgentRow`.
import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  useState,
} from "react";
import { Hint } from "../../plugins/shared/Hint";
import { SegmentedToggle } from "../../plugins/shared/SegmentedToggle";
import { AgentCard, AgentPortrait } from "../../src/bundled/agents/AgentCard";
import cardStyles from "../../src/bundled/agents/AgentCard.module.css";
import { useProfileMessage } from "../../src/features/profiles/useProfileMessage";
import { useProfiles } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import {
  BestieIcon,
  ChatCircleIcon,
  CloudIcon,
  type DefinedIcon,
  ListBulletsIcon,
  SquaresFourIcon,
} from "../../src/shared/design-system/icons";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { AgentAccess, AgentOwner } from "./agent-access";
import { type ListedAgent, mayUse } from "./agent-directory";
import styles from "./agent-list.module.css";

export type AgentLayout = "cards" | "rows";

const KEPT = "buzz-web.agents-layout";

function keptLayout(): AgentLayout {
  try {
    return localStorage.getItem(KEPT) === "rows" ? "rows" : "cards";
  } catch {
    return "cards";
  }
}

/** Cards or rows, as last picked in this browser. */
export function useAgentLayout() {
  const [layout, setLayout] = useState(keptLayout);
  return [
    layout,
    (next: AgentLayout) => {
      setLayout(next);
      try {
        localStorage.setItem(KEPT, next);
      } catch {
        // Without storage the next visit starts with cards.
      }
    },
  ] as const;
}

export function AgentLayoutSwitch({
  layout,
  onChange,
}: {
  layout: AgentLayout;
  onChange(layout: AgentLayout): void;
}) {
  return (
    <SegmentedToggle<AgentLayout>
      label="Agents layout"
      value={layout}
      onChange={onChange}
      options={[
        {
          value: "cards",
          label: "Cards",
          icon: <SquaresFourIcon size={16} aria-hidden="true" />,
        },
        {
          value: "rows",
          label: "Rows",
          icon: <ListBulletsIcon size={16} aria-hidden="true" />,
        },
      ]}
    />
  );
}

/** What a row needs of the page around it. */
export type RowReader = Readonly<{
  session: RelaySession;
  viewer: string | undefined;
  /** Opens the conversation Message leads to. */
  openLink(link: string): void;
  /** The viewer has agents, whose rows have a menu beside Message. */
  menus: boolean;
}>;

export const agentListClass = styles.list;

export function AgentRowsHead({ menus }: { menus: boolean }) {
  return (
    <div className={`${styles.head} text-body-sm`} aria-hidden="true">
      <span>Agent</span>
      <span className={styles.owner}>Owner</span>
      <span>Who can use it</span>
      <span className={styles.actions} style={actionsOf(menus)} />
    </div>
  );
}

const actionsOf = (menus: boolean) =>
  ({ "--actions": menus ? 2 : 1 }) as React.CSSProperties;

type Kind = Readonly<{ title: string; icon?: DefinedIcon | undefined }>;

function Badge({ title, icon: Icon }: Kind) {
  return Icon ? (
    <Hint text={title}>
      <span className={styles.badge} role="img" aria-label={title}>
        <Icon size={16} aria-hidden="true" />
      </span>
    </Hint>
  ) : null;
}

export function AgentRow({
  agent,
  community,
  description,
  owner,
  listed,
  isBestie,
  type,
  archived,
  menu,
  reader: { session, viewer, openLink, menus },
  children,
  ...props
}: Omit<ComponentProps<"div">, "className"> & {
  agent: { pubkey: string; name: string; picture?: string | undefined };
  community?: string | undefined;
  description?: ReactNode;
  owner: string;
  /** Its entry in the server's list; other agents of one's own have none. */
  listed: ListedAgent | undefined;
  isBestie?: boolean;
  /** Where it runs, as a badge after its name. */
  type?: Kind | undefined;
  archived?: boolean;
  menu?: ReactNode;
  reader: RowReader;
}) {
  const message = useProfileMessage({
    session,
    pubkey: agent.pubkey,
    viewer,
    agent: false,
    enabled:
      !archived && (owner === viewer || (!!listed && mayUse(listed, viewer))),
    onOpened: openLink,
  });
  const note = message.error || children;
  return (
    <div {...props} className={styles.row}>
      <div className={styles.agent}>
        <span
          className={styles.portrait}
          data-archived={archived || undefined}
          aria-hidden="true"
        >
          <AgentPortrait agent={agent} community={community} />
        </span>
        <span className={styles.text}>
          <span className={styles.name}>
            <span>{agent.name}</span>
            {isBestie && <Badge title="Bestie" icon={BestieIcon} />}
            {type && <Badge {...type} />}
          </span>
          <span className={styles.about}>{description}</span>
        </span>
      </div>
      <div className={`${styles.cell} ${styles.owner} text-body-sm`}>
        <AgentOwner owner={owner} session={session} viewer={viewer} />
      </div>
      <div className={`${styles.cell} ${styles.access} text-body-sm`}>
        {listed ? (
          <AgentAccess agent={listed} session={session} viewer={viewer} />
        ) : (
          archived && <span className="text-secondary">Disabled</span>
        )}
      </div>
      <div
        className={styles.actions}
        style={actionsOf(menus)}
        data-card-control=""
      >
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
        {menu ?? (menus && <span style={{ width: "2rem" }} />)}
      </div>
      {note && (
        <div className={`${styles.note} text-body-sm text-danger`} role="alert">
          {note}
        </div>
      )}
    </div>
  );
}

const SERVER_AGENT = { title: "Server agent", icon: CloudIcon };

/** Other people's agents, after one's own. */
export function OthersAgents({
  agents,
  layout,
  community,
  selected,
  onSelect,
  reader,
}: {
  agents: readonly ListedAgent[];
  layout: AgentLayout;
  community: string | undefined;
  selected: string | undefined;
  onSelect(pubkey: string | undefined): void;
  reader: RowReader;
}) {
  const profiles = useProfiles(
    reader.session.profiles,
    agents.map((agent) => agent.pubkey),
  );
  if (!agents.length) return null;
  return (
    // biome-ignore lint/a11y/useSemanticElements: interactive cards or rows, as the page's own agents beside them.
    <div role="grid" aria-label="Other people's agents" className="contents">
      {agents.map((listed) => {
        const { pubkey, name } = listed;
        const active = pubkey === selected;
        const choose = () => onSelect(active ? undefined : pubkey);
        const agent = {
          pubkey,
          name,
          picture: profiles.get(pubkey)?.picture ?? undefined,
        };
        const cell = {
          role: "gridcell",
          "data-agent": pubkey,
          "aria-label": name,
          "aria-selected": active,
          "data-selected": active,
          tabIndex: 0,
          onClick: (event: React.MouseEvent) => {
            if (!(event.target as Element).closest("[data-card-control]"))
              choose();
          },
          onKeyDown: (event: KeyboardEvent) => {
            if (event.target !== event.currentTarget) return;
            if (event.key === "Escape" && active) onSelect(undefined);
            else if (event.key === "Enter" || event.key === " ") choose();
            else return;
            event.preventDefault();
          },
        };
        return (
          // biome-ignore lint/a11y/useSemanticElements: as above.
          // biome-ignore lint/a11y/useFocusableInteractive: its cell takes the focus.
          <div key={pubkey} role="row" className={cardStyles.slot}>
            {layout === "rows" ? (
              <AgentRow
                {...cell}
                agent={agent}
                community={community}
                description={listed.about}
                owner={listed.owner}
                listed={listed}
                type={SERVER_AGENT}
                reader={reader}
              />
            ) : (
              <AgentCard
                {...cell}
                agent={agent}
                community={community}
                badge={
                  <span
                    role="img"
                    aria-label={SERVER_AGENT.title}
                    title={SERVER_AGENT.title}
                  >
                    <CloudIcon size={32} aria-hidden="true" />
                  </span>
                }
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
