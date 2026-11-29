// The tab last open in an agent's profile, kept by the app shell so the next
// agent's profile opens on it: clicking through agents keeps Runtime or
// Settings in view. Without the provider (tests, other hosts) a profile
// opens on its first tab, as upstream's does.
import { createContext, type ReactNode, useContext, useRef } from "react";

type Memory = { current: string | undefined };

const AgentTabMemory = createContext<Memory | undefined>(undefined);

export function AgentTabMemoryProvider({ children }: { children: ReactNode }) {
  const memory = useRef<string | undefined>(undefined);
  return <AgentTabMemory value={memory}>{children}</AgentTabMemory>;
}

export const useAgentTabMemory = () => useContext(AgentTabMemory);
