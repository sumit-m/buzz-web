/** The viewer's own agents on the Agents page, as cards or rows: upstream's
 * grid (AgentsPage.tsx at c6a701d2af) with our rows and other people's
 * agents after it. */
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AISettingsIcon } from "../../../src/features/agents/AISettings";
import {
  candidatesFor,
  onAutomatic,
} from "../../../src/features/agents/recommended";
import type { ListedAgent } from "../agent-directory";
import { agentListClass, AgentRow, type RowReader } from "../agent-list";
import cardStyles from "../../../src/bundled/agents/AgentCard.module.css";
import { AgentShareDialog } from "../../../src/bundled/agents/AgentShareDialog";
import type { SharedAgent } from "../../../src/features/agents/shared-agents";
import { AgentCard } from "../../../src/bundled/agents/AgentCard";
import {
  AgentInventoryDrag,
  DraggableAgentRow,
} from "../../../src/bundled/agents/AgentInventoryDrag";
import { useAgentOrder } from "../../../src/bundled/agents/agent-order";
import { TypeIcon } from "../../../src/bundled/agents/AgentCreateDialog";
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
import type { RelaySession } from "../../../src/features/relay/session";
import { useArchived } from "../archived";
import { useDefaultAgent } from "../../../src/features/solo/default-agent";
import { useBestieChoice } from "../../../src/bundled/agents/BestieChoice";
import { DotsThreeIcon } from "../../../src/shared/design-system/icons";
import { IconButton } from "../../../src/shared/design-system/ui/IconButton";
import {
  MenuSeparator,
  MenuPopup,
  MenuItem,
  MenuRoot,
  MenuTrigger,
} from "../../../src/shared/design-system/ui/Menu";
import { canonicalPublicKey } from "../../../src/shared/identity/public-key";
import { writeClipboardText } from "../../../src/shared/clipboard";
import {
  CardContextMenu,
  focusCard,
  summaryOf,
} from "../../../src/bundled/agents/AgentsPage";

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

