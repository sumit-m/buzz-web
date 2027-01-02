import { createAgentMemories } from "../../features/agents/memory";
import {
  createRelaySession,
  type RelaySession,
} from "../../features/relay/session";
import { profileTarget } from "../../features/profiles/target";
// @vitest-environment jsdom
// LOCAL DIVERGENCE (buzz-web): the web client\'s own Agents page
// (web/app/agents-page), by upstream\'s tests of what the two share.
import "@testing-library/jest-dom/vitest";
import closeRequest from "../../../src-tauri/src/close-request.js?raw";
import {
  noAvatarSources,
  stubAvatarBrowserApis,
} from "../../features/agents/avatar-testing";
stubAvatarBrowserApis();
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  Agent,
  AgentCreateProps,
  AgentProviderSnapshot,
  AgentViewProps,
  Agents,
  AgentsSnapshot,
  RegisteredAgentType,
  TeamChange,
  FoundAgents,
  TeamPort,
} from "../../features/agents/service";
import type { PortableAgent } from "../../features/agents/native";
import type { SyncState } from "../../features/agents/team-migration";
import { localStore } from "../../features/agents/state";
import {
  chooseDefaultAgent,
  setDefaultAgent,
} from "../../features/solo/default-agent";
import { writeView } from "../../shared/view-state";
import type { RelayData } from "../../features/relay/service";
import { keypair, signed } from "../../features/relay/testing";
import type { CommunityReader } from "../../features/communities/service";
import {
  createNavigationController,
  type Navigation,
} from "../../features/navigation/controller";
import { createMemoryHistory } from "../../features/navigation/history";
import type { PageNavigation } from "../../features/navigation/service";
import type { OpenTarget } from "../../features/navigation/targets";
import { PlugIcon, RobotIcon } from "../../shared/design-system/icons";
import { useAgentSaveState } from "../../features/agents/AgentSaveButton";
import { provideAgentDirectory } from "../../../web/app/agent-directory";
import { AgentsPage } from "../../../web/app/agents-page/AgentsPage";

vi.mock("../../features/profiles/avatar-upload", async (actual) => ({
  ...(await actual<typeof import("../../features/profiles/avatar-upload")>()),
  paintEmojiAvatar: vi.fn(),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const agent = (name: string, n: number): Agent => ({
  key: String(n).repeat(64),
  pubkey: String(n).repeat(64),
  name,
  type: "test/echo",
  owner: "f".repeat(64),
  relay: "wss://relay.example",
  place: "here",
  config: { reply: `${name} says hi` },
  skipped: {},
  timers: {},
  attentionEnabled: true,
  attention: {
    "interest/default": {
      slug: "interest/default",
      modifiedAt: 1,
      value: { type: "interest", instructions: "Help." },
    },
    "watch/hourly": {
      slug: "watch/hourly",
      modifiedAt: 1,
      value: {
        type: "timer",
        interest_id: "default",
        prompt: "Check in",
        enabled: true,
        interval_secs: 3600,
        armed_at: 1,
        max_occurrences: null,
        expires_at: null,
      },
    },
  },
});

const portable: PortableAgent[] = [
  {
    source: "harness",
    pubkey: "a".repeat(64),
    name: "Ada",
    relay: "wss://relay.example",
  },
  {
    source: "installed",
    pubkey: "b".repeat(64),
    name: "Bea",
    picture: "https://old.example/media/b.png",
    relay: "",
  },
];

function provider(
  initial: AgentProviderSnapshot["readiness"],
  DialogBody: (props: { onClose(): void }) => ReactNode = () => (
    <p>Provider controls</p>
  ),
  attentionLabel = "Set up provider",
) {
  let state: AgentProviderSnapshot =
    initial === "attention"
      ? { readiness: initial, attentionLabel }
      : { readiness: initial };
  let attentionAction: (() => void) | undefined;
  const listeners = new Set<() => void>();
  const check = vi.fn(async () => undefined);
  return {
    contribution: {
      snapshot: () => state,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      check,
      get attentionAction() {
        return attentionAction;
      },
      DialogBody,
    },
    check,
    set(next: AgentProviderSnapshot) {
      state = next;
      for (const listener of listeners) listener();
    },
    setAttentionAction(next: (() => void) | undefined) {
      attentionAction = next;
    },
  };
}

function setup(
  saved: Agent[],
  {
    shown = true,
    scope = undefined as string | undefined,
    model = false,
    status = "ready" as AgentsSnapshot["status"],
    more = [] as RegisteredAgentType[],
    dirtySettings = false,
    busyRun = undefined as (() => Promise<void>) | undefined,
    found = portable as readonly PortableAgent[],
    warnings = [] as readonly string[],
    discover = async (): Promise<FoundAgents> => ({
      agents: found,
      teams: [],
      warnings,
      here: [],
    }),
    page = {} as {
      navigation?: PageNavigation;
      navigator?: Navigation;
      communities?: CommunityReader;
    },
    teams = [] as AgentsSnapshot["teams"],
    setupErrorAction = undefined as RegisteredAgentType["SetupErrorAction"],
    linkTab = false,
  } = {},
) {
  let snapshot: AgentsSnapshot = {
    status,
    agents: saved,
    running: saved,
    interrupted: [],
    teams,
  };
  const listeners = new Set<() => void>();
  const echoProvider = provider("ready", ({ onClose }) => (
    <>
      <p>Echo controls</p>
      <button type="button" onClick={onClose}>
        Save defaults
      </button>
    </>
  ));
  const DirtySettings = ({ agent, save, settingsHost }: AgentViewProps) => {
    const saved = (agent.config as { reply: string }).reply;
    const [reply, setReply] = useState(saved);
    const [error, setError] = useState("");
    const pendingSave = settingsHost?.pendingSave;
    // As real settings tabs do through AgentSaveButton.
    useAgentSaveState(reply !== saved, false);
    return settingsHost ? (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          void save({ reply }).catch((reason: unknown) =>
            setError(String(reason instanceof Error ? reason.message : reason)),
          );
        }}
      >
        {settingsHost.typeControl?.(true)}
        <p>Provider settings</p>
        <label>
          Reply
          <input
            value={reply}
            onChange={(event) => setReply(event.target.value)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={!pendingSave}>
          Save
        </button>
      </form>
    ) : (
      <p>Provider settings</p>
    );
  };
  // Runs work as Restart agent does, holding the panel while it runs.
  const BusySettings = () => {
    const [running, setRunning] = useState(false);
    const [error, setError] = useState("");
    useAgentSaveState(false, running);
    return (
      <>
        {error && <p role="alert">{error}</p>}
        <button
          type="button"
          disabled={running}
          onClick={() => {
            setError("");
            setRunning(true);
            busyRun?.()
              .catch((reason: unknown) => setError(String(reason)))
              .finally(() => setRunning(false));
          }}
        >
          Run
        </button>
      </>
    );
  };
  const tabs = busyRun
    ? [
        {
          id: "settings",
          title: "Settings",
          role: "settings" as const,
          component: BusySettings,
        },
      ]
    : dirtySettings
      ? [
          {
            id: "settings",
            title: "Settings",
            role: "settings" as const,
            component: DirtySettings,
          },
        ]
      : [{ id: "reply", title: "Reply", component: () => <p>Reply tab</p> }];
  const type = {
    key: "test/echo",
    pluginId: "test",
    revision: "1",
    id: "echo",
    title: "Echo",
    icon: RobotIcon,
    description: "Says its line.",
    migrationWarning: "Anything Echo left running will stop.",
    defaults: () => ({ config: { reply: "" } }),
    summary: (item: Agent) => (item.config as { reply: string }).reply,
    Peek: ({ agent }: { agent: Agent }) => <p>Peek of {agent.name}</p>,
    CreateModel: model
      ? ({
          agent,
          openSettings,
          config,
          onChange,
          disabled,
        }: AgentCreateProps<{ reply: string }>) => (
          <>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...config, reply: "New model" })}
            >
              Change model
            </button>
            <button type="button" onClick={openSettings}>
              Model settings for {agent?.name}
            </button>
          </>
        )
      : undefined,
    SetupErrorAction: setupErrorAction,
    provider: echoProvider.contribution,
    tabs,
    Create: ({
      config,
      onChange,
    }: {
      config: { reply: string };
      onChange(config: { reply: string }): void;
    }) => (
      <input
        aria-label="Reply"
        value={config.reply}
        onChange={(event) => onChange({ reply: event.target.value })}
      />
    ),
  } as unknown as RegisteredAgentType;
  const created = agent("Nova", 3);
  const types = [type, ...more];
  // Local teams kept from moving by their editor.
  const held = new Set<string>();
  const agents = {
    types: () => types,
    snapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    find: (pubkey: string) => snapshot.agents.find((a) => a.pubkey === pubkey),
    relay: () => undefined,
    handle: () => undefined,
    canConnectExternal: () => false,
    connectExternal: vi.fn(),
    sessionState: () => "unavailable" as const,
    session: vi.fn(async () => {}),
    register: vi.fn(),
    addTool: vi.fn(),
    createToolOperation: vi.fn(() => {
      throw new Error("No operation provider in this fixture");
    }),
    addInstructions: vi.fn(),
    tools: () => [],
    create: vi.fn(async () => {
      // `shown: false`: it was made for a community no longer selected.
      if (!shown) return created;
      snapshot = { ...snapshot, agents: [...snapshot.agents, created] };
      for (const listener of listeners) listener();
      return created;
    }),
    finish: vi.fn(async (_: string) => created),
    portable: vi.fn(discover),
    port: vi.fn(async () => ({ agent: created, notes: [] })),
    portTeam: vi.fn(
      async (): Promise<TeamPort> => ({
        imported: [],
        failed: [],
        elsewhere: [],
        foreign: [],
      }),
    ),
    save: vi.fn(async () => {}),
    previewRetype: vi.fn<Agents["previewRetype"]>(
      () =>
        ({
          config: { endpoint: "wss://relay.example" },
          moved: [],
          dropped: ["workspace"],
          settings: [
            {
              id: "model",
              label: "Model",
              outcome: "reset",
            },
            {
              id: "thinking",
              label: "Thinking",
              outcome: "dropped",
            },
          ],
        }) as const,
    ),
    retype: vi.fn<Agents["retype"]>(async (pubkey, typeKey, change, base) => {
      const current = snapshot.agents.find((saved) => saved.pubkey === pubkey);
      if (base && base.settings !== current?.configBase?.settings)
        throw new Error(
          "The agent’s settings changed while changing harnesses.",
        );
      const changed = snapshot.agents.map((saved) =>
        saved.pubkey === pubkey
          ? { ...saved, type: typeKey, config: change?.config ?? {} }
          : saved,
      );
      snapshot = { ...snapshot, agents: changed, running: changed };
      for (const listener of listeners) listener();
      return ["workspace"] as const;
    }),
    remove: vi.fn(async (_pubkey: string): Promise<void> => {}),
    unarchive: vi.fn(async (): Promise<string | undefined> => undefined),
    interruptible: () => false,
    hostedInstructions: () => undefined,
    hostedAttention: () => undefined,
    callHostedTool: () => Promise.reject(new Error("unused")),
    interrupt: vi.fn(async () => false),
    assignConversationFolder: vi.fn(async () => "/folder"),
    conversationFolder: () => undefined,
    setConversationInstructions: vi.fn(async () => {}),
    conversationInstructions: async () => undefined,
    setConversationSections: vi.fn(async () => {}),
    conversationSections: async () => undefined,
    note: () => false,
    classifier: () => "unavailable",
    saveTeam: vi.fn(async (change: TeamChange) => {
      const team = { ...change, id: change.id ?? "team-1" };
      snapshot = {
        ...snapshot,
        teams: [...snapshot.teams.filter((t) => t.id !== team.id), team],
      };
      for (const listener of listeners) listener();
      return team;
    }),
    // The selected community, where each hosted agent was picked, syncs teams
    // and is every synced team's home.
    teamHere: vi.fn(
      ({ id }: Pick<TeamChange, "id" | "draft">, _community?: string) =>
        !id || !!snapshot.teams.find((team) => team.id === id)?.revision,
    ),
    teamSync: vi.fn(
      (id: string): SyncState =>
        snapshot.teams.find((team) => team.id === id)?.revision
          ? { synced: "wss://relay.example" }
          : { local: undefined },
    ),
    agentSync: vi.fn((): SyncState | undefined => undefined),
    holdTeam: vi.fn((id: string) => {
      held.add(id);
      return () => held.delete(id);
    }),
    core: vi.fn(async () => undefined),
    importTeam: async () => {
      throw new Error("Not in the web client");
    },
    recordTeamListing: async () => {},
    removeTeam: vi.fn(async (id: string) => {
      snapshot = {
        ...snapshot,
        teams: snapshot.teams.filter((t) => t.id !== id),
      };
      for (const listener of listeners) listener();
    }),
    attentionProviders: () => [],
    presentWatch: () => undefined,
    addAttentionSource: vi.fn(),
    storage: localStore(),
    resumeInterrupted: vi.fn(),
    dismissInterrupted: vi.fn(),
    interruptedTurns: () => [],
    interruptedBySwitch: () => false,
    readInterrupted: async () => [],
    wake: vi.fn(),
    memberships: vi.fn(
      (_pubkey: string): ReturnType<Agents["memberships"]> => [],
    ),
    forget: vi.fn(),
    removeFromDevice: vi.fn(),
    promotions: async () => ({ count: 0, complete: true }),
    removeFromBuzz: vi.fn(),
    joinable: (): readonly Agent[] => [],
    join: vi.fn(),
    ensure: vi.fn(),
    leave: vi.fn(),
    creationRequests: () => [],
    dismissCreation: vi.fn(),
    approveCreation: vi.fn(),
    updateRequests: () => [],
    dismissUpdate: vi.fn(),
    approveUpdate: vi.fn(),
    registerHook: vi.fn(),
    dispatchHook: vi.fn(async () => undefined),
    configHistory: () => undefined,
    teamHistory: () => undefined,
    teamUpdateRequests: () => [],
    dismissTeamUpdate: vi.fn(),
    approveTeamUpdate: vi.fn(async () => {}),
    registerAvatarSource: vi.fn(),
    avatarSources: noAvatarSources.avatarSources,
    addedTabs: () =>
      linkTab
        ? [
            {
              id: "link",
              key: "link",
              pluginId: "test",
              revision: "1",
              title: "Link",
              component: ({
                canOpen,
              }: {
                canOpen?: ((target: string) => boolean) | undefined;
              }) => (
                <>
                  <p>
                    Agent{" "}
                    {String(canOpen?.(profileTarget("2".repeat(64)) ?? ""))}
                  </p>
                  <p>
                    Person{" "}
                    {String(canOpen?.(profileTarget("9".repeat(64)) ?? ""))}
                  </p>
                </>
              ),
            },
          ]
        : [],
    registerTab: () => {},
    controlAttention: () => {},
    memoryEditable: () => false,
    writeMemory: async () => ({ saved: false, problem: "unreadable" }),
    deleteMemory: async () => ({ deleted: false, problem: "unreadable" }),
    recommend: () => {},
    gatewayHarnesses: () => {},
    registerModelRouter: () => {},
    registerSessionRouter: () => {},
    registerExecution: () => {},
    bindExecution: async () => {},
    executionBinding: () => undefined,
    inspectExecution: async () => undefined,
    startsProtected: async () => false,
    execution: async () => undefined,
    harness: {} as Agents["harness"],
    subscribeSteps: () => () => {},
    protectedBy: async () => [],
    releaseProtection: async () => {},
    isReady: () => true,
    whenReady: async () => {},
    switchable: () => false,
    switchableAgents: () => [],
    switchToAutomatic: async () => ({ previous: {} }),
    restartAgent: async () => {},
    reserveVoice: () => () => {},
    restoreSettings: async () => {},
    readNote: () => undefined,
    setNote: async () => {},
  } satisfies Agents;
  const disconnected = { status: "disconnected", generation: 0, scope };
  const relay = {
    snapshot: () => disconnected,
    subscribe: () => () => {},
  } as unknown as RelayData;
  const view = render(<AgentsPage agents={agents} relay={relay} {...page} />);
  const show = (next: Agent[]) => {
    snapshot = { ...snapshot, agents: next };
    for (const listener of listeners) listener();
  };
  const change = (patch: Partial<AgentsSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) listener();
  };
  /** Tells subscribers something changed, with the same snapshot. */
  const notify = () => {
    for (const listener of listeners) listener();
  };
  return {
    agents,
    echoProvider,
    types,
    show,
    change,
    notify,
    relay,
    held,
    ...view,
  };
}

