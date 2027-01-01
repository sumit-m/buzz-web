// The Agents page of the web client, in place of upstream's
// (src/bundled/agents/AgentsPage.tsx, by way of APP_HOOKS in
// web/vite.config.ts): the agents of the community's server, one's own and
// other people's, and teams. What upstream's has besides, importing agents and
// the Marketplace, needs the desktop app. Written from upstream's at
// c6a701d2af; what a later one fixes in the parts they share is brought over by
// hand.
import {
  useCallback,
  useEffect,
  useRef,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { visibleTeams } from "../../../src/features/agents/visible-teams";
import {
  profileKey,
  profileTarget,
} from "../../../src/features/profiles/target";
import { targetKey } from "../../../src/features/navigation/targets";
import {
  historyActive,
  historyRoute,
  historyTarget,
  agentMemoryRoute,
  teamRoute,
  teamsTabRoute,
  agentCardRoute,
  agentProviderRoute,
  agentProviderTarget,
  agentRoute,
  conversationOpener,
} from "../../../src/bundled/agents/routes";
import { historyPresentation } from "../../../src/features/agents/history-presentation";
import { usePanelSplit } from "../../../src/features/panels/usePanelSplit";
import { AgentDetails } from "../../../src/bundled/agents/AgentDetails";
import { ProfileArchiveNotice } from "../../../src/bundled/profiles/ProfileArchiveNotice";
import { othersAgents, useAgentDirectory } from "../agent-directory";
import {
  AgentLayoutSwitch,
  AgentRowsHead,
  OthersAgents,
  type RowReader,
  useAgentLayout,
} from "../agent-list";
import { useMakesAgents } from "../guest";
import { ProfilePanel } from "../../../src/bundled/profiles/ProfilePanel";
import type { CommunityReader } from "../../../src/features/communities/service";
import { PanelWorkspace } from "../../../src/features/panels/PanelWorkspace";
import { PaneShownScope } from "../../../src/features/panels/pane-shown";
import { useShellPane } from "../../../src/app/shell/ShellPaneToggle";
import { AgentMessageButton } from "../../../src/bundled/agents/AgentMessageButton";
import { ProviderDialog } from "../../../src/bundled/agents/ProviderDialog";
import styles from "../../../src/bundled/agents/AgentsPage.module.css";
import { AgentCreateDialog } from "../../../src/bundled/agents/AgentCreateDialog";
import { NewButton } from "../../../plugins/shared/NewButton";
import {
  AgentSaveState,
  useAgentSaveReports,
} from "../../../src/features/agents/AgentSaveButton";
import { DiscardChanges } from "../../../src/shared/design-system/ui/DiscardChanges";
import {
  useAgents,
  useChannelChoices,
} from "../../../src/features/agents/react";
import type { Agent, Agents, Team } from "../../../src/features/agents/service";
import { useRelayConnection } from "../../../src/features/relay/react";
import type { RelayData } from "../../../src/features/relay/service";
import type { Navigation } from "../../../src/features/navigation/controller";
import type { PageNavigation } from "../../../src/features/navigation/service";
import { RobotIcon } from "../../../src/shared/design-system/icons";
import { EmptyState } from "../../../src/shared/design-system/ui/EmptyState";
import { TeamRobotsIcon } from "../team-robots-icon";
import { Panel } from "../../../src/shared/design-system/ui/Panel";
import { PanelHeader } from "../../../src/shared/design-system/ui/PanelHeader";
import { Tabs } from "../../../src/shared/design-system/ui/Tabs";
import { AgentCardCreate } from "../../../src/bundled/agents/AgentCardCreate";
import { buzzLinkTarget } from "../../../src/features/navigation/buzz-links";
import type { ConversationExtensions } from "../../../src/features/conversation/contracts";
import { AgentPeek, focusCard } from "../../../src/bundled/agents/AgentsPage";
import { AgentInventory, Inventory } from "./AgentCards";
import own from "./page.module.css";
import { Teams } from "./Teams";

type Tab = "yours" | "teams";
const TABS = [
  { value: "yours", label: "Agents", panelId: "agents-yours" },
  { value: "teams", label: "Teams", panelId: "agents-teams" },
] as const;

export function AgentsPage({
  agents,
  relay,
  communities,
  navigation,
  navigator,
  linkRenderers,
}: {
  agents: Agents;
  relay: RelayData;
  communities?: CommunityReader | undefined;
  navigation?: PageNavigation;
  navigator?: Navigation;
  linkRenderers?: ConversationExtensions["links"] | undefined;
}) {
  const { snapshot, types } = useAgents(agents);
  const connection = useRelayConnection(relay);
  const split = usePanelSplit(connection.scope, "agents", 448, 320);
  const channels = useChannelChoices(
    connection.status === "ready" ? connection.session.channels : undefined,
  );
  const [tab, setTab] = useState<Tab>("yours");
  const [selectedKey, setSelectedKey] = useState<string>();
  const [creating, setCreating] = useState(false);
  // A team being edited by its id, or "new" for one being made.
  const [editingTeam, setEditingTeam] = useState<string>();
  // A local team leaves the list as its delete starts, so its editor keeps it
  // until the delete ends, to show a failure there.
  const [removing, setRemoving] = useState<Team>();
  const removeTeam = async (team: Team) => {
    setRemoving(team);
    try {
      await agents.removeTeam(team.id);
    } finally {
      setRemoving(undefined);
    }
  };
  const newAgentButton = useRef<HTMLButtonElement>(null);
  const [localProviderKey, setLocalProviderKey] = useState<string>();
  const routed = !!navigation && !!navigator;
  const providerKey = routed
    ? agentProviderRoute(
        navigation.target.kind === "page"
          ? navigation.target.route?.params
          : undefined,
      )
    : localProviderKey;
  const setProviderKey = (provider?: string) => {
    if (!navigation || !navigator) {
      setLocalProviderKey(provider);
      return;
    }
    if (
      navigation.signal.aborted ||
      navigation.target.kind !== "page" ||
      navigation.target.pluginId !== "buzz.agents" ||
      navigation.target.pageId !== "agents" ||
      navigator.snapshot().entry.id !== navigation.entryId
    )
      return;
    const target = agentProviderTarget(navigation.target, provider);
    if (provider) void navigator.open(target);
    else {
      const closing = providerKey;
      const pageKey = targetKey(target);
      navigator.dismiss(
        (visit) =>
          visit.kind === "page" &&
          agentProviderRoute(visit.route?.params) === closing &&
          targetKey(agentProviderTarget(visit)) === pageKey,
        target,
      );
    }
  };
  // Opened from an agent card's link: Create agent, filled in from the card.
  const card =
    routed && navigation.target.kind === "page"
      ? agentCardRoute(navigation.target.route?.params)
      : undefined;
  const closeCard = () => {
    if (
      !navigation ||
      !navigator ||
      navigation.signal.aborted ||
      navigation.target.kind !== "page" ||
      navigator.snapshot().entry.id !== navigation.entryId
    )
      return;
    const target = agentProviderTarget(navigation.target);
    const pageKey = targetKey(target);
    navigator.dismiss(
      (visit) =>
        visit.kind === "page" &&
        agentCardRoute(visit.route?.params) === card &&
        targetKey(agentProviderTarget(visit)) === pageKey,
      target,
    );
  };
  const typeOf = (agent: Agent) =>
    types.find((type) => type.key === agent.type);
  const find = (pubkey: string | undefined) =>
    snapshot.agents.find((agent) => agent.pubkey === pubkey);
  const selected = find(selectedKey);
  // The server's agents, one's own and others'.
  const makesAgents = useMakesAgents();
  const [layout, setLayout] = useAgentLayout();
  const directory = useAgentDirectory(
    connection.scope,
    snapshot.agents.map((agent) => `${agent.pubkey} ${agent.name}`).join(),
  );
  const others = othersAgents(directory, snapshot.agents, connection.viewer);
  const [otherKey, setOtherKey] = useState<string>();
  const other = selected
    ? undefined
    : others.find((agent) => agent.pubkey === otherKey);
  // The open panel's unsaved edits, asked about before it is replaced or closed.
  const [unsaved, reportUnsaved] = useAgentSaveReports();
  const [leaving, setLeaving] = useState<{
    pubkey: string | undefined;
    then: (() => void) | undefined;
  }>();
  // The prompt is stale once nothing is left to discard behind it.
  if (leaving && !unsaved.dirty) setLeaving(undefined);
  // Choosing another agent or none asks first, as switching sections does,
  // and returns false while the current one stays.
  const browse = (pubkey?: string, then?: () => void) => {
    const leaves = pubkey !== selectedKey;
    if (leaves && (unsaved.saving || unsaved.dirty)) {
      if (!unsaved.saving) setLeaving({ pubkey, then });
      return false;
    }
    setSelectedKey(pubkey);
    setOtherKey(undefined);
    then?.();
    return true;
  };
  const build = (pubkey: string) => browse(pubkey);
  // Removing an agent closes only its own panel, without asking.
  const removed = (pubkey: string) =>
    setSelectedKey((key) => (key === pubkey ? undefined : key));
  // Focus inside the panel goes with it, so the closed agent's card takes it
  // once the close goes ahead. Focus elsewhere stays.
  const profileSide = useRef<HTMLElement>(null);
  const closePanel = () => {
    const pubkey = selectedKey;
    const focus = document.activeElement;
    const inside =
      focus === document.body || profileSide.current?.contains(focus);
    return browse(
      undefined,
      inside
        ? () => focusCard(document.getElementById("agents-yours"), pubkey)
        : undefined,
    );
  };
  // The shell's right toggle closes the profile pane, and reopens the last
  // agent's.
  const lastKey = useRef<string>(undefined);
  if (selectedKey) lastKey.current = selectedKey;
  const profileOpen = tab === "yours" && !!(selected || other);
  const reopen =
    tab === "yours" && !selected ? find(lastKey.current) : undefined;
  useShellPane({
    available: profileOpen || !!reopen,
    open: profileOpen,
    toggle: () => {
      if (profileOpen) closePanel();
      else if (reopen) browse(reopen.pubkey);
    },
  });
  // Teams are shared by every community; this one shows each with a member
  // here, or with none in any community. A synced team always shows in its
  // home, and elsewhere only with a member there or while it has none.
  const teams = visibleTeams(agents);
  // Only a team still saved or being deleted, or one being made, keeps its
  // editor open.
  const editing =
    editingTeam === "new" ||
    editingTeam === removing?.id ||
    teams.some((team) => team.id === editingTeam)
      ? editingTeam
      : undefined;
  // Leaving the editor drops its unsaved edits, so one with them asks first,
  // as an agent's panel does; the leave waits in `leavingTeam` until Discard
  // changes. The editor reports them through `onTeamBusy` below.
  const teamDirty = useRef(false);
  const [leavingTeam, setLeavingTeam] = useState<{ then(): void }>();
  const leaveTeam = (then: () => void) => {
    if (teamDirty.current) setLeavingTeam({ then });
    else then();
  };
  // Leaving Teams drops the editor, whose unsaved draft goes with it.
  const changeTab = (next: Tab) => {
    if (next === "teams") setTab(next);
    else
      leaveTeam(() => {
        setEditingTeam(undefined);
        setTab(next);
      });
  };
  // Opened for one of your agents, such as from a card sent in chat, or on
  // its Memory tab, such as from a plugin showing its memory.
  const routedMemory =
    routed && navigation.target.kind === "page"
      ? agentMemoryRoute(navigation.target.route?.params)
      : undefined;
  const routedAgent =
    routed && navigation.target.kind === "page"
      ? (agentRoute(navigation.target.route?.params) ?? routedMemory)
      : undefined;
  const routedEntry = navigation?.entryId;
  // Opened for one of your teams, such as from a version link.
  const routedTeam =
    routed && navigation.target.kind === "page"
      ? teamRoute(navigation.target.route?.params)
      : undefined;
  // Opened on Your teams, such as from a plugin offering to add a team.
  const routedTeams =
    routed &&
    navigation.target.kind === "page" &&
    teamsTabRoute(navigation.target.route?.params);
  // An editor with unsaved edits or a Save running, which Back leaves open
  // as it leaves an agent's panel.
  const teamBusy = useRef(false);
  const onTeamBusy = useCallback((busy: boolean, dirty: boolean) => {
    teamBusy.current = busy;
    teamDirty.current = dirty;
    // The prompt is stale once nothing is left to discard behind it.
    if (!dirty) setLeavingTeam(undefined);
  }, []);
  // Opening a team is a visit Back and Forward move between, and closing its
  // editor ends the visit.
  const editTeam = (id: string | undefined) => {
    if (
      !navigation ||
      !navigator ||
      navigation.signal.aborted ||
      navigation.target.kind !== "page" ||
      navigator.snapshot().entry.id !== navigation.entryId ||
      id === "new"
    ) {
      setEditingTeam(id);
      return;
    }
    // The team already routed here, as after Keep editing, has no new visit
    // to open, so it opens as Back would have opened it.
    if (id && id === routedTeam) {
      browse(undefined, () => {
        setTab("teams");
        setEditingTeam(id);
      });
      return;
    }
    const page = agentProviderTarget(navigation.target);
    if (id) {
      void navigator.open({
        ...page,
        route: { version: 1, params: { team: id } },
      });
      return;
    }
    // The editor closes here, as the route won't close a busy one, and its
    // visits end too; the team Back reached, if another, opens in its place.
    const closing = editingTeam ?? routedTeam;
    setEditingTeam(routedTeam === closing ? undefined : routedTeam);
    if (closing) endTeamVisits(closing);
  };
  // Ends a team's visits in this page's account and community, and nothing
  // else: a Save that finishes after its editor went away still ends them.
  const endTeamVisits = (id: string) => {
    if (!navigator || navigation?.target.kind !== "page" || id === "new")
      return;
    const page = agentProviderTarget(navigation.target);
    const pageKey = targetKey(page);
    navigator.dismiss(
      (visit) =>
        visit.kind === "page" &&
        teamRoute(visit.route?.params) === id &&
        targetKey(agentProviderTarget(visit)) === pageKey,
      page,
    );
  };
  // Read as a team's visit arrives, or as a held leave runs, not a reason
  // to apply them again.
  const leave = useRef({ browse, editingTeam, editTeam, selectedKey, unsaved });
  leave.current = { browse, editingTeam, editTeam, selectedKey, unsaved };
  useEffect(() => {
    if (!routedEntry) return;
    const { browse, editingTeam } = leave.current;
    if (!routedTeam) {
      // Back past a team's visit closes its editor; a new team has none.
      if (!teamBusy.current)
        setEditingTeam((open) => (open === "new" ? open : undefined));
      return;
    }
    // Another team's visit leaves a busy editor open too; its own versions
    // still open in it.
    if (teamBusy.current && editingTeam !== routedTeam) return;
    // An agent's unsaved edits are asked about first, as choosing another is.
    browse(undefined, () => {
      setTab("teams");
      setEditingTeam(routedTeam);
    });
  }, [routedTeam, routedEntry]);
  useEffect(() => {
    // Back to an agent's visit leaves a busy team editor open too, and
    // another agent's visit leaves a running save or restart open, so its
    // failure still shows.
    if (!routedAgent || !routedEntry || teamBusy.current) return;
    const { browse, selectedKey, unsaved } = leave.current;
    if (unsaved.saving && routedAgent !== selectedKey) return;
    // Another agent's unsaved edits are asked about first, as choosing it is.
    browse(routedAgent, () => {
      setEditingTeam(undefined);
      setTab("yours");
    });
  }, [routedAgent, routedEntry]);
  useEffect(() => {
    if (!routedTeams || !routedEntry) return;
    // An agent's unsaved edits are asked about first, as choosing a team is.
    leave.current.browse(undefined, () => {
      setTab("teams");
    });
  }, [routedTeams, routedEntry]);
  const newAgentAction = (
    <NewButton
      disabled={snapshot.status !== "ready" || !types.length}
      label="New agent"
      onClick={() => setCreating(true)}
      ref={newAgentButton}
    />
  );
  const newTeamAction = (
    <NewButton
      disabled={snapshot.status !== "ready"}
      label="New team"
      onClick={() => setEditingTeam("new")}
      ref={newAgentButton}
    />
  );
  const emptyTab = (icon: ReactNode, title: string, description: string) => (
    <div style={{ gridColumn: "1 / -1" }}>
      <EmptyState icon={icon} title={title} description={description} />
    </div>
  );
  const noAgents =
    snapshot.status === "ready" &&
    !snapshot.agents.length &&
    (!directory || !!directory.agents) &&
    !others.length &&
    emptyTab(
      <RobotIcon />,
      "No agents yet.",
      makesAgents
        ? "Create a new agent to work on tasks and respond to requests."
        : "Agents added to this community show up here.",
    );
  const noTeams =
    snapshot.status === "ready" &&
    !teams.length &&
    emptyTab(
      <TeamRobotsIcon />,
      "No teams yet.",
      "Create a new team to deploy several agents together.",
    );
  const yours = (() => {
    if (snapshot.status === "unavailable")
      return (
        <EmptyState
          icon="✦"
          title="Agents runs in the desktop app"
          description="Agent keys stay in the desktop app's native custody."
        />
      );
    if (snapshot.status === "error")
      return (
        <EmptyState
          icon="!"
          title="Agents could not load"
          description={snapshot.error ?? "Try again."}
        />
      );
    const reader: RowReader | undefined =
      connection.status === "ready"
        ? {
            session: connection.session,
            viewer: connection.viewer,
            menus: snapshot.agents.length > 0,
            openLink: (link) => {
              const target =
                connection.viewer &&
                connection.origin &&
                buzzLinkTarget(link, {
                  viewer: connection.viewer,
                  communityOrigin: connection.origin,
                });
              if (target) void navigator?.open(target);
            },
          }
        : undefined;
    const inventory = {
      rows:
        layout === "rows" && directory && reader
          ? { reader, listed: directory.agents ?? [] }
          : undefined,
      others: reader && (
        <OthersAgents
          agents={others}
          layout={layout}
          community={connection.origin?.replace(/^http/, "ws")}
          selected={other?.pubkey}
          onSelect={(pubkey) => browse(undefined, () => setOtherKey(pubkey))}
          reader={reader}
        />
      ),
      service: agents,
      agents: snapshot.agents,
      selected: selected?.pubkey,
      typeOf,
      onSelect: browse,
      onBuild: build,
      onRemoved: removed,
      busy: unsaved.saving,
      newAgent: noAgents,
    };
    const headed =
      inventory.rows && !noAgents ? (
        <AgentRowsHead menus={inventory.rows.reader.menus} />
      ) : null;
    return connection.status === "ready" ? (
      <>
        {headed}
        <AgentInventory
          session={connection.session}
          scope={connection.scope ?? ""}
          {...inventory}
        />
      </>
    ) : (
      <Inventory
        key={connection.scope}
        {...inventory}
        scope={connection.scope}
      />
    );
  })();

  const openSettings =
    navigator &&
    ((section: string) =>
      void navigator.open({ version: 1, kind: "settings", section }));
  // The version history of the agent shown, read from this visit's route only
  // when it is that agent's.
  const historyOf = (agent: string) => {
    if (
      !navigation ||
      !navigator ||
      navigation.signal.aborted ||
      navigator.snapshot().entry.id !== navigation.entryId
    )
      return;
    const page = navigation.target;
    if (page.kind !== "page") return;
    const params =
      agentRoute(page.route?.params) === agent ? page.route?.params : undefined;
    return historyPresentation(
      navigator,
      historyRoute(params, agentRoute),
      (selection) => historyTarget(page, { agent }, selection),
      historyActive(params, agentRoute),
    );
  };
  // This page opens only agents in its own list, and asks before leaving
  // unsaved edits.
  const canOpenOwned = (target: string) => !!find(profileKey(target));
  const openOwned = (target: string) => {
    const pubkey = profileKey(target);
    return !!find(pubkey) && browse(pubkey);
  };
  const notice = (pubkey: string, hidden?: boolean) =>
    connection.status === "ready" ? (
      <ProfileArchiveNotice
        session={connection.session}
        pubkey={pubkey}
        canOpen={canOpenOwned}
        open={openOwned}
        hidden={hidden}
      />
    ) : undefined;
  const openConversation = useMemo(
    () =>
      conversationOpener(
        navigator,
        connection.viewer && connection.origin
          ? { viewer: connection.viewer, communityOrigin: connection.origin }
          : undefined,
      ),
    [navigator, connection.viewer, connection.origin],
  );
  const panel = selected ? (
    selected.unfinished || selected.place === "elsewhere" ? (
      <AgentPeek
        key={selected.pubkey}
        agents={agents}
        agent={selected}
        type={typeOf(selected)}
        channels={channels}
        onClose={closePanel}
        onRemoved={() => removed(selected.pubkey)}
        openSettings={openSettings}
        notice={notice(selected.pubkey)}
      />
    ) : (
      <AgentDetails
        historyPresentation={historyOf(selected.pubkey)}
        communities={communities}
        messageAction={(variant) => (
          <AgentMessageButton
            variant={variant}
            pubkey={selected.pubkey}
            relay={relay}
            navigator={navigator}
            navigation={navigation}
          />
        )}
        key={selected.pubkey}
        memoryRequest={
          routedMemory === selected.pubkey ? routedEntry : undefined
        }
        agents={agents}
        agent={selected}
        type={typeOf(selected)}
        types={types}
        archives={
          connection.status === "ready"
            ? connection.session.archives
            : undefined
        }
        channels={channels}
        memories={
          connection.status === "ready"
            ? connection.session.agentMemories
            : undefined
        }
        memoryLinks={
          connection.status === "ready"
            ? {
                session: connection.session,
                registry: linkRenderers,
                open(url) {
                  if (
                    !navigator ||
                    !navigation ||
                    navigation.signal.aborted ||
                    navigator.snapshot().entry.id !== navigation.entryId ||
                    !connection.viewer ||
                    !connection.origin
                  )
                    return false;
                  const target = buzzLinkTarget(url, {
                    viewer: connection.viewer,
                    communityOrigin: connection.origin,
                  });
                  if (!target) return false;
                  void navigator.open(target);
                  return true;
                },
              }
            : undefined
        }
        onRemoved={() => removed(selected.pubkey)}
        openLink={openOwned}
        canOpenLink={canOpenOwned}
        notice={
          connection.status === "ready"
            ? (hidden) => notice(selected.pubkey, hidden)
            : undefined
        }
        openSettings={openSettings}
        openConversation={openConversation}
      />
    )
  ) : undefined;
  const body = (
    <div className={`${styles.inventory} ${own.inventory}`}>
      <div className={`${styles.content} ${own.content}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            variant="capsule"
            label="Agent tabs"
            value={tab}
            onValueChange={changeTab}
            // Each tab shows how many it lists once they are read, and keeps
            // its plain name.
            items={TABS.filter(
              (item) =>
                item.value === "yours" ||
                (item.value === "teams" &&
                  (makesAgents || snapshot.agents.length > 0)),
            ).map((item) => ({
              ...item,
              trailing:
                snapshot.status === "ready" ? (
                  <span
                    aria-hidden="true"
                    style={{
                      marginInlineStart: "var(--space-1)",
                      color: "var(--text-subtle)",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {item.value === "teams"
                      ? teams.length
                      : snapshot.agents.length + others.length}
                  </span>
                ) : undefined,
            }))}
          />
          {!(tab === "teams" && editing) &&
            !(tab === "yours" && creating) &&
            (tab === "teams" ? (
              newTeamAction
            ) : (
              <div className="flex items-center gap-3">
                {directory && (
                  <AgentLayoutSwitch layout={layout} onChange={setLayout} />
                )}
                {makesAgents && newAgentAction}
              </div>
            ))}
        </div>
        <section
          id={`agents-${tab}`}
          role="tabpanel"
          aria-labelledby={`agents-${tab}-tab`}
        >
          {card ? (
            <AgentCardCreate
              inline
              key={`${routedEntry}:${card}`}
              card={card}
              agents={agents}
              types={types}
              community={
                connection.status === "ready" ? connection.origin : undefined
              }
              onClose={closeCard}
              onCreated={(agent) => {
                closeCard();
                changeTab("yours");
                build(agent.pubkey);
              }}
            />
          ) : tab === "yours" ? (
            creating ? (
              <AgentCreateDialog
                inline
                agents={agents}
                types={types}
                community={
                  connection.status === "ready" ? connection.origin : undefined
                }
                onClose={() => setCreating(false)}
                onCreated={(agent) => {
                  setCreating(false);
                  build(agent.pubkey);
                }}
                openSettings={openSettings}
              />
            ) : (
              <div className="grid gap-6">
                {yours}
                {directory?.error && (
                  <p role="alert" className="m-0 text-body-sm text-danger">
                    {directory.error}
                  </p>
                )}
              </div>
            )
          ) : (
            <Teams
              agents={agents}
              session={
                connection.status === "ready" ? connection.session : undefined
              }
              saved={snapshot.agents.filter(
                (agent) => agent.place !== "elsewhere" && !agent.unfinished,
              )}
              teams={teams}
              editing={editing}
              removing={removing}
              onEdit={editTeam}
              // Closing drops the editor's unsaved edits, so it asks first;
              // a leave the prompt held closes through the latest `editTeam`,
              // as the visit it would end may have moved on meanwhile.
              onDone={() => leaveTeam(() => leave.current.editTeam(undefined))}
              onRemove={removeTeam}
              onSaved={endTeamVisits}
              onBusy={onTeamBusy}
              newTeam={noTeams}
            />
          )}
        </section>
      </div>
    </div>
  );

  return (
    <div className="h-full min-h-0">
      <div
        ref={split.ref}
        style={split.style}
        className={styles.browse}
        data-side={(panel || other) && tab === "yours" ? "" : undefined}
      >
        <div className={styles.main}>
          <Panel flat aria-label="Agents">
            <div className="flex h-full min-h-0 flex-col">
              <PanelHeader
                title={
                  <Tabs
                    variant="navigation"
                    label="Agents header"
                    value="agents"
                    onValueChange={() => {}}
                    showSelection={false}
                    items={[
                      {
                        value: "agents",
                        label: "Agents",
                        icon: <RobotIcon size="1rem" />,
                      },
                    ]}
                  />
                }
              />
              <div className="min-h-0 flex-1">{body}</div>
            </div>
          </Panel>
        </div>
        {/* Someone else's agent opens the profile it has everywhere. */}
        {other && tab === "yours" && (
          <aside className={`${styles.side} ${own.side}`}>
            {split.handle}
            <Panel flat aria-label="Agent profile">
              <PanelWorkspace
                focusOnMount={false}
                value={other.pubkey}
                select={() => {}}
                items={[
                  {
                    id: other.pubkey,
                    label: other.name,
                    close: closePanel,
                    content: (
                      <ProfilePanel
                        key={other.pubkey}
                        target={profileTarget(other.pubkey) ?? other.pubkey}
                        relay={relay}
                        {...(navigator && { navigation: navigator })}
                        agents={agents}
                        communities={communities}
                        linkRenderers={linkRenderers}
                        close={closePanel}
                      />
                    ),
                  },
                ]}
              />
            </Panel>
          </aside>
        )}
        {panel && selected && (
          <aside
            ref={profileSide}
            className={`${styles.side} ${own.side}`}
            hidden={tab !== "yours"}
          >
            {split.handle}
            <Panel flat aria-label="Agent profile">
              <PaneShownScope shown={tab === "yours"}>
                <PanelWorkspace
                  focusOnMount={false}
                  adoptSelection={selected.pubkey}
                  value={selected.pubkey}
                  select={() => {}}
                  items={[
                    {
                      id: selected.pubkey,
                      label: selected.name,
                      content: (
                        <AgentSaveState value={reportUnsaved}>
                          {panel}
                        </AgentSaveState>
                      ),
                      close: closePanel,
                    },
                  ]}
                />
              </PaneShownScope>
            </Panel>
          </aside>
        )}
      </div>
      {leaving && selected && (
        <DiscardChanges
          description={`Your unsaved changes to ${selected.name} will be lost.`}
          onKeep={() => setLeaving(undefined)}
          onDiscard={() => {
            setLeaving(undefined);
            setSelectedKey(leaving.pubkey);
            setOtherKey(undefined);
            leaving.then?.();
          }}
        />
      )}
      {leavingTeam && editing && (
        <DiscardChanges
          description={
            editing === "new"
              ? "Your new team will be lost."
              : `Your unsaved changes to ${
                  teams.find((team) => team.id === editing)?.name ?? "this team"
                } will be lost.`
          }
          onKeep={() => setLeavingTeam(undefined)}
          onDiscard={() => {
            setLeavingTeam(undefined);
            leavingTeam.then();
          }}
        />
      )}
      {providerKey && (
        <ProviderDialog
          type={types.find((type) => type.key === providerKey)}
          finalFocus={newAgentButton}
          visit={routed}
          onClose={() => setProviderKey(undefined)}
        />
      )}
    </div>
  );
}
