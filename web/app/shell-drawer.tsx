// One plugin's drawer below the page, on every page, and its button in the top
// row beside the side pane's (AppShell divergences). The drawer places itself
// inside `main` (theme.css), so it can also cover the page.
import type { ComponentType } from "react";
import { createStore } from "../../plugins/shared/store";

type Drawer = Readonly<{ button: ComponentType; drawer: ComponentType }>;

const shown = createStore<Drawer | undefined>(undefined);

/** Adds the drawer; the returned function takes it away. */
export function registerShellDrawer(drawer: Drawer) {
  shown.set(drawer);
  return () => {
    if (shown.snapshot() === drawer) shown.set(undefined);
  };
}

export function ShellDrawerButton() {
  const Button = shown.use()?.button;
  return Button ? <Button /> : null;
}

export function ShellDrawer() {
  const Content = shown.use()?.drawer;
  return Content ? <Content /> : null;
}
