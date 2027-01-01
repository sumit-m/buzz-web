/** What is kept outside React and shown in several places: one value
 * (`createStore`), or the listeners of a module that keeps its own. */
import { useSyncExternalStore } from "react";

export function createListeners() {
  const all = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      all.add(listener);
      return () => {
        all.delete(listener);
      };
    },
    tell() {
      for (const listener of [...all]) listener();
    },
  };
}

export function createStore<T>(initial: T) {
  let value = initial;
  const { subscribe, tell } = createListeners();
  const snapshot = () => value;
  const set = (next: T) => {
    if (Object.is(next, value)) return;
    value = next;
    tell();
  };
  return {
    snapshot,
    subscribe,
    set,
    /** Sets some of an object's fields. */
    change(fields: Partial<T>) {
      set({ ...value, ...fields });
    },
    /** The value, drawn again when it changes. */
    use: () => useSyncExternalStore(subscribe, snapshot, snapshot),
  };
}
