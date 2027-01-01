/**
 * The panels agents publish on the relay: kind 30078 (NIP-78 app data) with
 * `d` = `buzz-composer`, signed by the agent's own key. One current panel
 * per agent; mage-agent and grok-imagine-agent republish when theirs
 * changes. Content: `{"v":1,"harness":id,"label":name,"composer":{…}}`.
 */
import { useCallback, useSyncExternalStore } from "react";
import type { RelaySession } from "../../../src/features/relay/session";
import type {
  AgentPanel,
  ComposerControl,
  ComposerMode,
  ComposerOption,
} from "./state";

export const PANEL_KIND = 30078;
export const PANEL_D_TAG = "buzz-composer";

type PanelEvent = Readonly<{
  pubkey: string;
  kind: number;
  created_at: number;
  content: string;
  tags: readonly (readonly string[])[];
}>;

// Anyone can publish a panel, so each piece is checked against the shape the
// composer reads: a piece that doesn't fit is dropped, never the whole panel.
type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isString);
const isStringMap = (value: unknown): value is Record<string, string> =>
  isObject(value) && Object.values(value).every(isString);
const isStringsMap = (value: unknown): value is Record<string, string[]> =>
  isObject(value) && Object.values(value).every(isStrings);
const isSize = (value: unknown): value is [number, number] =>
  Array.isArray(value) && value.length === 2 && value.every(isNumber);

/** The fields of `source` that pass their check. */
function pick<T>(
  source: Json,
  checks: Record<string, (value: unknown) => boolean>,
): Partial<T> {
  const out: Json = {};
  for (const [key, check] of Object.entries(checks))
    if (key in source && check(source[key])) out[key] = source[key];
  return out as Partial<T>;
}

const OPTION_FIELDS = {
  size: isSize,
  scale: isNumber,
  sets: isStringMap,
  modes: isStrings,
  image: isString,
  hint: isString,
  group: isString,
  when: isStringsMap,
  sizes: (value: unknown) =>
    Array.isArray(value) &&
    value.every(
      (variant) =>
        isObject(variant) &&
        isSize(variant.size) &&
        (variant.when === undefined || isStringsMap(variant.when)),
    ),
  defaults: isStringMap,
  maxImages: isNumber,
  imageRefs: (value: unknown) => typeof value === "boolean",
  minVideoSeconds: isNumber,
};

const CONTROL_FIELDS = {
  icon: isString,
  default: isString,
  defaultByMode: isStringMap,
  defaultWithImages: isString,
  when: isStringsMap,
  modes: isStrings,
  min: isNumber,
  max: isNumber,
  unit: isString,
  defaultFolder: isString,
  sidecarKey: isString,
  title: isString,
  refresh: isStrings,
};

const MODE_FIELDS = {
  requiresImage: (value: unknown) => typeof value === "boolean",
  autoOnImage: (value: unknown) => typeof value === "boolean",
};

function option(value: unknown): ComposerOption | null {
  if (!isObject(value) || !isString(value.value) || !isString(value.label))
    return null;
  return {
    value: value.value,
    label: value.label,
    ...pick<ComposerOption>(value, OPTION_FIELDS),
  };
}

function control(value: unknown): ComposerControl | null {
  if (
    !isObject(value) ||
    !isString(value.id) ||
    !isString(value.kind) ||
    !isString(value.label)
  )
    return null;
  return {
    id: value.id,
    kind: value.kind,
    label: value.label,
    ...pick<ComposerControl>(value, CONTROL_FIELDS),
    options: Array.isArray(value.options)
      ? value.options.map(option).filter((o) => o !== null)
      : [],
  };
}

function mode(value: unknown): ComposerMode | null {
  if (!isObject(value) || !isString(value.id) || !isString(value.label))
    return null;
  return {
    id: value.id,
    label: value.label,
    ...pick<ComposerMode>(value, MODE_FIELDS),
  };
}

export function parsePanel(event: PanelEvent): AgentPanel | null {
  if (
    event.kind !== PANEL_KIND ||
    !event.tags.some(([name, value]) => name === "d" && value === PANEL_D_TAG)
  )
    return null;
  let body: unknown;
  try {
    body = JSON.parse(event.content);
  } catch {
    return null;
  }
  if (
    !isObject(body) ||
    body.v !== 1 ||
    !isString(body.harness) ||
    !body.harness ||
    !isObject(body.composer) ||
    !Array.isArray(body.composer.modes) ||
    !Array.isArray(body.composer.controls)
  )
    return null;
  return {
    pubkey: event.pubkey,
    harnessId: body.harness,
    label: isString(body.label) ? body.label : body.harness,
    composer: {
      modes: body.composer.modes.map(mode).filter((m) => m !== null),
      controls: body.composer.controls.map(control).filter((c) => c !== null),
    },
    createdAt: event.created_at,
  };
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
