// Stands in for src/features/agents/native.ts where the agents service takes
// its native agent store (web/vite.config.ts, APP_HOOKS). Without one the
// service stays "unavailable" and never reads the owner's agent records, so
// hosted agents (plugins/server-agents) would not show. In the browser this
// store holds no agents and no keys: it lists none, and refuses every
// operation that would need a key on this device.
import { isTauri } from "@tauri-apps/api/core";
import {
  nativeAgents as desktopAgents,
  type AgentsNative,
} from "../../src/features/agents/native";

export * from "../../src/features/agents/native";

const refuse = async (): Promise<never> => {
  throw new Error("Local agents run only in the desktop app");
};

const keyless: AgentsNative = {
  list: async () => [],
  portable: async () => ({ agents: [], teams: [], warnings: [] }),
  create: refuse,
  port: refuse,
  rename: refuse,
  setPicture: refuse,
  setType: refuse,
  join: refuse,
  beginLeave: refuse,
  beginDelete: refuse,
  holdRemoval: refuse,
  releaseRemoval: refuse,
  remove: refuse,
  forget: refuse,
  publish: refuse,
  query: refuse,
  effectiveEdit: refuse,
  searchProfiles: refuse,
  upload: refuse,
  media: refuse,
  gitAuth: refuse,
  remember: refuse,
  publishProfile: refuse,
  claim: async () => false,
  release: async () => {},
  keepAwake: async () => {},
};

export const nativeAgents = (): AgentsNative | undefined =>
  isTauri() ? desktopAgents() : keyless;
