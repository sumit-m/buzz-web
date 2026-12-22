/** How the viewer looks at the board: kept on this device as choices and ids
 * only, and for this session what is filtered and open. */
import { useSyncExternalStore } from "react";
import {
  type Board,
  type Filters,
  type Label,
  type Module,
  NO_FILTERS,
  type Project,
  type Swimlanes,
} from "./model";

export const CARD_FIELDS = [
  "id",
  "priority",
  "due",
  "labels",
  "module",
] as const;
export type CardField = (typeof CARD_FIELDS)[number];
export type DoneWindow = "week" | "month" | "all";

export type Prefs = Readonly<{
  layout: "kanban" | "list";
  density: "comfortable" | "compact";
  doneWindow: DoneWindow;
  swimlanes: Swimlanes;
  backlog: boolean;
  /** Card fields left out. */
  hidden: readonly CardField[];
  /** The project shown, by id. */
  project: string | null;
  /** Lists folded in the sidebar card. */
  folded: readonly string[];
}>;

const KEY = "buzz-web-board.v1";
const DEFAULTS: Prefs = {
  layout: "kanban",
  density: "comfortable",
  doneWindow: "month",
  swimlanes: "none",
  backlog: true,
  hidden: [],
  project: null,
  folded: [],
};

function saved(): Prefs {
  try {
    const found: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!found || typeof found !== "object") return DEFAULTS;
    const given = found as Partial<Record<keyof Prefs, unknown>>;
    const oneOf = <K extends keyof Prefs>(
      key: K,
      values: readonly Prefs[K][],
    ) =>
      values.includes(given[key] as Prefs[K])
        ? (given[key] as Prefs[K])
        : DEFAULTS[key];
    const strings = (key: "hidden" | "folded") => {
      const list = given[key];
      return Array.isArray(list)
        ? list.filter((item): item is string => typeof item === "string")
        : [];
    };
    return {
      layout: oneOf("layout", ["kanban", "list"]),
      density: oneOf("density", ["comfortable", "compact"]),
      doneWindow: oneOf("doneWindow", ["week", "month", "all"]),
      swimlanes: oneOf("swimlanes", ["none", "module", "priority", "label"]),
      backlog: oneOf("backlog", [true, false]),
      hidden: CARD_FIELDS.filter((field) => strings("hidden").includes(field)),
      project: typeof given.project === "string" ? given.project : null,
      folded: strings("folded"),
    };
  } catch {
    return DEFAULTS;
  }
}

export type View = Readonly<{
  prefs: Prefs;
  filters: Filters;
  /** The task whose panel is open. */
  task: string | null;
  searching: boolean;
}>;

let view: View = {
  prefs: saved(),
  filters: NO_FILTERS,
  task: null,
  searching: false,
};
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const currentView = () => view;
export const useView = () => useSyncExternalStore(subscribe, currentView);

function set(next: Partial<View>) {
  view = { ...view, ...next };
  for (const listener of [...listeners]) listener();
}

export function setPrefs(next: Partial<Prefs>) {
  set({ prefs: { ...view.prefs, ...next } });
  try {
    localStorage.setItem(KEY, JSON.stringify(view.prefs));
  } catch {
    // Storage is full or off: the choice lasts this session.
  }
}

export const setFilters = (next: Partial<Filters>) =>
  set({ filters: { ...view.filters, ...next } });
export const clearFilters = () => set({ filters: NO_FILTERS });
export const selectTask = (task: string | null) => set({ task });
/** Another board: what was filtered and open belongs to the last one. */
export const startAfresh = () =>
  set({ filters: NO_FILTERS, task: null, searching: false });
export const setSearching = (searching: boolean) => set({ searching });

/** Another project's page starts unfiltered, with no task open. */
export function showProject(project: string) {
  if (view.prefs.project === project) return;
  set({ filters: NO_FILTERS, task: null });
  setPrefs({ project });
}

/** Narrows `project`'s work items to one module or label. */
export function narrowTo(project: string, narrowed: Partial<Filters>) {
  showProject(project);
  set({ filters: { ...NO_FILTERS, ...narrowed }, task: null });
}

/** Whether the work items are narrowed to exactly this module or label. */
export const isNarrowedTo = (filters: Filters, by: Module | Label) =>
  filters.kinds.length + filters.priorities.length === 0 &&
  ("archived" in by
    ? filters.module === by.id && filters.labels.length === 0
    : filters.module === null &&
      filters.labels.length === 1 &&
      filters.labels[0] === by.id);

/** Whether a module or label narrows the work items, as the card's rows do. */
export const hasNarrowing = (filters: Filters) =>
  filters.module !== null || filters.labels.length > 0;

/** The project Board, Modules, Labels and the card's lists are about: the
 * last one shown, or the first when that one is gone. */
export function currentProject(
  board: Board,
  prefs: Prefs,
): Project | undefined {
  const active = board.projects.filter((project) => !project.archived);
  return active.find((project) => project.id === prefs.project) ?? active[0];
}

const DAY_MS = 86_400_000;
/** Tasks finished before this moment are left out of done lanes. */
export const doneCutoff = (window: DoneWindow, now: number) =>
  window === "all" ? 0 : now - (window === "week" ? 7 : 30) * DAY_MS;
export const DONE_WINDOW_LABEL: Record<DoneWindow, string> = {
  week: "Last 7 days",
  month: "Last 30 days",
  all: "All tasks",
};
