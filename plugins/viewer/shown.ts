/** The previews on screen, by what opened them, so a file's card can show
 * that its file is the one open. */
import { useEffect, useSyncExternalStore } from "react";

const counts = new Map<string, number>();
const listeners = new Set<() => void>();

function change(target: string, by: 1 | -1) {
  counts.set(target, (counts.get(target) ?? 0) + by);
  if (!counts.get(target)) counts.delete(target);
  for (const listener of listeners) listener();
}

/** Marks `target`'s preview as on screen while `on`. */
export function useShowing(target: string | undefined, on: boolean) {
  useEffect(() => {
    if (!target || !on) return;
    change(target, 1);
    return () => change(target, -1);
  }, [target, on]);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useIsShown = (target: string) =>
  useSyncExternalStore(subscribe, () => counts.has(target));
