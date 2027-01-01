/** The previews on screen, by what opened them, so a file's card can show
 * that its file is the one open. */
import { useEffect, useSyncExternalStore } from "react";
import { createListeners } from "../store";

const counts = new Map<string, number>();
const { subscribe, tell } = createListeners();

function change(target: string, by: 1 | -1) {
  counts.set(target, (counts.get(target) ?? 0) + by);
  if (!counts.get(target)) counts.delete(target);
  tell();
}

/** Marks `target`'s preview as on screen while `on`. */
export function useShowing(target: string | undefined, on: boolean) {
  useEffect(() => {
    if (!target || !on) return;
    change(target, 1);
    return () => change(target, -1);
  }, [target, on]);
}

export const useIsShown = (target: string) =>
  useSyncExternalStore(subscribe, () => counts.has(target));