it("opens settings for a selected agent beside the grid and follows the arrow keys", async () => {
  const user = userEvent.setup();
  setup([agent("Ada", 1), agent("Bo", 2)]);
  const grid = screen.getByRole("grid", { name: "Agents" });
  expect(within(grid).getByText("Ada says hi")).toBeInTheDocument();
  expect(screen.queryByText("Peek of Ada")).not.toBeInTheDocument();

  await user.click(within(grid).getByText("Ada"));
  expect(screen.getByRole("gridcell", { name: /Ada/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.getByRole("heading", { name: "Ada" })).toBeInTheDocument();
  const profilePane = screen.getByRole("region", { name: "Agent profile" });
  expect(screen.getByRole("region", { name: "Agents" })).not.toContainElement(
    profilePane,
  );
  expect(
    within(profilePane).getByRole("tablist", { name: "Panel tabs" }),
  ).toBeVisible();
  expect(screen.getByRole("tab", { name: "Reply" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(
    screen.queryByRole("button", { name: "Open" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Wakes on")).not.toBeInTheDocument();

  await user.keyboard("{ArrowRight}");
  expect(screen.getByRole("heading", { name: "Bo" })).toBeInTheDocument();
  expect(screen.getByRole("gridcell", { name: /Bo/ })).toHaveFocus();

  await user.keyboard("{Escape}");
  expect(screen.queryByRole("tab", { name: "Reply" })).not.toBeInTheDocument();
  expect(grid).toBeInTheDocument();
});

it("opens memory Buzz links in their community and rejects a retired page's callback", async () => {
  const user = userEvent.setup();
  const viewer = "f".repeat(64),
    channelId = "11111111-1111-4111-8111-111111111111",
    messageId = "e".repeat(64);
  const url = `buzz://message?channel=${channelId}&id=${messageId}`;
  // The relay names the linked channel, so its link isn't withheld.
  const relayKey = keypair();
  const metadata = signed(relayKey, {
    kind: 39000,
    content: "",
    tags: [["d", channelId], ["name", "open"], ["public"]],
  });
  const owner = createRelaySession({
    viewer,
    relayAuthor: relayKey.pubkey,
    query: async (filters) =>
      filters.some(
        (filter) =>
          filter.kinds?.includes(39000) && filter["#d"]?.includes(channelId),
      )
        ? [metadata]
        : [],
    media: () => undefined,
  });
  const memories = createAgentMemories(
    async () => ({
      entries: [
        { slug: "core", body: url, eventId: "b".repeat(64), createdAt: 1 },
      ],
      partial: false,
    }),
    viewer,
    () => true,
  );
  const signal = new AbortController();
  const target = {
    version: 1,
    kind: "page",
    pluginId: "buzz.agents",
    pageId: "agents",
    scope: null,
  } as const;
  let entryId = "agents";
  const open = vi.fn(async () => ({ status: "opened" as const }));
  const navigator = {
    snapshot: () => ({ entry: { id: entryId, target } }),
    open,
  } as unknown as Navigation;
  const navigation = {
    entryId,
    openingId: entryId,
    target,
    signal: signal.signal,
    position: () => undefined,
    savePosition() {},
  } as unknown as PageNavigation;
  const page = { navigation, navigator };
  const view = setup([agent("Ada", 1)]);
  const connection = {
    status: "ready",
    generation: 1,
    viewer,
    origin: "https://relay.example",
    scope: `https://relay.example:${viewer}`,
    session: { ...owner.session, agentMemories: memories.capability },
  };
  const relay = {
    snapshot: () => connection,
    subscribe: () => () => {},
  } as unknown as RelayData;
  try {
    view.rerender(<AgentsPage agents={view.agents} relay={relay} {...page} />);
    await user.click(screen.getByRole("gridcell", { name: /Ada/ }));
    await user.click(screen.getByRole("tab", { name: "Memory" }));
    await user.click(await screen.findByRole("button", { name: "core" }));
    const link = screen.getByRole("link", { name: url });
    await user.click(link);
    expect(open).toHaveBeenCalledExactlyOnceWith({
      version: 1,
      kind: "conversation",
      scope: { viewer, communityOrigin: "https://relay.example" },
      channelId,
      messageId,
      messageLink: true,
    });
    entryId = "another-page";
    await user.click(link);
    expect(open).toHaveBeenCalledTimes(1);
    entryId = "agents";
    signal.abort();
    await user.click(link);
    expect(open).toHaveBeenCalledTimes(1);
  } finally {
    view.unmount();
    owner.dispose();
  }
});

it("restores provider links and retires only that provider's visits after close guards permit it", async () => {
  const user = userEvent.setup();
  const base = {
    version: 1,
    kind: "page",
    pluginId: "buzz.agents",
    pageId: "agents",
    scope: null,
  } as const;
  const routed = {
    ...base,
    route: { version: 1, params: { provider: "test/echo" } },
  } as const;
  let current: { id: string; target: OpenTarget } = {
    id: "base",
    target: base,
  };
  const open = vi.fn(async () => ({ status: "opened" as const }));
  const dismiss = vi.fn();
  const navigator = {
    snapshot: () => ({ entry: current }),
    open,
    dismiss,
  } as unknown as Navigation;
  const request = (): PageNavigation => {
    const navigation = {
      entryId: current.id,
      openingId: current.id,
      target: current.target,
      signal: new AbortController().signal,
      focus: "content" as const,
      position: () => undefined,
      savePosition() {},
      forSession: () => navigation,
      passThrough: () => () => {},
      resolve: () => true,
      complete: () => true,
    };
    return navigation;
  };
  const pageView = (agents: Agents, relay: RelayData) => (
    <AgentsPage
      agents={agents}
      relay={relay}
      navigator={navigator}
      navigation={request()}
    />
  );
  const page = { navigator, navigation: request() };
  const view = setup([agent("Ada", 1)], { page });

  current = { id: "provider", target: routed };
  view.unmount();
  const restored = render(pageView(view.agents, view.relay));
  expect(await screen.findByRole("dialog", { name: "Echo" })).toBeVisible();

  current = { id: "base", target: base };
  restored.rerender(pageView(view.agents, view.relay));
  expect(screen.queryByRole("dialog", { name: "Echo" })).toBeNull();

  current = { id: "provider", target: routed };
  restored.rerender(pageView(view.agents, view.relay));
  act(() => view.echoProvider.set({ readiness: "ready", blocking: true }));
  await user.keyboard("{Escape}");
  expect(dismiss).not.toHaveBeenCalled();
  expect(await screen.findByRole("button", { name: "Close" })).toBeDisabled();
  act(() => view.echoProvider.set({ readiness: "ready" }));
  await user.click(await screen.findByRole("button", { name: "Close" }));
  expect(dismiss).toHaveBeenCalledOnce();
  const [matches, fallback] = dismiss.mock.calls[0] as unknown as [
    (target: OpenTarget) => boolean,
    OpenTarget,
  ];
  expect(fallback).toEqual(base);
  expect(matches(routed)).toBe(true);
  expect(matches(base)).toBe(false);
  expect(
    matches({
      ...routed,
      route: { version: 1, params: { provider: "test/other" } },
    }),
  ).toBe(false);
  const { scope: _scope, ...unscoped } = routed;
  expect(matches(unscoped)).toBe(false);
  expect(open).not.toHaveBeenCalled();
});

it("opens the agent a link names, on Your agents", async () => {
  const target = {
    version: 1,
    kind: "page",
    pluginId: "buzz.agents",
    pageId: "agents",
    scope: null,
    route: { version: 1, params: { agent: "2".repeat(64) } },
  } as const;
  const navigator = {
    snapshot: () => ({ entry: { id: "agent", target } }),
    open: vi.fn(async () => ({ status: "opened" as const })),
  } as unknown as Navigation;
  const navigation: PageNavigation = {
    entryId: "agent",
    openingId: "agent",
    target,
    signal: new AbortController().signal,
    focus: "content",
    position: () => undefined,
    savePosition() {},
    forSession: () => navigation,
    resolve: () => true,
    complete: () => true,
    passThrough: () => () => {},
  };
  setup([agent("Ada", 1), agent("Bea", 2)], {
    page: { navigator, navigation },
  });
  const profile = await screen.findByRole("region", { name: "Agent profile" });
  expect(within(profile).getAllByText("Bea").length).toBeGreaterThan(0);
  expect(within(profile).queryByText("Ada")).toBeNull();
});

it("shows an agent's picture in the grid and side panel", async () => {
  const user = userEvent.setup();
  const picture = "https://old.example/media/a.png";
  setup([{ ...agent("Ada", 1), picture }]);
  const pictures = () =>
    document.querySelectorAll(`img[src="${picture}"]`).length;
  expect(pictures()).toBe(1);
  await user.click(screen.getByRole("gridcell", { name: /Ada/ }));
  expect(pictures()).toBe(3);
  await user.keyboard("{Enter}");
  expect(screen.getByRole("grid")).toBeInTheDocument();
  expect(pictures()).toBe(3);
});

it("keeps a hosted agent picked for a new team while its community lists agents again", async () => {
  const user = userEvent.setup();
  const ada = agent("Ada", 1);
  const sky: Agent = { ...agent("Sky", 2), place: "hosted" };
  const { agents, show } = setup([ada, sky]);
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  );
  await user.click(screen.getByRole("button", { name: "New team" }));
  // LOCAL DIVERGENCE (buzz-web): New team opens the form, with no menu.
  await user.type(screen.getByRole("textbox", { name: "Name" }), "Crew");
  await user.click(screen.getByRole("checkbox", { name: "Ada" }));
  await user.click(screen.getByRole("checkbox", { name: "Sky" }));
  // The community reconnects and still syncs teams, but its hosted agents
  // are unlisted until their records are read again, so Save refuses Sky,
  // which still shows checked.
  act(() => show([ada]));
  expect(screen.getByRole("checkbox", { name: "Sky" })).toBeChecked();
  const refusal = "Can't tell yet whether Sky is in relay.example";
  agents.saveTeam.mockRejectedValueOnce(new Error(refusal));
  await user.click(screen.getByRole("button", { name: "Create team" }));
  const form = screen.getByRole("form", { name: "New team" });
  expect(await within(form).findByRole("alert")).toHaveTextContent(refusal);
  const draft = agents.saveTeam.mock.calls.at(-1)?.[0].draft;
  expect(agents.saveTeam).toHaveBeenLastCalledWith({
    draft: expect.any(String),
    name: "Crew",
    instructions: "",
    members: [ada.pubkey, sky.pubkey],
  });
  // Once they are, Sky is listed again, and Create keeps the draft.
  act(() => show([ada, sky]));
  expect(screen.getAllByRole("checkbox", { name: "Sky" })).toHaveLength(1);
  expect(screen.getByRole("checkbox", { name: "Sky" })).toBeChecked();
  await user.click(screen.getByRole("button", { name: "Create team" }));
  expect(agents.saveTeam).toHaveBeenLastCalledWith({
    draft,
    name: "Crew",
    instructions: "",
    members: [ada.pubkey, sky.pubkey],
  });
});

it("offers an open new team hosted agents once its community is known to sync teams", async () => {
  const user = userEvent.setup();
  const { agents, change } = setup([
    agent("Ada", 1),
    { ...agent("Sky", 2), place: "hosted" },
  ]);
  // A new team syncs here once the community's config channels are up.
  agents.teamHere.mockImplementation(
    ({ id }) => !id && !!agents.snapshot().syncsTeams,
  );
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  );
  await user.click(screen.getByRole("button", { name: "New team" }));
  // LOCAL DIVERGENCE (buzz-web): New team opens the form, with no menu.
  await user.type(screen.getByRole("textbox", { name: "Name" }), "Crew");
  await user.click(screen.getByRole("checkbox", { name: "Ada" }));
  expect(
    screen.queryByRole("checkbox", { name: "Sky" }),
  ).not.toBeInTheDocument();
  act(() => change({ syncsTeams: true }));
  expect(screen.getByRole("checkbox", { name: "Sky" })).not.toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Ada" })).toBeChecked();
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Crew");
});

it("lists a team's members missing from the owner's agents, so each can be removed", async () => {
  const user = userEvent.setup();
  const ada = agent("Ada", 1);
  const bo: Agent = { ...agent("Bo", 2), place: "elsewhere" };
  const deleted = "3".repeat(64);
  // Taken out of this community, and still in another.
  const left = "4".repeat(64);
  const team = {
    id: "crew",
    name: "Crew",
    instructions: "",
    members: [ada.pubkey, bo.pubkey, deleted, left],
    revision: "1",
  };
  const { agents, change } = setup([ada, bo], { teams: [team] });
  agents.memberships.mockImplementation((pubkey) =>
    pubkey === left
      ? [{ key: left, origin: "https://other.example", connected: true }]
      : [],
  );
  await user.click(
    // LOCAL DIVERGENCE (buzz-web): the tab reads Teams.
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  );
  await user.click(screen.getByRole("button", { name: "Crew" }));
  expect(screen.getByRole("checkbox", { name: "Bo" })).toBeChecked();
  expect(
    screen.queryByText(/in your other communities/),
  ).not.toBeInTheDocument();
  const gone = screen.getAllByRole("checkbox", { name: /^npub/ });
  expect(gone).toHaveLength(2);
  // Not said to be missing until the agent records are read.
  act(() => change({ syncsTeams: true }));
  expect(screen.queryByText("Not in your agents list")).not.toBeInTheDocument();
  act(() => change({ agentsRead: true }));
  for (const member of gone) {
    expect(member).toBeChecked();
    expect(member).toHaveAccessibleDescription("Not in your agents list");
    await user.click(member);
  }
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(agents.saveTeam).toHaveBeenLastCalledWith(
    expect.objectContaining({ opened: team, members: [ada.pubkey, bo.pubkey] }),
  );
});

it("closes the team editor when leaving Your teams", async () => {
  const user = userEvent.setup();
  const { agents } = setup([agent("Ada", 1)]);
  await act(() =>
    agents.saveTeam({ name: "Crew", instructions: "", members: [] }),
  );
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  );
  await user.click(screen.getByRole("button", { name: "Crew" }));
  expect(screen.getByRole("form", { name: "Edit Crew" })).toBeInTheDocument();
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Agents" },
    ),
  );
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  );
  expect(
    screen.queryByRole("form", { name: "Edit Crew" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Crew" })).toBeInTheDocument();
});

it("asks before dropping a new team with a name, and closes an empty one at once", async () => {
  const user = userEvent.setup();
  setup([agent("Ada", 1)]);
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  );
  const create = async () => {
    await user.click(screen.getByRole("button", { name: "New team" }));
    // LOCAL DIVERGENCE (buzz-web): New team opens the form, with no menu.
    expect(screen.getByRole("form", { name: "New team" })).toBeInTheDocument();
  };
  await create();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.queryByRole("form", { name: "New team" })).toBeNull();

  await create();
  await user.type(screen.getByRole("textbox", { name: "Name" }), "Crew");
  await user.keyboard("{Escape}");
  const asked = await screen.findByRole("alertdialog", {
    name: "Discard changes?",
  });
  expect(asked).toHaveTextContent("Your new team will be lost.");
  await user.click(
    within(asked).getByRole("button", { name: "Discard changes" }),
  );
  expect(screen.queryByRole("form", { name: "New team" })).toBeNull();
});

it("offers New team again when the team being edited disappears", async () => {
  const user = userEvent.setup();
  const { agents } = setup([agent("Ada", 1)]);
  await act(async () => {
    await agents.saveTeam({
      id: "crew",
      name: "Crew",
      instructions: "",
      members: [],
    });
    await agents.saveTeam({
      id: "gone",
      name: "Gone",
      instructions: "",
      members: [],
    });
  });
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  );
  await user.click(screen.getByRole("button", { name: "Gone" }));
  expect(
    screen.queryByRole("button", { name: "New team" }),
  ).not.toBeInTheDocument();
  await act(() => agents.removeTeam("gone"));
  expect(screen.getByRole("button", { name: "Crew" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "New team" })).toBeInTheDocument();
});

it("shows a synced team only where its members are, after switching communities", async () => {
  const user = userEvent.setup();
  const sky: Agent = { ...agent("Sky", 2), place: "hosted" };
  const { agents, show } = setup([agent("Ada", 1), sky], {
    teams: [
      {
        id: "sky",
        name: "Sky crew",
        instructions: "",
        members: [sky.pubkey],
        revision: "1",
      },
      {
        id: "empty",
        name: "Empty",
        instructions: "",
        members: [],
        revision: "1",
      },
      {
        id: "stale",
        name: "Stale",
        instructions: "",
        members: ["9".repeat(64)],
      },
    ],
  });
  const listed = () =>
    within(screen.getByRole("list", { name: "Teams" }))
      .getAllByRole("button")
      .map((card) => card.getAttribute("aria-label"));
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  );
  expect(listed()).toEqual(["Sky crew", "Empty", "Stale"]);
  await user.click(screen.getByRole("button", { name: "Sky crew" }));
  expect(
    screen.getByRole("form", { name: "Edit Sky crew" }),
  ).toBeInTheDocument();
  // Bo's community is no synced team's home.
  agents.teamHere.mockReturnValue(false);
  act(() => show([agent("Bo", 3)]));
  expect(
    screen.queryByRole("form", { name: "Edit Sky crew" }),
  ).not.toBeInTheDocument();
  expect(listed()).toEqual(["Empty", "Stale"]);
});

it("keeps a failed team delete in its dialog, and only there", async () => {
  const user = userEvent.setup();
  const { agents } = setup([agent("Ada", 1)], {
    teams: [
      {
        id: "crew",
        name: "Crew",
        instructions: "",
        members: ["9".repeat(64)],
        revision: "1",
      },
    ],
  });
  let fail!: (reason: Error) => void;
  agents.removeTeam.mockImplementationOnce(
    () =>
      new Promise<void>((_, reject) => {
        fail = reject;
      }),
  );
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  );
  await user.click(screen.getByRole("button", { name: "Crew" }));
  await user.click(screen.getByRole("button", { name: "Delete team" }));
  const dialog = await screen.findByRole("alertdialog", {
    name: "Delete Crew?",
  });
  await user.click(within(dialog).getByRole("button", { name: "Delete team" }));
  expect(agents.removeTeam).toHaveBeenCalledWith("crew");
  // While pending, neither Cancel nor Escape closes it or the editor.
  expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
  await user.keyboard("{Escape}");
  expect(dialog).toBeInTheDocument();
  expect(
    screen.getByRole("form", { name: "Edit Crew", hidden: true }),
  ).toBeInTheDocument();

  await act(async () =>
    fail(new Error("Connect to relay.example to delete this team")),
  );
  expect(await within(dialog).findByRole("alert")).toHaveTextContent(
    "Connect to relay.example to delete this team",
  );
  expect(screen.getAllByText(/^Connect to relay\.example/)).toHaveLength(1);
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(screen.queryByText(/^Connect to relay\.example/)).toBeNull();
  expect(screen.getByRole("form", { name: "Edit Crew" })).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Delete team" })).toHaveFocus(),
  );
});

