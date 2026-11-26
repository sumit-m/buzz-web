/**
 * The panels agents publish on the relay: kind 30078 (NIP-78 app data) with
 * `d` = `buzz-composer`, signed by the agent's own key. One current panel
 * per agent; mage-agent and grok-imagine-agent republish when theirs
 * changes. Content: `{"v":1,"harness":id,"label":name,"composer":{…}}`.
 */
import { useCallback, useSyncExternalStore } from "react";
import type { RelaySession } from "../../src/features/relay/session";
import type { AgentPanel, ComposerSpec } from "./state";

export const PANEL_KIND = 30078;
export const PANEL_D_TAG = "buzz-composer";

type PanelEvent = Readonly<{
  pubkey: string;
  kind: number;
  created_at: number;
  content: string;
  tags: readonly (readonly string[])[];
}>;

export function parsePanel(event: PanelEvent): AgentPanel | null {
  if (
    event.kind !== PANEL_KIND ||
    !event.tags.some(([name, value]) => name === "d" && value === PANEL_D_TAG)
  )
    return null;
  try {
    const body = JSON.parse(event.content) as {
      v?: unknown;
      harness?: unknown;
      label?: unknown;
      composer?: Partial<ComposerSpec>;
    };
    const composer = body.composer;
    if (
      body.v !== 1 ||
      typeof body.harness !== "string" ||
      !body.harness ||
      !composer ||
      !Array.isArray(composer.modes) ||
      !Array.isArray(composer.controls)
    )
      return null;
    return {
      pubkey: event.pubkey,
      harnessId: body.harness,
      label: typeof body.label === "string" ? body.label : body.harness,
      composer: {
        modes: composer.modes,
        controls: composer.controls.map((control) => ({
          ...control,
          options: Array.isArray(control.options) ? control.options : [],
        })),
      },
      createdAt: event.created_at,
    };
  } catch {
    return null;
  }
}

type Panels = ReadonlyMap<string, AgentPanel>;
type Shared = {
  panels: Panels;
  listeners: Set<() => void>;
  users: number;
  refresh(): void;
  stop(): void;
};
const shared = new WeakMap<RelaySession, Shared>();
const EMPTY: Panels = new Map();

function attach(session: RelaySession): Shared {
  const existing = shared.get(session);
  if (existing) return existing;
  const view = session.observe([
    { kinds: [PANEL_KIND], "#d": [PANEL_D_TAG], limit: 100 },
  ]);
  const entry: Shared = {
    panels: EMPTY,
    listeners: new Set(),
    users: 0,
    refresh: () => void view.refresh(),
    stop: () => {},
  };
  const update = () => {
    const panels = new Map<string, AgentPanel>();
    for (const event of view.snapshot().events as readonly PanelEvent[]) {
      const panel = parsePanel(event);
      const current = panel && panels.get(panel.pubkey);
      if (panel && (!current || current.createdAt < panel.createdAt))
        panels.set(panel.pubkey, panel);
    }
    entry.panels = panels;
    for (const listener of entry.listeners) listener();
  };
  const unsubscribe = view.subscribe(update);
  entry.stop = () => {
    unsubscribe();
    view.dispose();
    shared.delete(session);
  };
  shared.set(session, entry);
  update();
  void view.refresh();
  return entry;
}

/** The latest panels seen on `session`, without starting a read. */
export function knownPanels(session: RelaySession): Panels {
  return shared.get(session)?.panels ?? EMPTY;
}

/** Every agent panel on the relay, kept current while mounted. */
export function usePanels(session: RelaySession): {
  panels: Panels;
  refresh(): void;
} {
  const subscribe = useCallback(
    (listener: () => void) => {
      const entry = attach(session);
      entry.users++;
      entry.listeners.add(listener);
      return () => {
        entry.listeners.delete(listener);
        if (--entry.users === 0) entry.stop();
      };
    },
    [session],
  );
  const panels = useSyncExternalStore(
    subscribe,
    () => knownPanels(session),
    () => EMPTY,
  );
  return { panels, refresh: () => shared.get(session)?.refresh() };
}