type InventoryProps = {
  /** Drawn as rows, with the server's list. */
  rows?: { reader: RowReader; listed: readonly ListedAgent[] } | undefined;
  /** Other people's agents, after these. */
  others?: ReactNode;
  scope?: string | undefined;
  service: Agents;
  agents: readonly Agent[];
  selected: string | undefined;
  typeOf(agent: Agent): RegisteredAgentType | undefined;
  /** False while the current agent stays selected; then runs once another
   * is, which may wait on a discard prompt. */
  onSelect(pubkey?: string, then?: () => void): boolean;
  onBuild(pubkey: string): void;
  onRemoved(pubkey: string): void;
  /** A save is pending, so choosing another agent waits for it. */
  busy?: boolean | undefined;
  newAgent: ReactNode;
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

/** Cards retain arrow navigation; their embedded controls have their own tab stops. The
 * New agent tile leads the grid but is its own stop. */
export function Inventory({ scope, agents, typeOf, ...props }: InventoryProps) {
  const { ordered, save, error } = useAgentOrder(scope, agents);
  return (
    <>
      <AgentInventoryDrag
        agents={ordered}
        enabled={!!scope}
        onMove={save}
        overlay={(agent) => (
          <AgentCard
            agent={agent}
            community={agent.relay || undefined}
            icon={<TypeIcon type={typeOf(agent)} />}
            detail={summaryOf(agent, typeOf(agent))}
          />
        )}
      >
        {(preview, dragging) => (
          <InventoryGrid
            {...props}
            // The other layout is there at once; only a drag moves the cards.
            key={props.rows ? "rows" : "cards"}
            scope={scope}
            agents={preview}
            dragging={dragging}
            typeOf={typeOf}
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

function InventoryGrid({
  rows,
  others,
  scope,
  service,
  agents,
  selected,
  typeOf,
  onSelect,
  onBuild,
  onRemoved,
  busy,
  newAgent,
  bestie,
  celebratingBestie,
  onBestieCelebrated,
  defaultChoices,
  onMakeBestie,
  onRemoveBestie,
  session,
  onViewListing,
  dragging,
}: InventoryProps & {
  dragging: boolean;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const index = agents.findIndex((agent) => agent.pubkey === selected);
  const columns = () =>
    grid.current
      ? getComputedStyle(grid.current).gridTemplateColumns.split(" ").length
      : 1;
  const onKeyDown = (event: KeyboardEvent) => {
    if (dragging) return;
    if (
      !(event.target instanceof HTMLElement) ||
      event.target.getAttribute("role") !== "gridcell"
    )
      return;
    const last = agents.length - 1;
    const from = index < 0 ? -1 : index;
    const step: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: columns(),
      ArrowUp: -columns(),
    };
    let next: number | undefined;
    if (event.key in step) {
      const delta = step[event.key] ?? 0;
      next = from < 0 ? 0 : from + delta;
      if (next < 0 || next > last)
        next = Math.abs(delta) === 1 ? Math.min(Math.max(next, 0), last) : from;
    } else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else if (event.key === "Enter" && selected) {
      event.preventDefault();
      onBuild(selected);
      return;
    } else if (event.key === "Escape" && selected) {
      event.preventDefault();
      onSelect(undefined, () => focusCard(grid.current, selected));
      return;
    }
    if (next === undefined) return;
    event.preventDefault();
    // Focus follows the selection, including after a discard is confirmed.
    const target = agents[next]?.pubkey;
    onSelect(target, () => focusCard(grid.current, target));
  };
  return (
    <div
      ref={grid}
      className={rows ? agentListClass : cardStyles.grid}
      data-agent-grid=""
    >
      {newAgent}
      {agents.length > 0 && (
        // biome-ignore lint/a11y/useSemanticElements: This is a wrapping layout grid of interactive cards, not tabular data.
        <div
          role="grid"
          aria-label="Agents"
          aria-busy={busy || undefined}
          className="contents"
          onKeyDown={onKeyDown}
        >
          {agents.map((agent, position) => {
            const type = typeOf(agent);
            const active = agent.pubkey === selected;
            const isBestie = agent.pubkey === bestie;
            return (
              <DraggableAgentRow
                key={agent.pubkey}
                agent={agent}
                enabled={!!scope && !rows}
              >
                <InventoryCard
                  row={
                    rows && {
                      reader: rows.reader,
                      listed: rows.listed.find(
                        ({ pubkey }) => pubkey === agent.pubkey,
                      ),
                    }
                  }
                  isBestie={isBestie}
                  celebrateBestie={
                    isBestie && celebratingBestie === agent.pubkey
                  }
                  onBestieCelebrated={() => onBestieCelebrated?.(agent.pubkey)}
                  bestie={
                    onMakeBestie
                      ? {
                          selected: isBestie,
                          available: !!defaultChoices?.has(agent.pubkey),
                          onMake: () => onMakeBestie(agent.pubkey),
                          ...(onRemoveBestie && {
                            onRemove: () =>
                              onRemoveBestie(agent.pubkey, agent.name),
                          }),
                        }
                      : undefined
                  }
                  service={service}
                  session={session}
                  type={type}
                  onViewListing={onViewListing}
                  onBuild={() => onBuild(agent.pubkey)}
                  onRemoved={() => onRemoved(agent.pubkey)}
                  role="gridcell"
                  data-agent={agent.pubkey}
                  aria-label={isBestie ? `${agent.name}, Bestie` : agent.name}
                  data-selected={active}
                  aria-selected={active}
                  tabIndex={active || (index < 0 && position === 0) ? 0 : -1}
                  data-unavailable={type ? undefined : ""}
                  onClick={(event) => {
                    if (
                      event.currentTarget.contains(event.target as Node) &&
                      !(event.target as Element).closest(
                        "[data-card-control], button, input",
                      )
                    ) {
                      // A kept agent keeps focus, as the arrow keys leave it.
                      const chose = onSelect(
                        active ? undefined : agent.pubkey,
                        () => focusCard(grid.current, agent.pubkey),
                      );
                      if (!chose) focusCard(grid.current, selected);
                    }
                  }}
                  onDoubleClick={(event) => {
                    if (
                      event.currentTarget.contains(event.target as Node) &&
                      !(event.target as Element).closest(
                        "[data-card-control], button, input",
                      )
                    )
                      onBuild(agent.pubkey);
                  }}
                  agent={agent}
                  community={agent.relay || undefined}
                  icon={<TypeIcon type={type} />}
                  detail={summaryOf(agent, type)}
                />
              </DraggableAgentRow>
            );
          })}
        </div>
      )}
      {others}
    </div>
  );
}

/** Card edits use the same type-owned field and service as creation/settings. */
function InventoryCard({
  service,
  session,
  type,
  onBuild,
  onRemoved,
  bestie,
  onViewListing,
  row,
  ...props
}: Omit<React.ComponentProps<typeof AgentCard>, "agent"> & {
  /** Drawn as a row. */
  row?: { reader: RowReader; listed: ListedAgent | undefined } | undefined;
  agent: Agent;
  service: Agents;
  session: RelaySession | undefined;
  type: RegisteredAgentType | undefined;
  onBuild(): void;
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
  const agent = props.agent;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [sharing, setSharing] = useState(false);
  // One archived in its community, as a disabled server agent is, shows grey.
  const archived = useArchived(session?.archives, agent.pubkey);
  const editable = agent.place !== "elsewhere" && !agent.unfinished;
  const Model = editable ? type?.CreateModel : undefined;
  const automatic =
    !!type && !type.remote && onAutomatic(agent.config, type.id);
  const summary = summaryOf(agent, type);
  // A remote agent shows its type's icon as a badge in the card's lower-left
  // corner in place of its summary line.
  const RemoteIcon = editable && !Model && type?.remote ? type.icon : undefined;
  const modelLabel =
    automatic && type
      ? (candidatesFor(type.id).find(
          (candidate) =>
            summary === candidate.model ||
            summary ===
              [candidate.provider, candidate.model].filter(Boolean).join(" · "),
        )?.label ?? summary)
      : summary;
  const save = async (config: unknown) => {
    setSaving(true);
    setError("");
    try {
      await service.save(agent.key, {
        config,
        ...(agent.configBase && { base: agent.configBase }),
      });
    } catch (reason) {
      setError(message(reason));
    } finally {
      setSaving(false);
    }
  };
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
      {editable && <MenuItem onClick={onBuild}>Open settings</MenuItem>}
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
            variant={row ? "ghost" : "glass-ghost"}
            size="sm"
            icon={<DotsThreeIcon size={16} />}
          />
        }
      />
      <MenuPopup align="end">{actions(remove, leave)}</MenuPopup>
    </MenuRoot>
  );
  const {
    icon: _icon,
    detail,
    celebrateBestie: _celebrates,
    onBestieCelebrated: _celebrated,
    ...shared
  } = props;
  const card = (remove?: () => void, leave?: () => void) =>
    row ? (
      <CardContextMenu
        name={agent.name}
        card={
          <AgentRow
            {...shared}
            {...row}
            owner={agent.owner}
            description={row.listed?.about ?? (RemoteIcon ? undefined : detail)}
            archived={archived}
            type={RemoteIcon && type}
            menu={menuOf(remove, leave)}
          >
            {error}
          </AgentRow>
        }
      >
        {actions(remove, leave)}
      </CardContextMenu>
    ) : (
      <CardContextMenu
        name={agent.name}
        card={
          <AgentCard
            {...props}
            archived={archived}
            badge={
              RemoteIcon &&
              type && (
                <span role="img" aria-label={type.title} title={type.title}>
                  <RemoteIcon size={32} aria-hidden="true" />
                </span>
              )
            }
            icon={
              RemoteIcon ? undefined : automatic ? (
                <span className="inline-flex text-primary">
                  <AISettingsIcon automatic harnessIcon={type?.icon} compact />
                </span>
              ) : Model ? undefined : (
                props.icon
              )
            }
            detail={
              RemoteIcon ? undefined : automatic ? (
                <span className="text-primary">{modelLabel} (Automatic)</span>
              ) : Model ? undefined : (
                props.detail
              )
            }
            menu={menuOf(remove, leave)}
          >
            {((Model && !automatic) || error) && (
              <div
                data-card-control=""
                className="flex min-w-0 max-w-full flex-col items-center gap-2"
              >
                {Model && !automatic && (
                  <Model
                    agent={agent}
                    openSettings={onBuild}
                    config={agent.config}
                    modelAppearance="glass-ghost"
                    disabled={saving}
                    onChange={(config) => void save(config)}
                  />
                )}
                {error && (
                  <span role="alert" className="text-body-sm text-danger">
                    {error}
                  </span>
                )}
              </div>
            )}
          </AgentCard>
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
