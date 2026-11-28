// LOCAL DIVERGENCE: 0.X's right panel toggle sits in the app's top row,
// always visible. The page on screen registers its tab pane here; the shell
// header draws the one toggle for it.
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { SidebarRightIcon } from "../../shared/design-system/icons";
import { IconButton } from "../../shared/design-system/ui/IconButton";

export type ShellPane = Readonly<{
  available: boolean;
  open: boolean;
  toggle(): void;
}>;

type Entry = { pane: ShellPane };

const entries: Entry[] = [];
const listeners = new Set<() => void>();
const CLOSED = { available: false, open: false };
let shown: { available: boolean; open: boolean } = CLOSED;

function publish() {
  const top = entries.at(-1)?.pane;
  const next = top ? { available: top.available, open: top.open } : CLOSED;
  if (next.available === shown.available && next.open === shown.open) return;
  shown = next;
  for (const listener of listeners) listener();
}

/** The calling page's tab pane drives the shell's right toggle while mounted. */
export function useShellPane(pane: ShellPane) {
  const entry = useRef<Entry>({ pane });
  entry.current.pane = pane;
  useLayoutEffect(() => {
    const current = entry.current;
    entries.push(current);
    publish();
    return () => {
      entries.splice(entries.indexOf(current), 1);
      publish();
    };
  }, []);
  useLayoutEffect(publish);
}

export function ShellPaneToggle() {
  const { available, open } = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => shown,
  );
  const label = open ? "Close tab pane" : "Open tab pane";
  return (
    <IconButton
      hint="familiar"
      data-shell-pane-toggle=""
      data-highlight-expanded="false"
      type="button"
      variant="ghost"
      aria-label="Toggle tab pane"
      aria-expanded={open}
      title={label}
      disabled={!available}
      onClick={() => entries.at(-1)?.pane.toggle()}
      icon={<SidebarRightIcon aria-hidden="true" size={16} />}
    />
  );
}
