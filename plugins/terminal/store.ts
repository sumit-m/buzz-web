// A value the drawer and its button share.
export function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    snapshot: () => value,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set(next: Partial<T>) {
      value = { ...value, ...next };
      for (const listener of listeners) listener();
    },
  };
}
