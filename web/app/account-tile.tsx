// Buttons a plugin puts in the account row at the bottom of the sidebar, after
// the avatar and name (AppShell divergence). Each is its own control, so the
// rest of the row still opens the account menu.
import { type ComponentType, useSyncExternalStore } from "react";

export type AccountTileProps = Readonly<{
  /** The shell's selected page key (`<pluginId>/<pageId>`, or "settings"). */
  selected: string;
}>;

const buttons = new Map<string, ComponentType<AccountTileProps>>();
const listeners = new Set<() => void>();
let snapshot: readonly [string, ComponentType<AccountTileProps>][] = [];

function changed() {
  snapshot = [...buttons];
  for (const listener of listeners) listener();
}

/** Adds a button; the returned function takes it away. */
export function registerAccountTile(
  id: string,
  component: ComponentType<AccountTileProps>,
) {
  buttons.set(id, component);
  changed();
  return () => {
    if (buttons.get(id) === component) {
      buttons.delete(id);
      changed();
    }
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function AccountTileButtons({ selected }: AccountTileProps) {
  const current = useSyncExternalStore(subscribe, () => snapshot);
  return (
    <>
      {current.map(([id, Button]) => (
        <Button key={id} selected={selected} />
      ))}
    </>
  );
}
