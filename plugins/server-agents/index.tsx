// Server agents: the agents buzz-agents runs on the community's server, as a
// hosted agent type, so Agents lists them as the owner's and New message can
// start a DM with them. The server holds their keys and runs them; this plugin
// hands it the owner's attestation (NIP-OA) and asks it through buzz-agents'
// API (client.ts). Server agents already exist, so adding one takes its key
// from the server rather than making one: Settings → Server agents adds them
// in one step, and Agents → New agent → Server agent does it by name. Their
// profile has Stop and Restart and a Runtime tab (runtime.tsx).
import {
  type ComponentProps,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import type { PluginModule } from "../../src/plugins/api";
import type {
  Agent,
  AgentCreateProps,
  AgentTab,
  AgentType,
  Agents,
} from "../../src/features/agents/service";
import { createActivityTab } from "../../src/bundled/builderlab/adapter-type/Activity";
import { CloudIcon } from "../../src/shared/design-system/icons";
import { Button } from "../../src/shared/design-system/ui/Button";
import { PreferenceRow } from "../../src/shared/design-system/ui/PreferenceRow";
import { SettingsGroup } from "../../src/shared/design-system/ui/SettingsGroup";
import { communityOrigin } from "../../web/app/community";
import {
  activate,
  checkProfile,
  listServerAgents,
  remove,
  type ServerAgent,
  cancelTurn,
  readInstructions,
  writeInstructions,
} from "./client";
import { createCheckIns } from "./checkins";
import { createInstructionsTab } from "./instructions";
import { createRuntimeTab, ServerAgentActions } from "./runtime";

export const inject = ["agents", "settingsCards", "relay"];

type Config = Readonly<{ pubkey?: string }>;

const HEX = /^[0-9a-f]{64}$/;

function chosen(config: unknown) {
  const pubkey = (config as Config | undefined)?.pubkey;
  if (typeof pubkey !== "string" || !HEX.test(pubkey))
    throw new Error("Pick one of the server's agents");
  return pubkey;
}

/** The server's agents in the selected community, read once per mount. */
function useServerAgents() {
  const [state, setState] = useState<{
    agents?: readonly ServerAgent[];
    error?: string;
  }>({});
  const [reads, setReads] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `reads` asks again.
  useEffect(() => {
    const controller = new AbortController();
    setState({});
    listServerAgents(communityOrigin(), controller.signal).then(
      (agents) => setState({ agents }),
      (error: unknown) => {
        if (!controller.signal.aborted)
          setState({
            error: error instanceof Error ? error.message : String(error),
          });
      },
    );
    return () => controller.abort();
  }, [reads]);
  return { ...state, reload: () => setReads((count) => count + 1) };
}

/** Pubkeys of the agents Agents lists, set up, in the selected community. */
function useListed(agents: Agents) {
  const snapshot = useSyncExternalStore(agents.subscribe, agents.snapshot);
  const here = communityOrigin().replace(/^https:/, "wss:");
  return new Set(
    snapshot.agents
      .filter(
        (agent: Agent) =>
          !agent.unfinished && agent.relay.replace(/\/$/, "") === here,
      )
      .map((agent: Agent) => agent.pubkey),
  );
}

const describe = (agent: ServerAgent) =>
  [agent.model ?? agent.harness, agent.about].filter(Boolean).join(" · ");

function AddServerAgents({ agents, type }: { agents: Agents; type: string }) {
  const server = useServerAgents();
  const listed = useListed(agents);
  const [adding, setAdding] = useState<string>();
  const [error, setError] = useState("");
  const add = async (agent: ServerAgent) => {
    setAdding(agent.pubkey);
    setError("");
    try {
      await agents.create({
        type,
        name: agent.name,
        config: { pubkey: agent.pubkey },
      });
      server.reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setAdding(undefined);
    }
  };
  if (server.error)
    return (
      <p role="alert" className="text-body-sm text-secondary">
        {server.error}
      </p>
    );
  if (!server.agents)
    return <p className="text-body-sm text-secondary">Reading the server…</p>;
  if (!server.agents.length)
    return (
      <p className="text-body-sm text-secondary">
        No agents run on this community's server.
      </p>
    );
  return (
    <>
      <SettingsGroup>
        {server.agents.map((agent) => (
          <PreferenceRow
            key={agent.pubkey}
            icon={<CloudIcon size={20} aria-hidden="true" />}
            title={agent.name}
            subtitle={describe(agent)}
            trailing={
              adding === agent.pubkey ? (
                <span className="text-body-sm text-secondary">Adding…</span>
              ) : listed.has(agent.pubkey) ? (
                <span className="text-body-sm text-secondary">In Agents</span>
              ) : (
                <Button
                  size="sm"
                  variant="prominent"
                  disabled={adding !== undefined}
                  onClick={() => void add(agent)}
                >
                  Add
                </Button>
              )
            }
          />
        ))}
      </SettingsGroup>
      {error && (
        <p role="alert" className="text-body-sm text-secondary">
          {error}
        </p>
      )}
    </>
  );
}

/** New agent → Server agent: picks which of the server's agents to add. */
function PickServerAgent({
  config,
  onChange,
  onSuggestName,
  disabled,
}: AgentCreateProps<Config>) {
  const server = useServerAgents();
  if (server.error)
    return (
      <p role="alert" className="text-body-sm text-secondary">
        {server.error}
      </p>
    );
  if (!server.agents)
    return <p className="text-body-sm text-secondary">Reading the server…</p>;
  return (
    <SettingsGroup>
      {server.agents.map((agent) => (
        <PreferenceRow
          key={agent.pubkey}
          icon={<CloudIcon size={20} aria-hidden="true" />}
          title={agent.name}
          subtitle={describe(agent)}
          trailing={
            <Button
              size="sm"
              variant={config.pubkey === agent.pubkey ? "prominent" : "subtle"}
              aria-pressed={config.pubkey === agent.pubkey}
              disabled={disabled}
              onClick={() => {
                onChange({ pubkey: agent.pubkey });
                onSuggestName?.(agent.name);
              }}
            >
              {config.pubkey === agent.pubkey ? "Picked" : "Pick"}
            </Button>
          }
        />
      ))}
    </SettingsGroup>
  );
}

/** The dialog's Harness row; Create agent waits until an agent is picked. */
function ServerHarness({
  config,
  harnessControl,
  rowsOnly,
  onReadyChange,
}: ComponentProps<NonNullable<AgentType<Config>["CreateConfiguration"]>>) {
  const ready = HEX.test(config.pubkey ?? "");
  useEffect(() => onReadyChange?.(ready), [ready, onReadyChange]);
  return rowsOnly ? (
    harnessControl
  ) : (
    <SettingsGroup>{harnessControl}</SettingsGroup>
  );
}

export const apply: PluginModule["apply"] = (ctx) => {
  const key = `${ctx.pluginOwner?.id ?? "buzz-web.server-agents"}/server`;
  const type: AgentType<Config> = {
    id: "server",
    title: "Server agent",
    icon: CloudIcon,
    description: "An agent running on this community's server.",
    defaults: () => ({ config: {} }),
    summary: () => "On the server",
    Create: PickServerAgent,
    CreateConfiguration: ServerHarness,
    HeroActions: ServerAgentActions,
    // Each agent's session as buzz-acp streams it to the owner over the relay
    // (observer frames, on by buzz-agents' `run`): upstream's live activity
    // view, as Builderlab's agents have. Live only; nothing is kept.
    tabs: [
      {
        id: "activity",
        title: "Activity",
        role: "activity",
        component: createActivityTab(
          ctx.relay,
        ) as AgentTab<Config>["component"],
      },
      {
        id: "runtime",
        title: "Runtime",
        component: createRuntimeTab(ctx.relay) as AgentTab<Config>["component"],
      },
      {
        id: "instructions",
        title: "Instructions",
        component: createInstructionsTab(
          ctx.agents,
        ) as AgentTab<Config>["component"],
      },
    ],
    remote: {
      provision: async ({ community, config, signal }) => {
        const pubkey = chosen(config);
        const found = (await listServerAgents(community, signal)).find(
          (agent) => agent.pubkey === pubkey,
        );
        if (!found)
          throw new Error("That agent doesn't run on this community's server");
        return { pubkey };
      },
      activate: ({ pubkey, community, auth, signal }) =>
        activate(community, pubkey, auth, signal),
      profile: ({ pubkey, community, name, picture, signal }) =>
        checkProfile(
          community,
          pubkey,
          { name, ...(picture ? { picture } : {}) },
          signal,
        ),
      remove: ({ pubkey, community, signal }) =>
        remove(community, pubkey, signal),
      // buzz-acp cancels by channel; a channel with turns in several threads
      // refuses as ambiguous.
      interrupt: ({ pubkey, community, channelId, signal }) =>
        cancelTurn(community, pubkey, channelId, signal).then(() => true),
      // Bestie's check-ins, as relay workflows in the owner's DM with it.
      attentionStore: createCheckIns(ctx.relay, ctx.agents),
      // Kept on the server; Bestie's "Remembers you" is a section of them.
      instructions: {
        get: ({ pubkey, community, signal }) =>
          readInstructions(community, pubkey, signal),
        set: ({ pubkey, community, instructions, signal }) =>
          writeInstructions(community, pubkey, instructions, signal),
      },
    },
  };
  ctx.agents.register(type as AgentType);
  ctx.settingsCards.register({
    id: "server-agents",
    title: "Server agents",
    icon: CloudIcon,
    component: () => <AddServerAgents agents={ctx.agents} type={key} />,
  });
};