it("keeps a local team's editor open through a failed delete, for a retry", async () => {
  const user = userEvent.setup();
  const ada = agent("Ada", 1);
  const crew = {
    id: "crew",
    name: "Crew",
    instructions: "",
    members: [ada.pubkey],
  };
  const { agents, change } = setup([ada], { teams: [crew] });
  let fail!: () => void;
  // As the service does: a local team leaves the list as its delete starts,
  // and comes back when the write fails.
  agents.removeTeam.mockImplementationOnce(async () => {
    change({ teams: [] });
    await new Promise<void>((resolve) => {
      fail = resolve;
    });
    change({ teams: [crew] });
    throw new Error("Could not save teams");
  });
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  );
  await user.click(screen.getByRole("button", { name: "Crew" }));
  await user.click(screen.getByRole("button", { name: "Delete team" }));
  const dialog = await screen.findByRole("alertdialog", {
    name: "Delete Crew?",
  });
  await user.click(within(dialog).getByRole("button", { name: "Delete team" }));
  expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
  expect(
    screen.getByRole("form", { name: "Edit Crew", hidden: true }),
  ).toBeInTheDocument();

  await act(async () => fail());
  expect(await within(dialog).findByRole("alert")).toHaveTextContent(
    "Could not save teams",
  );
  expect(dialog).toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "Delete team" }));
  expect(agents.removeTeam).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(screen.queryByRole("form", { name: "Edit Crew" })).toBeNull();
  await waitFor(() =>
    expect(
      within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
        "tab",
        { name: "Teams" },
      ),
    ).toHaveFocus(),
  );
});

