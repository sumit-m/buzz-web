/** The agents of the Agents page as cards, one's own and other people's in one
 * list: upstream's grid (AgentsPage.tsx at c6a701d2af) with cards of our own,
 * search and order. */
import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { ListToolbar } from "../../../plugins/shared/ListCard";
import {
  AgentInventoryDrag,
  DraggableAgentRow,
} from "../../../src/bundled/agents/AgentInventoryDrag";
import { AgentShareDialog } from "../../../src/bundled/agents/AgentShareDialog";
import {
  CardContextMenu,
  focusCard,
  summaryOf,
} from "../../../src/bundled/agents/AgentsPage";
import { useAgentOrder } from "../../../src/bundled/agents/agent-order";
import { useBestieChoice } from "../../../src/bundled/agents/BestieChoice";
import {
  AgentDelete,
  AgentRemoveHere,
  inSeveral,
} from "../../../src/features/agents/AgentManage";
import type {
  Agent,
  Agents,
  RegisteredAgentType,
} from "../../../src/features/agents/service";
import type { SharedAgent } from "../../../src/features/agents/shared-agents";
import { useProfiles } from "../../../src/features/relay/react";
import type { RelaySession } from "../../../src/features/relay/session";
import { useDefaultAgent } from "../../../src/features/solo/default-agent";
import { writeClipboardText } from "../../../src/shared/clipboard";
import {
  CloudIcon,
  DotsThreeIcon,
} from "../../../src/shared/design-system/icons";
import { IconButton } from "../../../src/shared/design-system/ui/IconButton";
import {
  MenuItem,
  MenuPopup,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from "../../../src/shared/design-system/ui/Menu";
import { canonicalPublicKey } from "../../../src/shared/identity/public-key";
import type { ListedAgent } from "../agent-directory";
import { useAllArchived } from "../archived";
import { useLastActive, useWorking } from "./activity";
import { Card, type CardReader } from "./Card";
import page from "./page.module.css";
import { type AgentSort, SORTS, sorted, useAgentSort } from "./order";

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

type InventoryProps = {
  scope?: string | undefined;
  service: Agents;
  agents: readonly Agent[];
  /** The server's list, one's own agents in it included. */
  listed: readonly ListedAgent[];
  /** Other people's agents. */
  others: readonly ListedAgent[];
  /** Whose media those agents' pictures are in. */
  community?: string | undefined;
  viewer?: string | undefined;
  /** Opens the conversation Message leads to. */
  openLink(link: string): void;
  selected: string | undefined;
  typeOf(agent: Agent): RegisteredAgentType | undefined;
  /** False while the current agent stays selected; then runs once another
   * is, which may wait on a discard prompt. */
  onSelect(pubkey?: string, then?: () => void): boolean;
  onRemoved(pubkey: string): void;
  /** A save is pending, so choosing another agent waits for it. */
  busy?: boolean | undefined;
  /** In place of the list while there are none. */
  empty: ReactNode;
  /** The agent explicitly saved as this community's Bestie. */
  bestie?: string | undefined;
  celebratingBestie?: string | undefined;
  onBestieCelebrated?: ((pubkey: string) => void) | undefined;
  onMakeBestie?: ((pubkey: string) => void) | undefined;
  /** Asks before saving no Bestie; absent where none can be saved. */
  onRemoveBestie?: ((pubkey: string, name: string) => void) | undefined;
  defaultChoices?: ReadonlySet<string>;
  /** The community connection Share publishes through, while it is ready. */
  session?: RelaySession;
  onViewListing?: ((agent: SharedAgent) => void) | undefined;
};

/** Agents keeps Morgan's account-synced selection owner; this surface only
 * names an explicitly saved selection Bestie and asks before replacing it. */
export function AgentInventory({
  session,
  scope,
  ...props
}: InventoryProps & { session: RelaySession; scope: string }) {
  const [celebration, setCelebration] = useState<{
    scope: string;
    pubkey: string;
  }>();
  // Keep Morgan's automatic fallback/adoption behavior active even though the
  // Bestie star marks only the explicit account-saved choice.
  useDefaultAgent(session, scope);
  // A remote agent is asked about before it is made Bestie.
  const bestie = useBestieChoice(
    session,
    scope,
    (pubkey) => props.agents.find((agent) => agent.pubkey === pubkey)?.place,
    (pubkey) => {
      // Celebrate only this successful choice, never account restoration or sync.
      if (
        document.visibilityState === "visible" &&
        !document.documentElement.hasAttribute("data-keyboard-navigation") &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        setCelebration({ scope, pubkey });
    },
  );
  return (
    <>
      <Inventory
        {...props}
        key={scope}
        scope={scope}
        session={session}
        // The saved store notifies before the success callback enables motion.
        // Do not mount the new badge in that intermediate render.
        bestie={bestie.saved === bestie.savingBestie ? undefined : bestie.saved}
        celebratingBestie={
          celebration?.scope === scope ? celebration.pubkey : undefined
        }
        onBestieCelebrated={(pubkey) =>
          setCelebration((current) =>
            current?.pubkey === pubkey && current.scope === scope
              ? undefined
              : current,
          )
        }
        defaultChoices={
          new Set(bestie.choices.selectable.map((agent) => agent.pubkey))
        }
        onMakeBestie={bestie.make}
        onRemoveBestie={bestie.remove}
      />
      {bestie.view}
    </>
  );
}

type Listing = Readonly<{
  pubkey: string;
  name: string;
  /** One's own. */
  agent?: Agent;
  entry?: ListedAgent | undefined;
}>;

const SERVER_AGENT = { title: "Server agent", icon: CloudIcon };

const isSetUp = (agent: Agent) =>
  agent.place !== "elsewhere" && !agent.unfinished;

/** Where an agent of one's own runs: a badge, or a line that says so. */
const lineOf = (agent: Agent, type: RegisteredAgentType | undefined) =>
  type?.remote && isSetUp(agent) ? { type } : { note: summaryOf(agent, type) };

/** Cards retain arrow navigation; their embedded controls have their own tab
 * stops. */
export function Inventory({ empty, ...props }: InventoryProps) {
  const { scope, agents, listed, others, session, viewer, openLink, typeOf } =
    props;
  const [sort, setSort] = useAgentSort();
  const [query, setQuery] = useState("");
  const { ordered, save, error } = useAgentOrder(scope, agents);
  const working = useWorking(session);
  const { lastActive, reads } = useLastActive(
    session,
    [...agents, ...others].map(({ pubkey }) => pubkey),
  );
  const reader: CardReader | undefined = session && {
    session,
    viewer,
    openLink,
    working,
    lastActive,
  };
  const entries = new Map(listed.map((entry) => [entry.pubkey, entry]));
  const own = (agent: Agent): Listing => ({
    pubkey: agent.pubkey,
    name: agent.name,
    agent,
    entry: entries.get(agent.pubkey),
  });
  if (!agents.length && !others.length) return empty;
  return (
    <>
      <ListToolbar<AgentSort>
        placeholder="Search agents"
        query={query}
        onQuery={setQuery}
        sort={sort}
        onSort={setSort}
        sorts={SORTS}
      />
      <AgentInventoryDrag
        agents={ordered}
        enabled={!!scope && sort === "yours" && !query.trim()}
        onMove={save}
        overlay={(agent) => (
          <Card
            agent={agent}
            community={agent.relay || undefined}
            owner={agent.owner}
            listed={entries.get(agent.pubkey)}
            isBestie={agent.pubkey === props.bestie}
            {...lineOf(agent, typeOf(agent))}
            reader={reader}
          />
        )}
      >
        {(preview, dragging) => (
          <InventoryGrid
            {...props}
            listings={[
              ...preview.map(own),
              ...others.map((entry) => ({
                pubkey: entry.pubkey,
                name: entry.name,
                entry,
              })),
            ]}
            dragging={dragging}
            query={query}
            reader={reader}
            reads={reads}
            sort={sort}
          />
        )}
      </AgentInventoryDrag>
      {error && (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      )}
    </>
  );
}

/** The agents' order, settled when the page has read when each was last
 * active, so that no card moves while one looks at them. */
function useOrder(
  listings: readonly Listing[],
  sort: AgentSort,
  reads: number,
  disabled: readonly string[],
  reader: CardReader | undefined,
) {
  const keys = listings.map(({ pubkey }) => pubkey).join();
  const off = disabled.join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: what an agent does now moves no card.
  const places = useMemo(
    () =>
      new Map(
        sorted(listings, sort, {
          disabled,
          working: reader?.working ?? new Map(),
          lastActive: reader?.lastActive ?? (() => undefined),
        }).map(({ pubkey }, place) => [pubkey, place]),
      ),
    [keys, sort, reads, off],
  );
  return [...listings].sort(
    (a, b) => (places.get(a.pubkey) ?? 0) - (places.get(b.pubkey) ?? 0),
  );
}

function InventoryGrid({
  listings,
  query,
  sort,
  reads,
  reader,
  scope,
  community,
  service,
  selected,
  typeOf,
  onSelect,
  onRemoved,
  busy,
  bestie,
  celebratingBestie,
  onBestieCelebrated,
  defaultChoices,
  onMakeBestie,
  onRemoveBestie,
  session,
  onViewListing,
  dragging,
}: Omit<InventoryProps, "empty"> & {
  listings: readonly Listing[];
  query: string;
  sort: AgentSort;
  reads: number;
  reader: CardReader | undefined;
  dragging: boolean;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const archived = useAllArchived(session?.archives);
  const pictures = useProfiles(
    session?.profiles,
    listings.flatMap(({ pubkey, agent }) => (agent ? [] : [pubkey])),
  );
  const wanted = query.trim().toLowerCase();
  const shown = useOrder(listings, sort, reads, archived, reader).filter(
    ({ name, entry }) =>
      !wanted ||
      [name, entry?.about ?? ""].some((text) =>
        text.toLowerCase().includes(wanted),
      ),
  );
  const index = shown.findIndex(({ pubkey }) => pubkey === selected);
  const columns = () =>
    grid.current
      ? getComputedStyle(grid.current).gridTemplateColumns.split(" ").length
      : 1;
  const choose = (pubkey: string | undefined, focused = pubkey) =>
    onSelect(pubkey, () => focusCard(grid.current, focused));
  const onKeyDown = (event: KeyboardEvent) => {
    if (
      dragging ||
      !(event.target instanceof HTMLElement) ||
      event.target.getAttribute("role") !== "gridcell"
    )
      return;
    const last = shown.length - 1;
    const step: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: columns(),
      ArrowUp: -columns(),
    };
    const delta = step[event.key];
    let next: number;
    if (delta !== undefined) {
      next = index < 0 ? 0 : index + delta;
      if (next < 0 || next > last)
        next =
          Math.abs(delta) === 1 ? Math.min(Math.max(next, 0), last) : index;
    } else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(event.target.dataset.agent);
      return;
    } else if (event.key === "Escape" && selected) {
      event.preventDefault();
      choose(undefined, selected);
      return;
    } else return;
    event.preventDefault();
    // Focus follows the selection, including after a discard is confirmed.
    choose(shown[next]?.pubkey);
  };
  const onCard = (event: React.MouseEvent) =>
    event.currentTarget.contains(event.target as Node) &&
    !(event.target as Element).closest("[data-card-control], button, input");
  if (!shown.length)
    return (
      <p className={page.none} role="status">
        No agents match “{query.trim()}”.
      </p>
    );
  return (
    <div ref={grid} className={page.grid} data-agent-grid="">
      {/* biome-ignore lint/a11y/useSemanticElements: This is a wrapping layout grid of interactive cards, not tabular data. */}
      <div
        role="grid"
        aria-label="Agents"
        aria-busy={busy || undefined}
        className="contents"
        onKeyDown={onKeyDown}
      >
        {shown.map(({ pubkey, name, agent, entry }, position) => {
          const active = pubkey === selected;
          const isBestie = pubkey === bestie;
          const cell = {
            role: "gridcell",
            "data-agent": pubkey,
            "aria-label": isBestie ? `${name}, Bestie` : name,
            "aria-selected": active,
            tabIndex: active || (index < 0 && position === 0) ? 0 : -1,
            onClick: (event: React.MouseEvent) => {
              // A kept agent keeps focus, as the arrow keys leave it.
              if (onCard(event) && !choose(active ? undefined : pubkey, pubkey))
                focusCard(grid.current, selected);
            },
            onDoubleClick: (event: React.MouseEvent) => {
              if (onCard(event)) onSelect(pubkey);
            },
          };
          if (!agent)
            return (
              entry && (
                // biome-ignore lint/a11y/useSemanticElements: as the grid.
                // biome-ignore lint/a11y/useFocusableInteractive: its cell takes the focus.
                <div key={pubkey} role="row" className={page.slot}>
                  <Card
                    {...cell}
                    agent={{
                      pubkey,
                      name,
                      picture: pictures.get(pubkey)?.picture ?? undefined,
                    }}
                    community={community}
                    owner={entry.owner}
                    listed={entry}
                    type={SERVER_AGENT}
                    reader={reader}
                  />
                </div>
              )
            );
          const type = typeOf(agent);
          return (
            <DraggableAgentRow
              key={pubkey}
              agent={agent}
              enabled={!!scope && sort === "yours" && !wanted}
            >
              <OwnCard
                {...cell}
                agent={agent}
                listed={entry}
                reader={reader}
                archived={archived.includes(pubkey)}
                isBestie={isBestie}
                celebrateBestie={isBestie && celebratingBestie === pubkey}
                onBestieCelebrated={() => onBestieCelebrated?.(pubkey)}
                bestie={
                  onMakeBestie
                    ? {
                        selected: isBestie,
                        available: !!defaultChoices?.has(pubkey),
                        onMake: () => onMakeBestie(pubkey),
                        ...(onRemoveBestie && {
                          onRemove: () => onRemoveBestie(pubkey, name),
                        }),
                      }
                    : undefined
                }
                service={service}
                session={session}
                type={type}
                onViewListing={onViewListing}
                onOpen={() => onSelect(pubkey)}
                onRemoved={() => onRemoved(pubkey)}
                data-unavailable={type ? undefined : ""}
              />
            </DraggableAgentRow>
          );
        })}
      </div>
    </div>
  );
}

/** An agent of one's own, with its menu. */
function OwnCard({
  agent,
  service,
  session,
  type,
  onOpen,
  onRemoved,
  bestie,
  onViewListing,
  ...props
}: Omit<
  React.ComponentProps<typeof Card>,
  "agent" | "community" | "owner" | "note" | "type" | "menu" | "error"
> & {
  agent: Agent;
  service: Agents;
  session: RelaySession | undefined;
  type: RegisteredAgentType | undefined;
  onOpen(): void;
  onRemoved(): void;
  onViewListing?: ((agent: SharedAgent) => void) | undefined;
  /** Whether it is the community's Bestie or can be made it. */
  bestie?:
    | {
        selected: boolean;
        available: boolean;
        onMake(): void;
        /** Removing it as Bestie, which edits only the account, so it is
         * offered wherever the agent runs. */
        onRemove?: (() => void) | undefined;
      }
    | undefined;
}) {
  const [error, setError] = useState("");
  const [sharing, setSharing] = useState(false);
  const editable = isSetUp(agent);
  // The "..." button and right-click share one set of actions.
  const actions = (remove?: () => void, leave?: () => void) => (
    <>
      {bestie && !bestie.selected && (
        <>
          <MenuItem disabled={!bestie.available} onClick={bestie.onMake}>
            Make my bestie
          </MenuItem>
          <MenuSeparator />
        </>
      )}
      {bestie?.selected && bestie.onRemove && (
        <>
          <MenuItem onClick={bestie.onRemove}>Remove as bestie</MenuItem>
          <MenuSeparator />
        </>
      )}
      {editable && <MenuItem onClick={onOpen}>Open settings</MenuItem>}
      {editable && session && type?.exportShared && (
        <MenuItem onClick={() => setSharing(true)}>Share</MenuItem>
      )}
      <MenuItem
        onClick={() => {
          void writeClipboardText(
            canonicalPublicKey(agent.pubkey) ?? agent.pubkey,
          ).catch((reason) => setError(message(reason)));
        }}
      >
        Copy public key
      </MenuItem>
      {leave && (
        <MenuItem tone="danger" onClick={leave}>
          Remove from this community
        </MenuItem>
      )}
      {remove && (
        <MenuItem tone="danger" onClick={remove}>
          Delete agent
        </MenuItem>
      )}
    </>
  );
  const menuOf = (remove?: () => void, leave?: () => void) => (
    <MenuRoot>
      <MenuTrigger
        render={
          <IconButton
            aria-label={`Actions for ${agent.name}`}
            variant="ghost"
            size="sm"
            icon={<DotsThreeIcon size={16} />}
          />
        }
      />
      <MenuPopup align="end">{actions(remove, leave)}</MenuPopup>
    </MenuRoot>
  );
  const card = (remove?: () => void, leave?: () => void) => (
    <CardContextMenu
      name={agent.name}
      card={
        <Card
          {...props}
          agent={agent}
          community={agent.relay || undefined}
          owner={agent.owner}
          {...lineOf(agent, type)}
          menu={menuOf(remove, leave)}
          error={error}
        />
      }
    >
      {actions(remove, leave)}
    </CardContextMenu>
  );
  return (
    <>
      {agent.place === "elsewhere" ? (
        card()
      ) : (
        <AgentDelete
          agents={service}
          agent={agent}
          onRemoved={onRemoved}
          trigger={(remove) =>
            inSeveral(service, agent) ? (
              <AgentRemoveHere
                agents={service}
                agent={agent}
                onRemoved={onRemoved}
                trigger={(leave) => card(remove, leave)}
              />
            ) : (
              card(remove)
            )
          }
        />
      )}
      {sharing && session && (
        <AgentShareDialog
          agent={agent}
          type={type}
          session={session}
          onViewListing={onViewListing}
          onClose={() => setSharing(false)}
        />
      )}
    </>
  );
}
