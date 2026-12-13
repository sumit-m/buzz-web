// Server agents: the agents buzz-agents runs on the community's server, as a
// hosted agent type, so Agents lists them as the owner's and New message can
// start a DM with them. The server holds their keys and runs them; this plugin
// hands it the owner's attestation (NIP-OA) and asks it through buzz-agents'
// API (client.ts). Agents → New agent → Server agent makes one on the server
// from a signed-in harness (Provider) and any model it offers, asked live
// (models.tsx); Settings → Server agents adds one the server has that isn't
// in Agents. Their profile has Stop, Restart and Disable and a Runtime tab
// (runtime.tsx); Delete deletes them from the server.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { PluginModule } from "../../src/plugins/api";
import type {
  Agent,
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
  createAgent,
  deleteAgent,
  editAgent,
  listServerAgents,
  type ServerAgent,
  cancelTurn,
  readInstructions,
  writeInstructions,
} from "./client";
import {
  ProviderConfiguration,
  ProviderCreate,
  type ServerConfig,
} from "./models";
import { createCheckIns } from "./checkins";
import { createInstructionsTab } from "./instructions";
import {
  createRuntimeTab,
  createServerAgentActions,
  ServerAgentDelete,
} from "./runtime";

export const inject = ["agents", "settingsCards", "relay"];

type Config = ServerConfig;

const HEX = /^[0-9a-f]{64}$/;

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

export const apply: PluginModule["apply"] = (ctx) => {
  const key = `${ctx.pluginOwner?.id ?? "buzz-web.server-agents"}/server`;
  const type: AgentType<Config> = {
    id: "server",
    title: "Server agent",
    icon: CloudIcon,
    description: "An agent running on this community's server.",
    defaults: () => ({ config: {} }),
    summary: () => "On the server",
    Create: ProviderCreate,
    CreateConfiguration: ProviderConfiguration,
    HeroActions: createServerAgentActions(ctx.relay),
    DeleteDescription: ServerAgentDelete,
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
      provision: async ({ name, community, config, signal }) => {
        const wanted = (config ?? {}) as Config;
        // One the server has already (Settings → Server agents).
        if (wanted.pubkey && HEX.test(wanted.pubkey)) {
          const found = (await listServerAgents(community, signal)).find(
            (agent) => agent.pubkey === wanted.pubkey,
          );
          if (!found)
            throw new Error(
              "That agent does not run on this community's server",
            );
          return { pubkey: wanted.pubkey };
        }
        if (!wanted.harness) throw new Error("Pick a provider");
        const made = await createAgent(
          community,
          {
            name,
            harness: wanted.harness,
            ...(wanted.model ? { model: wanted.model } : {}),
            ...(wanted.mode ? { mode: wanted.mode } : {}),
            ...(wanted.effort ? { effort: wanted.effort } : {}),
          },
          signal,
        );
        return { pubkey: made.pubkey };
      },
      activate: ({ pubkey, community, auth, signal }) =>
        activate(community, pubkey, auth, signal),
      // The name is kept on the server (agents.toml), which publishes the
      // profile; pictures aren't kept there.
      profile: async ({ pubkey, community, name, picture, signal }) => {
        if (picture)
          throw new Error("A server agent's picture cannot be changed yet");
        await editAgent(community, pubkey, { displayName: name }, signal);
      },
      remove: async ({ pubkey, community, signal }) => {
        await deleteAgent(community, pubkey, signal);
      },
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
