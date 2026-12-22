/** What every part of the board's page is given. */
import { createContext, useContext } from "react";
import type { Navigation } from "../../src/features/navigation/controller";
import type { NavigationScope } from "../../src/features/navigation/targets";
import type { RelaySession } from "../../src/features/relay/session";
import type {
  Agents,
  Board,
  Label,
  Lane,
  Module,
  Project,
  Task,
} from "./model";
import type { BoardRoute } from "./page";
import type { BoardIndex } from "./parts";

/** The dialog open over the page. */
export type DialogState =
  | Readonly<{ kind: "project"; project?: Project }>
  | Readonly<{ kind: "delete-project"; project: Project }>
  | Readonly<{ kind: "task"; task?: Task; lane?: Lane }>
  | Readonly<{ kind: "delete-task"; task: Task }>
  | Readonly<{ kind: "link"; task: Task }>
  | Readonly<{ kind: "archived"; project: Project }>
  | Readonly<{ kind: "rename-lane"; lane: Lane }>
  | Readonly<{ kind: "delete-lane"; lane: Lane }>
  | Readonly<{ kind: "module"; project: Project; module?: Module }>
  | Readonly<{ kind: "delete-module"; module: Module }>
  | Readonly<{ kind: "label"; project: Project; label?: Label }>
  | Readonly<{ kind: "delete-label"; label: Label }>;

export type PageContext = Readonly<{
  board: Board;
  /** What the agents on it are doing. */
  agents: Agents;
  index: BoardIndex;
  /** The viewer's day. */
  today: string;
  go(route: BoardRoute): void;
  /** Shows a task's panel, on its own project's board. */
  openTask(task: Task): void;
  ask(dialog: DialogState): void;
  open: Navigation["open"];
  session: RelaySession | undefined;
  scope: NavigationScope | undefined;
}>;

const Context = createContext<PageContext | null>(null);
export const PageProvider = Context.Provider;
export function usePage(): PageContext {
  const page = useContext(Context);
  if (!page) throw new Error("The board's parts render inside its page");
  return page;
}
