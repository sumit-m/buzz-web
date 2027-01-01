import { useState } from "react";

export type AgentSort = "active" | "name" | "yours";

export const SORTS = [
  { value: "active", label: "Recently active" },
  { value: "name", label: "Name" },
  { value: "yours", label: "Your order" },
] as const satisfies readonly { value: AgentSort; label: string }[];

const KEPT = "buzz-web.agents-sort";

function keptSort(): AgentSort {
  try {
    const kept = localStorage.getItem(KEPT);
    return SORTS.find(({ value }) => value === kept)?.value ?? "active";
  } catch {
    return "active";
  }
}

/** The order last picked in this browser. */
export function useAgentSort() {
  const [sort, setSort] = useState(keptSort);
  return [
    sort,
    (next: AgentSort) => {
      setSort(next);
      try {
        localStorage.setItem(KEPT, next);
      } catch {
        // Without storage the next visit starts with the first.
      }
    },
  ] as const;
}

/** `agents`, listed in their owner's order, by `sort`. Disabled ones come
 * last. */
export function sorted<T extends { pubkey: string; name: string }>(
  agents: readonly T[],
  sort: AgentSort,
  about: {
    disabled: readonly string[];
    working: ReadonlyMap<string, unknown>;
    lastActive(agent: string): number | undefined;
  },
): readonly T[] {
  if (sort === "yours") return agents;
  const off = ({ pubkey }: T) => Number(about.disabled.includes(pubkey));
  const at = ({ pubkey }: T) =>
    about.working.has(pubkey) ? Infinity : (about.lastActive(pubkey) ?? 0);
  return [...agents].sort(
    (a, b) =>
      off(a) - off(b) ||
      (sort === "name"
        ? a.name.localeCompare(b.name)
        : Math.sign(at(b) - at(a)) || 0),
  );
}