it("closes a synced team's editor when its delete ends, before the team leaves the list", async () => {
  const user = userEvent.setup();
  const { agents, change } = setup([agent("Ada", 1)], {
    teams: [
      {
        id: "crew",
        name: "Crew",
        instructions: "",
        members: ["9".repeat(64)],
        revision: "1",
      },
    ],
  });
  let finish!: () => void;
  agents.removeTeam.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  );
  await user.click(screen.getByRole("button", { name: "Crew" }));
  await user.click(screen.getByRole("button", { name: "Delete team" }));
  const dialog = await screen.findByRole("alertdialog", {
    name: "Delete Crew?",
  });
  await user.click(within(dialog).getByRole("button", { name: "Delete team" }));
  expect(
    within(dialog).getByRole("button", { name: "Delete team" }),
  ).toHaveAttribute("aria-busy", "true");
  expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();

  await act(async () => finish());
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(screen.queryByRole("form", { name: "Edit Crew" })).toBeNull();
  await waitFor(() =>
    expect(
      within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
        "tab",
        { name: "Teams" },
      ),
    ).toHaveFocus(),
  );
  act(() => change({ teams: [] }));
  expect(screen.queryByRole("button", { name: "Crew" })).toBeNull();
  expect(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  ).toHaveFocus();
});

it("focuses Your teams when a team is deleted elsewhere under its dialog", async () => {
  const user = userEvent.setup();
  const { change } = setup([agent("Ada", 1)], {
    teams: [
      {
        id: "crew",
        name: "Crew",
        instructions: "",
        members: ["9".repeat(64)],
        revision: "1",
      },
    ],
  });
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  );
  await user.click(screen.getByRole("button", { name: "Crew" }));
  await user.click(screen.getByRole("button", { name: "Delete team" }));
  await screen.findByRole("alertdialog", { name: "Delete Crew?" });
  act(() => change({ teams: [] }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(screen.queryByRole("form", { name: "Edit Crew" })).toBeNull();
  await waitFor(() =>
    expect(
      within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
        "tab",
        { name: "Teams" },
      ),
    ).toHaveFocus(),
  );
});

it("shows an agent on another device read-only, and offers only Finish setup and Delete for an unfinished hosted one", async () => {
  const user = userEvent.setup();
  const far: Agent = {
    ...agent("Far", 3),
    place: "elsewhere",
    attention: {},
  };
  const sky: Agent = {
    ...agent("Sky", 4),
    place: "hosted",
    unfinished: true,
    attention: {},
  };
  const failure = new Error("Setup was refused");
  const recover = vi.fn();
  const { agents } = setup([far, sky], {
    setupErrorAction: ({ error }) =>
      error === failure ? (
        <button type="button" onClick={recover}>
          Manage credentials
        </button>
      ) : null,
  });
  vi.mocked(agents.finish).mockRejectedValueOnce(failure);
  const grid = screen.getByRole("grid", { name: "Agents" });
  expect(within(grid).getByText("On another device")).toBeInTheDocument();
  expect(within(grid).getByText("Setup unfinished")).toBeInTheDocument();

  await user.click(within(grid).getByText("Far"));
  expect(screen.getByText(/another of your devices/)).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Open" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Wakes on")).not.toBeInTheDocument();
  await user.dblClick(within(grid).getByText("Far"));
  expect(screen.getByRole("grid")).toBeInTheDocument();

  await user.click(within(grid).getByText("Sky"));
  expect(
    screen.queryByRole("button", { name: "Open" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Delete agent" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Finish setup" }));
  expect(agents.finish).toHaveBeenCalledWith(sky.pubkey);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Setup was refused");
  await user.click(
    within(alert).getByRole("button", { name: "Manage credentials" }),
  );
  expect(recover).toHaveBeenCalledOnce();
  await user.dblClick(within(grid).getByText("Sky"));
  expect(screen.getByRole("grid")).toBeInTheDocument();
});

it("retains the selected profile draft while viewing teams", async () => {
  const user = userEvent.setup();
  const { agents } = setup([agent("Ada", 1)], { dirtySettings: true });
  await user.click(
    within(screen.getByRole("grid", { name: "Agents" })).getByText("Ada"),
  );
  const field = screen.getByRole("textbox", { name: "Reply" });
  await user.clear(field);
  await user.type(field, "Unsaved reply");
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Teams" },
    ),
  );
  expect(screen.getByRole("button", { name: "New team" })).toBeVisible();
  expect(
    screen.queryByRole("region", { name: "Agent profile" }),
  ).not.toBeInTheDocument();
  expect(field).toBeInTheDocument();
  expect(field).not.toBeVisible();
  expect(agents.save).not.toHaveBeenCalled();
  await user.click(
    within(screen.getByRole("tablist", { name: "Agent tabs" })).getByRole(
      "tab",
      { name: "Agents" },
    ),
  );
  expect(screen.getByRole("textbox", { name: "Reply" })).toBe(field);
  expect(field).toBeVisible();
  expect(field).toHaveValue("Unsaved reply");
  expect(agents.save).not.toHaveBeenCalled();
});

/** A relay session whose archive lists `archived`, replaced by `replacement`.
 * `unarchive` makes the relay's next snapshot list no one. */
function archiveRelay(archived: string, replacement: string) {
  const relayKey = keypair();
  const listed = signed(relayKey, {
    kind: 13535,
    content: "",
    tags: [["-"], ["p", archived, replacement]],
  });
  let events = [listed];
  const owner = createRelaySession({
    viewer: "f".repeat(64),
    relayAuthor: relayKey.pubkey,
    archiveAuthority: relayKey.pubkey,
    query: async (filters) =>
      events.filter((event) =>
        filters.some((filter) => filter.kinds?.includes(event.kind)),
      ),
    media: () => undefined,
  });
  const connection = {
    status: "ready",
    generation: 1,
    viewer: "f".repeat(64),
    session: owner.session,
  };
  const relay = {
    snapshot: () => connection,
    subscribe: () => () => {},
  } as unknown as RelayData;
  const unarchive = () => {
    events = [
      signed(relayKey, {
        kind: 13535,
        content: "",
        tags: [["-"]],
        created_at: listed.created_at + 1,
      }),
    ];
  };
  return { relay, unarchive, dispose: () => owner.dispose() };
}

