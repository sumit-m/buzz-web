// One plugin's drawer below the page, on every page, and its button in the top
// row beside the side pane's (AppShell divergences). The drawer places itself
// inside `main` (theme.css), so it can also cover the page.
import { type ComponentType, useSyncExternalStore } from "react";

type Drawer = Readonly<{ button: ComponentType; drawer: ComponentType }>;

let current: Drawer | undefined;
const listeners = new Set<() => void>();

function show(next: Drawer | undefined) {
  current = next;
  for (const listener of listeners) listener();
}

/** Adds the drawer; the returned function takes it away. */
export function registerShellDrawer(drawer: Drawer) {
  show(drawer);
  return () => {
    if (current === drawer) show(undefined);
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const useDrawer = () => useSyncExternalStore(subscribe, () => current);

export function ShellDrawerButton() {
  const Button = useDrawer()?.button;
  return Button ? <Button /> : null;
}

export function ShellDrawer() {
  const Content = useDrawer()?.drawer;
  return Content ? <Content /> : null;
}