it("shows an archived agent's replacement and asks before leaving unsaved edits", async () => {
  const user = userEvent.setup();
  const view = setup([agent("Ada", 1), agent("Bo", 2)], {
    dirtySettings: true,
  });
  const archive = archiveRelay(agent("Ada", 1).pubkey, agent("Bo", 2).pubkey);
  try {
    view.rerender(<AgentsPage agents={view.agents} relay={archive.relay} />);
    const grid = screen.getByRole("grid", { name: "Agents" });
    await user.click(within(grid).getByText("Ada"));
    const link = await screen.findByRole("button", {
      name: /^Open new key profile: /,
    });
    const field = screen.getByRole("textbox", { name: "Reply" });
    await user.clear(field);
    await user.type(field, "Unsaved reply");
    await user.click(link);
    const prompt = await screen.findByRole("alertdialog", {
      name: "Discard changes?",
    });
    await user.click(
      within(prompt).getByRole("button", { name: "Keep editing" }),
    );
    expect(screen.getByRole("heading", { name: "Ada" })).toBeInTheDocument();
    expect(field).toHaveValue("Unsaved reply");
    await user.click(link);
    await user.click(
      within(
        await screen.findByRole("alertdialog", { name: "Discard changes?" }),
      ).getByRole("button", { name: "Discard changes" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Bo" }),
    ).toBeInTheDocument();
  } finally {
    view.unmount();
    archive.dispose();
  }
});

it("shows the archive notice for your agent that runs on another device", async () => {
  const user = userEvent.setup();
  const ada: Agent = { ...agent("Ada", 1), place: "elsewhere" };
  const view = setup([ada, agent("Bo", 2)]);
  const archive = archiveRelay(ada.pubkey, agent("Bo", 2).pubkey);
  try {
    view.rerender(<AgentsPage agents={view.agents} relay={archive.relay} />);
    await user.click(
      within(screen.getByRole("grid", { name: "Agents" })).getByText("Ada"),
    );
    await user.click(
      await screen.findByRole("button", { name: /^Open new key profile: / }),
    );
    expect(
      await screen.findByRole("heading", { name: "Bo" }),
    ).toBeInTheDocument();
  } finally {
    view.unmount();
    archive.dispose();
  }
});

it("asks before choosing another agent discards an unsaved draft", async () => {
  const user = userEvent.setup();
  const { agents } = setup([agent("Ada", 1), agent("Bo", 2)], {
    dirtySettings: true,
  });
  const grid = screen.getByRole("grid", { name: "Agents" });
  await user.click(within(grid).getByText("Ada"));
  const field = screen.getByRole("textbox", { name: "Reply" });
  await user.clear(field);
  await user.type(field, "Unsaved reply");

  await user.click(within(grid).getByText("Bo"));
  const prompt = await screen.findByRole("alertdialog", {
    name: "Discard changes?",
  });
  expect(prompt).toHaveTextContent("Your unsaved changes to Ada will be lost.");
  const keep = within(prompt).getByRole("button", { name: "Keep editing" });
  await waitFor(() => expect(keep).toHaveFocus());
  await user.click(keep);
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByRole("heading", { name: "Ada" })).toBeInTheDocument();
  expect(screen.getByRole("gridcell", { name: "Ada" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(screen.getByRole("textbox", { name: "Reply" })).toBe(field);
  expect(field).toHaveValue("Unsaved reply");

  // The arrow keys ask the same way; Escape keeps editing.
  screen.getByRole("gridcell", { name: "Ada" }).focus();
  await user.keyboard("{ArrowRight}");
  expect(
    await screen.findByRole("alertdialog", { name: "Discard changes?" }),
  ).toBeInTheDocument();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(screen.getByRole("heading", { name: "Ada" })).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole("gridcell", { name: "Ada" })).toHaveFocus(),
  );
  expect(field).toHaveValue("Unsaved reply");

  // Discarding moves the selection, and keyboard focus with it.
  await user.keyboard("{ArrowRight}");
  await user.click(
    within(
      await screen.findByRole("alertdialog", { name: "Discard changes?" }),
    ).getByRole("button", { name: "Discard changes" }),
  );
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByRole("heading", { name: "Bo" })).toBeInTheDocument();
  expect(screen.getByRole("gridcell", { name: "Bo" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await waitFor(() =>
    expect(screen.getByRole("gridcell", { name: "Bo" })).toHaveFocus(),
  );
  expect(screen.getByRole("textbox", { name: "Reply" })).toHaveValue(
    "Bo says hi",
  );
  expect(agents.save).not.toHaveBeenCalled();

  // Without a draft, nothing asks.
  await user.click(within(grid).getByText("Ada"));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByRole("textbox", { name: "Reply" })).toHaveValue(
    "Ada says hi",
  );
});

it("leaves focus in the grid when changing agents after keeping a draft over Close", async () => {
  const user = userEvent.setup();
  setup([agent("Ada", 1), agent("Bo", 2)], { dirtySettings: true });
  const grid = screen.getByRole("grid", { name: "Agents" });
  await user.click(within(grid).getByText("Ada"));
  const field = screen.getByRole("textbox", { name: "Reply" });
  await user.type(field, "!");
  const close = screen.getByRole("button", { name: "Close Ada tab" });
  await user.click(close);
  await user.click(
    within(
      await screen.findByRole("alertdialog", { name: "Discard changes?" }),
    ).getByRole("button", { name: "Keep editing" }),
  );
  await waitFor(() => expect(close).toHaveFocus());
  // Undoing the edit leaves nothing to ask about.
  await user.type(field, "{Backspace}");
  screen.getByRole("gridcell", { name: "Ada" }).focus();
  await user.keyboard("{ArrowRight}");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByRole("heading", { name: "Bo" })).toBeInTheDocument();
  expect(screen.getByRole("gridcell", { name: "Bo" })).toHaveFocus();
});

/** Runs the script native Close Tab evaluates; jsdom gives the pane no geometry. */
const closeTab = () => {
  const rects = vi
    .spyOn(HTMLElement.prototype, "getClientRects")
    .mockReturnValue([{ width: 500, height: 500 }] as unknown as DOMRectList);
  let status: unknown;
  try {
    act(() => {
      status = new Function(
        "window",
        "document",
        "Event",
        "tabEvent",
        `return eval(${JSON.stringify(closeRequest)})`,
      )(window, document, Event, "buzz:close-active-tab");
    });
  } finally {
    rects.mockRestore();
  }
  return status;
};

it("focuses the closed agent's card after discarding a draft over ×, panel Escape or native Close Tab", async () => {
  const user = userEvent.setup();
  const [ada, bo] = [agent("Ada", 1), agent("Bo", 2)];
  const { show } = setup([ada, bo], { dirtySettings: true });
  const grid = screen.getByRole("grid", { name: "Agents" });
  const cell = (name: string) => screen.getByRole("gridcell", { name });
  const edit = async (name: string) => {
    await user.click(within(grid).getByText(name));
    await user.type(screen.getByRole("textbox", { name: "Reply" }), "!");
  };
  const prompt = () =>
    screen.findByRole("alertdialog", { name: "Discard changes?" });
  const discard = async () =>
    user.click(
      within(await prompt()).getByRole("button", { name: "Discard changes" }),
    );

  // The card is found by key, so a reorder behind the prompt cannot misplace it.
  await edit("Bo");
  await user.click(screen.getByRole("button", { name: "Close Bo tab" }));
  await prompt();
  act(() => show([bo, ada]));
  await discard();
  expect(
    screen.queryByRole("region", { name: "Agent profile" }),
  ).not.toBeInTheDocument();
  await waitFor(() => expect(cell("Bo")).toHaveFocus());

  await edit("Ada");
  await user.keyboard("{Escape}");
  await discard();
  expect(
    screen.queryByRole("region", { name: "Agent profile" }),
  ).not.toBeInTheDocument();
  await waitFor(() => expect(cell("Ada")).toHaveFocus());

  await edit("Bo");
  expect(closeTab()).toBe("handled");
  await discard();
  expect(
    screen.queryByRole("region", { name: "Agent profile" }),
  ).not.toBeInTheDocument();
  await waitFor(() => expect(cell("Bo")).toHaveFocus());
});

it("focuses a cleanly closed panel's card, and leaves focus held outside the panel", async () => {
  const user = userEvent.setup();
  const sky: Agent = {
    ...agent("Sky", 4),
    place: "hosted",
    unfinished: true,
    attention: {},
  };
  setup([agent("Ada", 1), sky]);
  const grid = screen.getByRole("grid", { name: "Agents" });
  const cell = (name: string) => screen.getByRole("gridcell", { name });

  await user.click(within(grid).getByText("Ada"));
  await user.click(screen.getByRole("button", { name: "Close Ada tab" }));
  expect(
    screen.queryByRole("region", { name: "Agent profile" }),
  ).not.toBeInTheDocument();
  expect(cell("Ada")).toHaveFocus();

  // An unfinished agent's peek closes from its own button the same way.
  await user.click(within(grid).getByText("Sky"));
  await user.click(screen.getByRole("button", { name: "Close" }));
  expect(
    screen.queryByRole("region", { name: "Agent profile" }),
  ).not.toBeInTheDocument();
  expect(cell("Sky")).toHaveFocus();

  // Native Close Tab still closes the panel from outside it, leaving focus.
  await user.click(within(grid).getByText("Ada"));
  const yours = within(
    screen.getByRole("tablist", { name: "Agent tabs" }),
  ).getByRole("tab", { name: "Agents" });
  yours.focus();
  expect(closeTab()).toBe("handled");
  expect(
    screen.queryByRole("region", { name: "Agent profile" }),
  ).not.toBeInTheDocument();
  expect(yours).toHaveFocus();
});

it("keeps grid focus on the card a prompt leaves selected, after a click, a second click or Escape", async () => {
  const user = userEvent.setup();
  setup([agent("Ada", 1), agent("Bo", 2)], { dirtySettings: true });
  const grid = screen.getByRole("grid", { name: "Agents" });
  const cell = (name: string) => screen.getByRole("gridcell", { name });
  const edit = (name: string) =>
    user
      .click(within(grid).getByText(name))
      .then(() =>
        user.type(screen.getByRole("textbox", { name: "Reply" }), "!"),
      );
  const answer = async (name: "Keep editing" | "Discard changes") =>
    user.click(
      within(
        await screen.findByRole("alertdialog", { name: "Discard changes?" }),
      ).getByRole("button", { name }),
    );
  await edit("Ada");

  // Keeping the draft over another card returns focus to the kept one;
  // discarding it moves focus to the chosen one.
  await user.click(within(grid).getByText("Bo"));
  await answer("Keep editing");
  await waitFor(() => expect(cell("Ada")).toHaveFocus());
  expect(cell("Ada")).toHaveAttribute("aria-selected", "true");
  await user.click(within(grid).getByText("Bo"));
  await answer("Discard changes");
  expect(cell("Bo")).toHaveAttribute("aria-selected", "true");
  await waitFor(() => expect(cell("Bo")).toHaveFocus());

  // A second click on the open card closes it, keeping focus there.
  await user.type(screen.getByRole("textbox", { name: "Reply" }), "!");
  await user.click(within(grid).getByText("Bo"));
  await answer("Discard changes");
  expect(cell("Bo")).toHaveAttribute("aria-selected", "false");
  await waitFor(() => expect(cell("Bo")).toHaveFocus());

  // Bo leaves the tab order once closed, so focus must be put back on it.
  await edit("Bo");
  cell("Bo").focus();
  await user.keyboard("{Escape}");
  await answer("Discard changes");
  expect(
    screen.queryByRole("region", { name: "Agent profile" }),
  ).not.toBeInTheDocument();
  await waitFor(() => expect(cell("Bo")).toHaveFocus());
  // The arrow keys still move from there.
  await user.keyboard("{Home}");
  expect(cell("Ada")).toHaveAttribute("aria-selected", "true");
  expect(cell("Ada")).toHaveFocus();
});

it("focuses the card a discard chose even when the list reorders behind the prompt", async () => {
  const user = userEvent.setup();
  const [ada, bo, cy] = [agent("Ada", 1), agent("Bo", 2), agent("Cy", 3)];
  const { show } = setup([ada, bo, cy], { dirtySettings: true });
  const grid = screen.getByRole("grid", { name: "Agents" });
  await user.click(within(grid).getByText("Ada"));
  await user.type(screen.getByRole("textbox", { name: "Reply" }), "!");
  screen.getByRole("gridcell", { name: "Ada" }).focus();
  await user.keyboard("{ArrowRight}");
  const prompt = await screen.findByRole("alertdialog", {
    name: "Discard changes?",
  });
  act(() => show([cy, ada, bo]));
  await user.click(
    within(prompt).getByRole("button", { name: "Discard changes" }),
  );
  expect(screen.getByRole("gridcell", { name: "Bo" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await waitFor(() =>
    expect(screen.getByRole("gridcell", { name: "Bo" })).toHaveFocus(),
  );
});

it("leaves a running save or restart open when another agent is visited, so its error stays", async () => {
  const user = userEvent.setup();
  const ada = agent("Ada", 1);
  const bo = agent("Bo", 2);
  let fail!: (reason: string) => void;
  const busyRun = vi
    .fn<() => Promise<void>>()
    .mockImplementationOnce(
      () => new Promise<void>((_, reject) => (fail = reject)),
    )
    .mockResolvedValue(undefined);
  const { agents, relay, rerender } = setup([ada, bo], { busyRun });
  await user.click(
    within(screen.getByRole("grid", { name: "Agents" })).getByText("Ada"),
  );
  await user.click(screen.getByRole("button", { name: "Run" }));

  const target = {
    version: 1,
    kind: "page",
    pluginId: "buzz.agents",
    pageId: "agents",
    scope: null,
    route: { version: 1, params: { agent: bo.pubkey } },
  } as const;
  const navigator = {
    snapshot: () => ({ entry: { id: "bo", target } }),
    open: vi.fn(async () => ({ status: "opened" as const })),
  } as unknown as Navigation;
  const navigation: PageNavigation = {
    entryId: "bo",
    openingId: "bo",
    target,
    signal: new AbortController().signal,
    focus: "content",
    position: () => undefined,
    savePosition() {},
    passThrough: () => () => {},
    forSession: () => navigation,
    resolve: () => true,
    complete: () => true,
  };
  const page = (
    <AgentsPage
      agents={agents}
      relay={relay}
      navigator={navigator}
      navigation={navigation}
    />
  );
  try {
    rerender(page);
    expect(screen.getByRole("heading", { name: "Ada" })).toBeInTheDocument();
  } finally {
    await act(async () => fail("Restart failed"));
  }
  expect(await screen.findByRole("alert")).toHaveTextContent("Restart failed");
  expect(screen.getByRole("heading", { name: "Ada" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Run" }));
  expect(busyRun).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});

it("asks about an unsaved agent name and keeps the selection while it saves", async () => {
  const user = userEvent.setup();
  const { agents } = setup([agent("Ada", 1), agent("Bo", 2)]);
  const grid = screen.getByRole("grid", { name: "Agents" });
  await user.click(within(grid).getByText("Ada"));
  await user.click(screen.getByRole("button", { name: "Change name" }));
  const name = await screen.findByRole("textbox", { name: "Agent name" });
  await user.clear(name);
  await user.type(name, "Ada Two");

  await user.click(within(grid).getByText("Bo"));
  await user.click(
    within(
      await screen.findByRole("alertdialog", { name: "Discard changes?" }),
    ).getByRole("button", { name: "Keep editing" }),
  );
  expect(name).toHaveValue("Ada Two");

  let finish!: () => void;
  agents.save.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  await user.click(screen.getByRole("button", { name: "Save" }));
  try {
    expect(agents.save).toHaveBeenCalledWith("1".repeat(64), {
      name: "Ada Two",
    });
    await user.click(within(grid).getByText("Bo"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("gridcell", { name: "Ada" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(grid).toHaveAttribute("aria-busy", "true");
  } finally {
    finish();
  }
  await waitFor(() =>
    expect(
      screen.queryByRole("textbox", { name: "Agent name" }),
    ).not.toBeInTheDocument(),
  );
  expect(grid).not.toHaveAttribute("aria-busy");
  await user.click(within(grid).getByText("Bo"));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByRole("heading", { name: "Bo" })).toBeInTheDocument();
});

it("asks before choosing another agent drops a staged harness change", async () => {
  const user = userEvent.setup();
  const relay = {
    key: "test/relay",
    pluginId: "test",
    revision: "1",
    id: "relay",
    title: "Relay",
    icon: PlugIcon,
    defaults: () => ({ config: { endpoint: "wss://relay.example" } }),
    tabs: [
      {
        id: "settings",
        title: "Settings",
        role: "settings",
        component: ({ settingsHost }: AgentViewProps) => (
          <>
            {settingsHost?.typeControl?.(false)}
            <p>Relay settings</p>
          </>
        ),
      },
    ],
  } as unknown as RegisteredAgentType;
  const { agents } = setup([agent("Ada", 1), agent("Bo", 2)], {
    more: [relay],
    dirtySettings: true,
  });
  const grid = screen.getByRole("grid", { name: "Agents" });
  await user.click(within(grid).getByText("Ada"));
  await user.click(
    screen.getByRole("button", { name: "Change harness from Echo" }),
  );
  await user.click(await screen.findByRole("menuitemradio", { name: "Relay" }));
  await user.click(
    within(
      await screen.findByRole("dialog", { name: "Move Ada to Relay?" }),
    ).getByRole("button", { name: "Continue" }),
  );
  expect(await screen.findByText("Relay settings")).toBeVisible();

  // Only the staged change is unsaved; its settings tab reports nothing.
  await user.click(within(grid).getByText("Bo"));
  await user.click(
    within(
      await screen.findByRole("alertdialog", { name: "Discard changes?" }),
    ).getByRole("button", { name: "Keep editing" }),
  );
  expect(
    screen.getByRole("button", { name: "Change harness from Relay" }),
  ).toBeVisible();

  await user.click(within(grid).getByText("Bo"));
  await user.click(
    within(
      await screen.findByRole("alertdialog", { name: "Discard changes?" }),
    ).getByRole("button", { name: "Discard changes" }),
  );
  expect(screen.getByRole("heading", { name: "Bo" })).toBeInTheDocument();
  expect(agents.retype).not.toHaveBeenCalled();
  await user.click(within(grid).getByText("Ada"));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(
    screen.getByRole("button", { name: "Change harness from Echo" }),
  ).toBeVisible();
});

it("removes a Bestie on another device from its card, asking first", async () => {
  const user = userEvent.setup();
  const ada: Agent = { ...agent("Ada", 1), place: "elsewhere" };
  const view = setup([ada]);
  const rows = [{ pubkey: ada.pubkey, name: ada.name, managed: true }];
  const choices = {
    status: "ready",
    complete: true,
    pending: false,
    identities: rows,
    selectable: rows,
    archives: { status: "unavailable", archived: [] },
  };
  const mainAgent = {
    read: async () => ada.pubkey,
    write: vi.fn(async (_agent: string | null) => {}),
  };
  const connection = {
    status: "ready",
    scope: "remove-remote-bestie",
    session: {
      mainAgent,
      read: async () => [],
      subscribeLive: () => () => {},
      agentChoices: {
        snapshot: () => choices,
        subscribe: () => () => {},
        retain: () => () => {},
      },
    },
  };
  const relay = {
    snapshot: () => connection,
    subscribe: () => () => {},
  } as unknown as RelayData;
  view.rerender(<AgentsPage agents={view.agents} relay={relay} />);
  const card = await screen.findByRole("gridcell", { name: "Ada, Bestie" });
  const ask = async () => {
    await user.click(
      within(card).getByRole("button", { name: "Actions for Ada" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Remove as bestie" }),
    );
    return screen.findByRole("alertdialog", {
      name: "Remove Ada as your Bestie?",
    });
  };
  // Removal starts on the secondary Cancel, which saves nothing; its
  // settings are on the device it runs on.
  let dialog = await ask();
  const cancel = within(dialog).getByRole("button", { name: "Cancel" });
  await waitFor(() => expect(cancel).toHaveFocus());
  expect(dialog).toHaveTextContent(
    "turn them off in its Former Bestie tab on the device it runs on.",
  );
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(mainAgent.write).not.toHaveBeenCalled();
  // A failed save says so and keeps the Bestie.
  mainAgent.write.mockRejectedValueOnce(new Error("offline"));
  dialog = await ask();
  await user.click(
    within(dialog).getByRole("button", { name: "Remove as Bestie" }),
  );
  expect(await within(dialog).findByRole("alert")).toHaveTextContent(
    "Removing your Bestie couldn't be saved to your account. Try again.",
  );
  // The open dialog hides the page from the accessibility tree.
  expect(
    screen.getByRole("gridcell", { name: "Ada, Bestie", hidden: true }),
  ).toBeInTheDocument();
  await user.click(
    within(dialog).getByRole("button", { name: "Remove as Bestie" }),
  );
  expect(mainAgent.write).toHaveBeenLastCalledWith(null);
  expect(await screen.findByRole("gridcell", { name: "Ada" })).toBeVisible();
  expect(screen.queryByRole("alertdialog")).toBeNull();
  // No longer Bestie, it is offered again instead.
  fireEvent.contextMenu(screen.getByRole("gridcell", { name: "Ada" }));
  const menu = await screen.findByRole("menu", { name: "Actions for Ada" });
  expect(
    within(menu).getByRole("menuitem", { name: "Make my bestie" }),
  ).toBeVisible();
  expect(
    within(menu).queryByRole("menuitem", { name: "Remove as bestie" }),
  ).toBeNull();
});

it("keeps a Bestie chosen elsewhere while its removal is being asked about", async () => {
  const user = userEvent.setup();
  const ada = agent("Ada", 1);
  const bea = agent("Bea", 2);
  const view = setup([ada, bea]);
  const rows = [ada, bea].map((each) => ({
    pubkey: each.pubkey,
    name: each.name,
    managed: true,
  }));
  const choices = {
    status: "ready",
    complete: true,
    pending: false,
    identities: rows,
    selectable: rows,
    archives: { status: "unavailable", archived: [] },
  };
  const mainAgent = {
    read: async () => ada.pubkey,
    write: vi.fn(async (_agent: string | null) => {}),
  };
  const connection = {
    status: "ready",
    scope: "remove-superseded-bestie",
    session: {
      mainAgent,
      read: async () => [],
      subscribeLive: () => () => {},
      agentChoices: {
        snapshot: () => choices,
        subscribe: () => () => {},
        retain: () => () => {},
      },
    },
  };
  const relay = {
    snapshot: () => connection,
    subscribe: () => () => {},
  } as unknown as RelayData;
  view.rerender(<AgentsPage agents={view.agents} relay={relay} />);
  const card = await screen.findByRole("gridcell", { name: "Ada, Bestie" });
  await user.click(
    within(card).getByRole("button", { name: "Actions for Ada" }),
  );
  await user.click(
    await screen.findByRole("menuitem", { name: "Remove as bestie" }),
  );
  const dialog = await screen.findByRole("alertdialog", {
    name: "Remove Ada as your Bestie?",
  });
  // Another surface makes Bea Bestie while the question is open.
  await act(() =>
    chooseDefaultAgent(
      connection.session as unknown as RelaySession,
      connection.scope,
      bea.pubkey,
    ),
  );
  await user.click(
    within(dialog).getByRole("button", { name: "Remove as Bestie" }),
  );
  await vi.waitFor(() =>
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
  );
  expect(mainAgent.write).toHaveBeenCalledTimes(1);
  expect(mainAgent.write).toHaveBeenLastCalledWith(bea.pubkey);
  expect(screen.getByRole("gridcell", { name: "Bea, Bestie" })).toBeVisible();
});

it("offers Make my bestie on a stand-in for a missing chosen agent", async () => {
  const ada = agent("Ada", 1);
  const view = setup([ada]);
  const choices = {
    status: "ready",
    complete: true,
    pending: false,
    identities: [{ pubkey: ada.pubkey, name: ada.name, managed: true }],
    selectable: [{ pubkey: ada.pubkey, name: ada.name, managed: true }],
    archives: { status: "unavailable", archived: [] },
  };
  const connection = {
    status: "ready",
    scope: "stand-in",
    session: {
      read: async () => [],
      subscribeLive: () => () => {},
      agentChoices: {
        snapshot: () => choices,
        subscribe: () => () => {},
        retain: () => () => {},
      },
    },
  };
  const relay = {
    snapshot: () => connection,
    subscribe: () => () => {},
  } as unknown as RelayData;
  // The chosen agent isn't among the choices, and wasn't deleted.
  act(() => {
    setDefaultAgent("stand-in", "d".repeat(64));
  });
  view.rerender(<AgentsPage agents={view.agents} relay={relay} />);
  const card = screen.getByRole("gridcell", { name: "Ada" });
  fireEvent.contextMenu(card);
  const menu = await screen.findByRole("menu", { name: "Actions for Ada" });
  fireEvent.click(
    within(menu).getByRole("menuitem", { name: "Make my bestie" }),
  );
  await screen.findByRole("gridcell", { name: "Ada, Bestie" });
  fireEvent.contextMenu(screen.getByRole("gridcell", { name: "Ada, Bestie" }));
  expect(
    within(
      await screen.findByRole("menu", { name: "Actions for Ada" }),
    ).queryByRole("menuitem", { name: "Make my bestie" }),
  ).toBeNull();
});

it("lists other people's agents with one's own, by name or as last active, and finds them by what they run on", async () => {
  const user = userEvent.setup();
  const view = setup([agent("Bo", 2), agent("Cleo", 3)]);
  const shared = {
    pubkey: "4".repeat(64),
    name: "Ada",
    about: "Opus 5.6 · High · Claude",
    harness: "claude",
    owner: "e".repeat(64),
    respondTo: "anyone",
    allowlist: [],
  };
  const withdraw = provideAgentDirectory(async () => [shared]);
  const wrote = { kind: 9, pubkey: "3".repeat(64), created_at: 1_700_000_000 };
  const viewer = "f".repeat(64);
  const owner = createRelaySession({
    viewer,
    relayAuthor: "d".repeat(64),
    query: async () => [],
    media: () => undefined,
  });
  const connection = {
    status: "ready",
    scope: `https://relay.example:${viewer}`,
    viewer,
    origin: "https://relay.example",
    session: {
      ...owner.session,
      read: vi
        .fn(async (filters: readonly { authors?: readonly string[] }[]) =>
          filters.some(({ authors }) => authors?.includes(wrote.pubkey))
            ? [wrote]
            : [],
        )
        // As while the session still connects.
        .mockRejectedValueOnce(new DOMException("Cancelled", "AbortError")),
    },
  };
  view.rerender(
    <AgentsPage
      agents={view.agents}
      relay={
        {
          snapshot: () => connection,
          subscribe: () => () => {},
        } as unknown as RelayData
      }
    />,
  );
  const names = () =>
    screen.getAllByRole("gridcell").map((card) => card.ariaLabel);
  await waitFor(() => expect(names()).toEqual(["Cleo", "Bo", "Ada"]), {
    timeout: 3000,
  });
  await user.click(screen.getByRole("combobox", { name: "Sort" }));
  await user.click(await screen.findByRole("option", { name: "Name" }));
  await waitFor(() => expect(names()).toEqual(["Ada", "Bo", "Cleo"]));
  await user.type(
    screen.getByRole("searchbox", { name: "Search agents" }),
    "opus",
  );
  expect(names()).toEqual(["Ada"]);
  withdraw();
});

it("restores scoped card order without menu reorder actions or remounting neighbours", async () => {
  const user = userEvent.setup();
  const ada = agent("Ada", 1);
  const bo = agent("Bo", 2);
  const nova = agent("Nova", 3);
  const scope = "https://relay.example:owner";
  const view = setup([ada, bo], { scope });
  const order = () =>
    screen
      .getAllByRole("gridcell")
      .map((card) => card.getAttribute("aria-label"));
  await user.click(screen.getByRole("button", { name: "Actions for Ada" }));
  const menu = await screen.findByRole("menu", { name: "Actions for Ada" });
  expect(
    within(menu).queryByRole("menuitem", { name: "Move earlier" }),
  ).toBeNull();
  expect(
    within(menu).queryByRole("menuitem", { name: "Move later" }),
  ).toBeNull();
  act(() => view.show([ada, bo, nova]));
  expect(menu).toBeInTheDocument();
  await user.keyboard("{Escape}");
  act(() => writeView(scope, "agents:order", [bo.pubkey, ada.pubkey]));
  expect(order()).toEqual(["Bo", "Ada", "Nova"]);
  await user.click(screen.getByRole("gridcell", { name: "Bo" }));
  await user.keyboard("{ArrowRight}");
  expect(screen.getByRole("gridcell", { name: "Ada" })).toHaveFocus();
  view.unmount();
  const restored = setup([ada, bo, nova, agent("New", 4)], { scope });
  expect(order()).toEqual(["Bo", "Ada", "Nova", "New"]);
  restored.unmount();
  setup([ada, bo], { scope: "https://other.example:owner" });
  expect(order()).toEqual(["Ada", "Bo"]);
});

it("offers to save an automatic bestie to the account, and again after a failed save", async () => {
  const ada = agent("Ada", 1);
  const bea = agent("Bea", 2);
  const view = setup([ada, bea]);
  const choices = {
    status: "ready",
    complete: true,
    pending: false,
    identities: [
      { pubkey: ada.pubkey, name: ada.name, managed: true },
      { pubkey: bea.pubkey, name: bea.name, managed: true },
    ],
    selectable: [
      { pubkey: ada.pubkey, name: ada.name, managed: true },
      { pubkey: bea.pubkey, name: bea.name, managed: true },
    ],
    archives: { status: "unavailable", archived: [] },
  };
  const writes: Array<(failure?: Error) => void> = [];
  const mainAgent = {
    read: async () => undefined,
    write: () =>
      new Promise<void>((resolve, reject) =>
        writes.push((failure) => (failure ? reject(failure) : resolve())),
      ),
  };
  const connection = {
    status: "ready",
    scope: "account-save",
    session: {
      mainAgent,
      read: async () => [],
      subscribeLive: () => () => {},
      agentChoices: {
        snapshot: () => choices,
        subscribe: () => () => {},
        retain: () => () => {},
      },
    },
  };
  const relay = {
    snapshot: () => connection,
    subscribe: () => () => {},
  } as unknown as RelayData;
  view.rerender(<AgentsPage agents={view.agents} relay={relay} />);
  const make = async (name: string) => {
    fireEvent.contextMenu(
      await screen.findByRole("gridcell", { name: new RegExp(`^${name}`) }),
    );
    const menu = await screen.findByRole("menu", {
      name: `Actions for ${name}`,
    });
    return within(menu).queryByRole("menuitem", { name: "Make my bestie" });
  };
  // Picked automatically, so it is not labelled Bestie until saved.
  await screen.findByRole("gridcell", { name: "Ada" });
  fireEvent.click((await make("Ada")) as HTMLElement);
  await act(async () => writes[0]?.(new Error("offline")));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Your bestie couldn't be saved to your account. Try again.",
  );
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: "Escape",
  });
  // A failed save can be tried again; a newer choice hides an older failure.
  fireEvent.click((await make("Ada")) as HTMLElement);
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: "Escape",
  });
  fireEvent.click((await make("Bea")) as HTMLElement);
  await act(async () => writes[2]?.());
  await act(async () => writes[1]?.(new Error("offline")));
  expect(screen.queryByRole("alert")).toBeNull();
  await screen.findByRole("gridcell", { name: "Bea, Bestie" });
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: "Escape",
  });
  expect(await make("Bea")).toBeNull();
});

it("opens a restored version address in Settings, closes on Back, and retires only that scoped version on Close", async () => {
  const user = userEvent.setup();
  const ada = agent("Ada", 1);
  const bea = agent("Bea", 2);
  const revision = {
    id: "a".repeat(64),
    pubkey: ada.pubkey,
    sig: "b".repeat(128),
    kind: 45010,
    created_at: 1700000000,
    content: JSON.stringify({ version: 1, text: "Help." }),
    tags: [
      ["ar", "1"],
      ["h", "c"],
      ["d", "instructions"],
      ["type", "buzz.agent.instructions"],
      ["op", "create"],
    ],
  };
  const base = {
    version: 1,
    kind: "page",
    pluginId: "buzz.agents",
    pageId: "agents",
    scope: null,
    route: { version: 1, params: { agent: ada.pubkey, revision: "" } },
  } as const;
  const opened = {
    ...base,
    route: {
      version: 1,
      params: { agent: ada.pubkey, revision: `instructions/${revision.id}` },
    },
  } as const;
  let current: { id: string; target: OpenTarget } = {
    id: "version",
    target: opened,
  };
  const dismiss = vi.fn();
  const navigator = {
    snapshot: () => ({ entry: current }),
    open: vi.fn(),
    dismiss,
  } as unknown as Navigation;
  const request = (): PageNavigation => {
    const navigation = {
      entryId: current.id,
      openingId: current.id,
      target: current.target,
      signal: new AbortController().signal,
      position: () => undefined,
      savePosition() {},
      passThrough: () => () => {},
      forSession: () => navigation,
      resolve: () => true,
      complete: () => true,
    };
    return navigation;
  };
  const view = setup([ada, bea]);
  const read = vi.fn(async () => [revision]);
  const revise = vi.fn();
  Object.assign(view.agents, {
    configHistory: () => ({
      read,
      revise,
      sides: [
        {
          side: "instructions",
          expected: {
            channel: "c",
            d: "instructions",
            type: "buzz.agent.instructions",
          },
          head: revision,
        },
      ],
    }),
  });
  const page = () => (
    <AgentsPage
      agents={view.agents}
      relay={view.relay}
      navigation={request()}
      navigator={navigator}
    />
  );
  view.rerender(page());
  expect(
    await screen.findByRole("heading", {
      name: "Instructions version Current",
    }),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "Revert to this" })).toBeNull();
  current = { id: "base", target: base };
  view.rerender(page());
  expect(
    screen.queryByRole("dialog", { name: "Instructions version Current" }),
  ).toBeNull();
  expect(
    screen.getByRole("button", { name: "Previous versions" }),
  ).toHaveAttribute("aria-expanded", "true");
  current = { id: "version", target: opened };
  view.rerender(page());
  expect(
    await screen.findByRole("dialog", { name: "Instructions version Current" }),
  ).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Close" }));
  const [matches, fallback] = dismiss.mock.calls[0] as unknown as [
    (target: OpenTarget) => boolean,
    OpenTarget,
  ];
  expect(fallback).toEqual(base);
  expect(matches(opened)).toBe(true);
  expect(matches(base)).toBe(false);
  expect(
    matches({
      ...opened,
      scope: {
        viewer: "f".repeat(64),
        communityOrigin: "https://elsewhere.example",
      },
    }),
  ).toBe(false);
  expect(revise).not.toHaveBeenCalled();
  current = { id: "base", target: base };
  view.rerender(page());
  await user.click(
    within(screen.getByRole("grid", { name: "Agents" })).getByText("Bea"),
  );
  expect(screen.getByRole("heading", { name: "Bea" })).toBeVisible();
  expect(screen.getByRole("tab", { name: "Reply" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await user.click(screen.getByRole("tab", { name: "Settings" }));
  expect(
    screen.getByRole("button", { name: "Previous versions" }),
  ).toHaveAttribute("aria-expanded", "false");
});

describe("team editor visits", () => {
  const id = "6f1c2b9e-3d4a-4f5b-8c7d-1e2f3a4b5c6d";
  const page = {
    version: 1,
    kind: "page",
    pluginId: "buzz.agents",
    pageId: "agents",
    scope: null,
  } as const;
  const visit = {
    ...page,
    route: { version: 1, params: { team: id } },
  } as const;
  const crew = (revision: string, instructions: string) => ({
    id,
    name: "Crew",
    instructions,
    members: [agent("Ada", 1).pubkey],
    revision,
  });
  function at(target: OpenTarget, entryId: string) {
    const navigator = {
      snapshot: () => ({ entry: { id: entryId, target } }),
      open: vi.fn(),
      dismiss: vi.fn(),
    } as unknown as Navigation;
    const navigation = {
      entryId,
      openingId: entryId,
      target,
      signal: new AbortController().signal,
      position: () => undefined,
      savePosition() {},
      passThrough: () => () => {},
      forSession: () => navigation,
      resolve: () => true,
      complete: () => true,
    } as unknown as PageNavigation;
    return { navigation, navigator };
  }

  it("opens an agent on its Memory tab when routed there", () => {
    const ada = agent("Ada", 1);
    setup([ada], {
      page: at(
        {
          ...page,
          route: { version: 1, params: { agent: ada.pubkey, tab: "memory" } },
        },
        "memory",
      ),
    });
    expect(screen.getByRole("tab", { name: "Memory" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("asks before an agent's visit discards another agent's unsaved settings", async () => {
    const user = userEvent.setup();
    const ada = agent("Ada", 1);
    const bo = agent("Bo", 2);
    const memory = {
      ...page,
      route: { version: 1, params: { agent: ada.pubkey, tab: "memory" } },
    } as const;
    const view = setup([ada, bo], {
      dirtySettings: true,
      page: at(memory, "memory"),
    });
    const show = (where: ReturnType<typeof at>) =>
      view.rerender(
        <AgentsPage agents={view.agents} relay={view.relay} {...where} />,
      );
    await user.click(
      within(screen.getByRole("grid", { name: "Agents" })).getByText("Bo"),
    );
    await user.click(screen.getByRole("tab", { name: "Identity" }));
    await user.type(screen.getByRole("textbox", { name: "Reply" }), "!");
    // Back to Ada's Memory tab asks; Keep editing stays on Bo's edit.
    show(at(memory, "memory-back"));
    await user.click(
      within(
        await screen.findByRole("alertdialog", { name: "Discard changes?" }),
      ).getByRole("button", { name: "Keep editing" }),
    );
    expect(screen.getByRole("textbox", { name: "Reply" })).toHaveValue(
      "Bo says hi!",
    );
    show(at(memory, "memory-again"));
    await user.click(
      within(
        await screen.findByRole("alertdialog", { name: "Discard changes?" }),
      ).getByRole("button", { name: "Discard changes" }),
    );
    expect(screen.getByRole("heading", { name: "Ada" })).toBeInTheDocument();
  });

  it("ends the team's visit when its editor closes", async () => {
    const user = userEvent.setup();
    const where = at(visit, "team");
    setup([agent("Ada", 1)], { teams: [crew("r1", "Hi.")], page: where });
    await user.click(
      within(screen.getByRole("form", { name: "Edit Crew" })).getByRole(
        "button",
        { name: "Close" },
      ),
    );
    expect(where.navigator.dismiss).toHaveBeenCalledOnce();
    const [matches, fallback] = vi.mocked(where.navigator.dismiss).mock
      .calls[0] as unknown as [(target: OpenTarget) => boolean, OpenTarget];
    expect(fallback).toEqual(page);
    expect(matches(visit)).toBe(true);
    expect(
      matches({
        ...page,
        route: {
          version: 1,
          params: { team: id, revision: `instructions/${"a".repeat(64)}` },
        },
      }),
    ).toBe(true);
    expect(matches(page)).toBe(false);
  });

  const rename = async (user: ReturnType<typeof userEvent.setup>) => {
    const name = screen.getByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Night crew");
  };

  it("leaves an editor with unsaved edits open on Back", async () => {
    const view = setup([agent("Ada", 1)], {
      teams: [crew("r1", "Hi.")],
      page: at(visit, "team"),
    });
    await rename(userEvent.setup());
    const show = (where: ReturnType<typeof at>) =>
      view.rerender(
        <AgentsPage agents={view.agents} relay={view.relay} {...where} />,
      );
    show(at(page, "page"));
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue(
      "Night crew",
    );
    const agentVisit = {
      ...page,
      route: { version: 1, params: { agent: agent("Ada", 1).pubkey } },
    } as const;
    show(at(agentVisit, "agent"));
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue(
      "Night crew",
    );
    show(at(visit, "team"));
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue(
      "Night crew",
    );
  });

  describe("between two teams", () => {
    const other = "2b3c4d5e-6f70-4a81-9b2c-3d4e5f607182";
    const second = {
      ...crew("s1", "There."),
      id: other,
      name: "Second",
    };
    const otherVisit = {
      ...page,
      route: { version: 1, params: { team: other } },
    } as const;
    const open = (options: Parameters<typeof setup>[1] = {}) => {
      const view = setup([agent("Ada", 1)], {
        teams: [crew("r1", "Hi."), second],
        page: at(otherVisit, "second"),
        ...options,
      });
      const show = (where: ReturnType<typeof at>) => {
        view.rerender(
          <AgentsPage agents={view.agents} relay={view.relay} {...where} />,
        );
        return where;
      };
      return { view, show };
    };

    it("keeps a dirty editor open on Back to another team, and Forward finds it", async () => {
      const user = userEvent.setup();
      const { show } = open();
      const name = screen.getByRole("textbox", { name: "Name" });
      await user.clear(name);
      await user.type(name, "Unsaved Second");
      show(at(visit, "team"));
      expect(screen.getByRole("form", { name: "Edit Second" })).toBeVisible();
      show(at(otherVisit, "second"));
      expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue(
        "Unsaved Second",
      );
    });

    it("keeps an editor whose Save runs, then dismisses its own visits", async () => {
      const user = userEvent.setup();
      const { view, show } = open();
      let finish = () => {};
      vi.mocked(view.agents.saveTeam).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve({ ...second, revision: "s2" });
          }),
      );
      await user.click(screen.getByRole("button", { name: "Save" }));
      const first = show(at(visit, "team"));
      expect(screen.getByRole("form", { name: "Edit Second" })).toBeVisible();
      finish();
      await vi.waitFor(() =>
        expect(screen.getByRole("form", { name: "Edit Crew" })).toBeVisible(),
      );
      const ended = vi.mocked(first.navigator.dismiss).mock.calls[0]?.[0] as (
        visit: OpenTarget,
      ) => boolean;
      expect(ended(otherVisit)).toBe(true);
      expect(ended(visit)).toBe(false);
    });

    it("keeps an editor whose Save was refused", async () => {
      const user = userEvent.setup();
      const { view, show } = open();
      vi.mocked(view.agents.saveTeam).mockRejectedValueOnce(
        new Error("Refused"),
      );
      const name = screen.getByRole("textbox", { name: "Name" });
      await user.type(name, "!");
      await user.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByText("Refused");
      show(at(visit, "team"));
      expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue(
        "Second!",
      );
    });
  });

  it("asks before a team's visit discards an agent's unsaved settings", async () => {
    const user = userEvent.setup();
    const ada = agent("Ada", 1);
    const agentVisit = {
      ...page,
      route: { version: 1, params: { agent: ada.pubkey } },
    } as const;
    const view = setup([ada], {
      dirtySettings: true,
      teams: [crew("r1", "Hi.")],
      page: at(agentVisit, "agent"),
    });
    const show = (where: ReturnType<typeof at>) =>
      view.rerender(
        <AgentsPage agents={view.agents} relay={view.relay} {...where} />,
      );
    await user.click(screen.getByRole("tab", { name: "Identity" }));
    await user.type(screen.getByRole("textbox", { name: "Reply" }), "!");
    show(at(visit, "team"));
    await user.click(
      within(
        await screen.findByRole("alertdialog", { name: "Discard changes?" }),
      ).getByRole("button", { name: "Keep editing" }),
    );
    expect(screen.queryByRole("form", { name: "Edit Crew" })).toBeNull();
    show(at(agentVisit, "agent-again"));
    expect(screen.getByRole("textbox", { name: "Reply" })).toHaveValue(
      "Ada says hi!",
    );
    show(at(visit, "team-again"));
    await user.click(
      within(
        await screen.findByRole("alertdialog", { name: "Discard changes?" }),
      ).getByRole("button", { name: "Discard changes" }),
    );
    expect(screen.getByRole("form", { name: "Edit Crew" })).toBeVisible();
  });

  it("leaves an editor open on Back while its Save runs, then closes it", async () => {
    const user = userEvent.setup();
    const view = setup([agent("Ada", 1)], {
      teams: [crew("r1", "Hi.")],
      page: at(visit, "team"),
    });
    let finish = () => {};
    vi.mocked(view.agents.saveTeam).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(crew("r2", "Hi."));
        }),
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    view.rerender(
      <AgentsPage
        agents={view.agents}
        relay={view.relay}
        {...at(page, "page")}
      />,
    );
    expect(screen.getByRole("form", { name: "Edit Crew" })).toBeInTheDocument();
    view.rerender(
      <AgentsPage
        agents={view.agents}
        relay={view.relay}
        {...at(
          {
            ...page,
            route: { version: 1, params: { agent: agent("Ada", 1).pubkey } },
          },
          "agent",
        )}
      />,
    );
    expect(screen.getByRole("form", { name: "Edit Crew" })).toBeInTheDocument();
    expect(view.agents.saveTeam).toHaveBeenCalled();
    finish();
    await vi.waitFor(() =>
      expect(screen.queryByRole("form", { name: "Edit Crew" })).toBeNull(),
    );
  });
});

it("leaves the next team's draft alone when a closed editor's Save finishes", async () => {
  const A = {
    id: "1a2b3c4d-5e6f-4a70-8b9c-0d1e2f3a4b5c",
    name: "Crew A",
    instructions: "A",
    members: [agent("Ada", 1).pubkey],
    revision: "rA",
  };
  const B = {
    ...A,
    id: "2b3c4d5e-6f70-4a81-9b2c-3d4e5f607182",
    name: "Crew B",
    instructions: "B",
    revision: "rB",
  };
  const C = {
    ...A,
    id: "3b3c4d5e-6f70-4a81-9b2c-3d4e5f607182",
    name: "Crew C",
    instructions: "C",
    revision: "rC",
  };
  const base = {
    version: 1,
    kind: "page",
    pluginId: "buzz.agents",
    pageId: "agents",
    scope: null,
  } as const;
  const host = createNavigationController(createMemoryHistory(base));
  const navigator = host.navigation;
  function Host({ agents, relay }: { agents: Agents; relay: RelayData }) {
    const { entry, attempt } = useSyncExternalStore(
      navigator.subscribe,
      navigator.snapshot,
    );
    const navigation = useMemo(() => {
      const request: PageNavigation = {
        entryId: entry.id,
        openingId: entry.id,
        target: entry.target,
        signal: attempt.signal,
        position: () => undefined,
        savePosition() {},
        passThrough: () => () => {},
        forSession: () => request,
        resolve: () => true,
        complete: () => true,
      };
      return request;
    }, [entry, attempt]);
    useEffect(() => {
      host.complete(attempt, { status: "opened" });
    }, [attempt]);
    return (
      <AgentsPage
        agents={agents}
        relay={relay}
        navigator={navigator}
        navigation={navigation}
      />
    );
  }
  const view = setup([agent("Ada", 1)], { teams: [A, B, C] });
  let finish!: () => void;
  const pending = new Promise<typeof B>((resolve) => {
    finish = () => resolve(B);
  });
  vi.mocked(view.agents.saveTeam).mockReturnValueOnce(pending);
  try {
    view.rerender(<Host agents={view.agents} relay={view.relay} />);
    act(() => {
      void navigator.open({
        ...base,
        route: { version: 1, params: { team: A.id } },
      });
    });
    await screen.findByRole("form", { name: "Edit Crew A" });
    act(() => {
      void navigator.open({
        ...base,
        route: { version: 1, params: { team: B.id } },
      });
    });
    await userEvent
      .setup()
      .click(
        within(
          await screen.findByRole("form", { name: "Edit Crew B" }),
        ).getByRole("button", { name: "Save" }),
      );
    expect(view.agents.saveTeam).toHaveBeenCalledOnce();
    act(() => navigator.back());
    await userEvent
      .setup()
      .click(
        within(screen.getByRole("form", { name: "Edit Crew B" })).getByRole(
          "button",
          { name: "Close" },
        ),
      );
    const name = within(
      await screen.findByRole("form", { name: "Edit Crew A" }),
    ).getByRole("textbox", { name: "Name" });
    fireEvent.change(name, { target: { value: "Unsaved A" } });
    act(() => {
      void navigator.open({
        ...base,
        route: { version: 1, params: { team: C.id } },
      });
    });
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue(
      "Unsaved A",
    );
    await act(async () => finish());
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue(
      "Unsaved A",
    );
  } finally {
    finish();
    view.unmount();
    host.dispose();
  }
});
