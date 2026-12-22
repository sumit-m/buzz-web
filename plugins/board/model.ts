/** What a board holds, as the board service answers it (OpenBoard's core:
 * `core/src/model.rs` in sumit-m/buzz-board), and what the pages work out
 * from it. */

export const STATUSES = ["backlog", "todo", "doing", "done"] as const;
export type Status = (typeof STATUSES)[number];
export const PRIORITIES = ["urgent", "high", "medium", "low", "none"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const KINDS = ["task", "bug", "feature", "improvement"] as const;
export type Kind = (typeof KINDS)[number];
/** The core's colour names, which are the theme's tints'. */
export const COLORS = [
  "blue",
  "green",
  "yellow",
  "red",
  "teal",
  "purple",
  "orange",
  "pink",
  "indigo",
  "gray",
] as const;

export type Project = Readonly<{
  id: string;
  name: string;
  notes: string;
  archived: boolean;
  key: string;
  icon: string;
  color: string;
}>;
export type Lane = Readonly<{
  id: string;
  project_id: string;
  name: string;
  status: Status;
}>;
export type Label = Readonly<{
  id: string;
  project_id: string;
  name: string;
  color: string;
}>;
export type Module = Readonly<{
  id: string;
  project_id: string;
  name: string;
  description: string;
  archived: boolean;
}>;
export type Task = Readonly<{
  id: string;
  project_id: string;
  lane_id: string;
  number: number;
  title: string;
  notes: string;
  status: Status;
  priority: Priority;
  /** `YYYY-MM-DD`, a day with no time zone. */
  due_date: string | null;
  created_at: number;
  completed_at: number | null;
  label_ids: readonly string[];
  kind: Kind;
  module_id: string | null;
  /** The agent that holds the task, or held it last; "" for none. */
  agent: string;
  /** `working` and `blocked` hold it. */
  agent_session: "" | "working" | "blocked" | "idle";
}>;
/** What an agent does with a task, beyond the task's own fields. It outlives
 * the claim, so a finished task still says who did it and where. */
export type Work = Readonly<{
  /** The agent's public key. */
  agent: string;
  /** The message that asked it, and the thread that is in. */
  message: string;
  channel: string;
  thread?: string;
  /** What it needs from the board's owner, in its words. */
  reason?: string;
  /** Another agent it waits for. */
  helper?: string;
  /** The agent finished the task, not its owner. */
  finished: boolean;
  /** When it last changed something, in milliseconds. */
  at: number;
  /** The owner has looked since. */
  seen: boolean;
}>;
export type LinkKind = "blocks" | "relates" | "evidence";
export type ItemLink = Readonly<{
  id: string;
  source_item: string;
  kind: LinkKind;
  target_item: string | null;
  target_ref: string | null;
}>;
/** One entry of a task's history; values are the text people see. */
export type TaskChange = Readonly<{
  at: number;
  field: string;
  old_value: string;
  new_value: string;
  actor: string;
  seq?: number;
}>;

export type Board = Readonly<{
  projects: readonly Project[];
  lanes: readonly Lane[];
  labels: readonly Label[];
  modules: readonly Module[];
  /** Each lane's in the order the board shows them; none archived. */
  tasks: readonly Task[];
  links: readonly ItemLink[];
  /** Tasks another unfinished one blocks. */
  blocked: readonly string[];
  /** What agents do or did, by task id. */
  work: Readonly<Record<string, Work>>;
}>;

export type TaskChanges = Partial<
  Pick<
    Task,
    | "title"
    | "notes"
    | "kind"
    | "priority"
    | "due_date"
    | "module_id"
    | "label_ids"
  >
>;
/** An edit as the service takes it. `notes_before` are the notes that were
 * typed over: what an agent added below them since is kept. */
export type TaskEdit = TaskChanges & Readonly<{ notes_before?: string }>;

export const STATUS_LABEL: Record<Status, string> = {
  backlog: "Backlog",
  todo: "To do",
  doing: "In progress",
  done: "Done",
};
export const PRIORITY_LABEL: Record<Priority, string> = {
  none: "No priority",
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};
export const KIND_LABEL: Record<Kind, string> = {
  task: "Task",
  bug: "Bug",
  feature: "Feature",
  improvement: "Improvement",
};

/** `date`'s day where the viewer is. */
export function dayString(date: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Noon, so no clock change moves it to another day. */
export function dayDate(day: string): Date {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date, 12);
}

export function addDays(day: string, days: number): string {
  const date = dayDate(day);
  date.setDate(date.getDate() + days);
  return dayString(date);
}

export function dayLabel(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === addDays(today, 1)) return "Tomorrow";
  if (day === addDays(today, -1)) return "Yesterday";
  return dayDate(day).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  });
}

export const isOverdue = (task: Task, today: string) =>
  task.status !== "done" && task.due_date !== null && task.due_date < today;

/** Open tasks by when they are due: past, and today to a week from today. */
export function dueBuckets(tasks: readonly Task[], today: string) {
  const week = addDays(today, 7);
  const due = tasks
    .filter((task) => task.status !== "done" && task.due_date !== null)
    .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
  return {
    overdue: due.filter((task) => isOverdue(task, today)),
    week: due.filter(
      ({ due_date: day }) => day !== null && day >= today && day <= week,
    ),
  };
}

/** What this page hears of the agents (`agents.ts`): each one's name in Buzz
 * by public key, and the tasks whose agent stopped. */
export type Agents = Readonly<{
  names: Readonly<Record<string, string>>;
  stopped: Readonly<Record<string, "interrupted" | "offline">>;
}>;
export const NO_AGENTS: Agents = { names: {}, stopped: {} };

/** Whether an agent holds `task`: only it and the board's owner change it. */
export const holds = ({ agent_session }: Task) =>
  agent_session === "working" || agent_session === "blocked";

export const agentName = (task: Task, work: Board["work"], agents: Agents) =>
  agents.names[work[task.id]?.agent ?? ""] ?? task.agent;

/** What a task needs its owner for: its agent asked something, or stopped. */
export type Attention = Readonly<{
  kind: "waiting" | "interrupted" | "offline";
  label: string;
  agent: string;
  /** In the agent's words when it waits; "" when it gave none. */
  reason: string;
}>;
export function attentionOf(
  task: Task,
  work: Board["work"],
  agents: Agents,
): Attention | undefined {
  if (!holds(task)) return undefined;
  const agent = agentName(task, work, agents);
  if (task.agent_session === "blocked")
    return {
      kind: "waiting",
      label: "Waiting for you",
      agent,
      reason: work[task.id]?.reason ?? "",
    };
  switch (agents.stopped[task.id]) {
    case "offline":
      return {
        kind: "offline",
        label: "Agent offline",
        agent,
        reason: "It isn't running, so nothing happens until it is back.",
      };
    case "interrupted":
      return {
        kind: "interrupted",
        label: "Interrupted",
        agent,
        reason: "It stopped working before the task was finished.",
      };
    default:
      return undefined;
  }
}

export const needsOwner = ({ tasks, work }: Board, agents: Agents) =>
  tasks.filter((task) => attentionOf(task, work, agents));

/** Whether an agent left something here that its owner hasn't looked at:
 * a task that needs them, or one it finished. */
export function isUnseen(
  task: Task,
  work: Board["work"],
  agents: Agents,
): boolean {
  const done = work[task.id];
  if (!done || done.seen) return false;
  return (
    (done.finished && task.status === "done") ||
    attentionOf(task, work, agents) !== undefined
  );
}

export const unseenCount = ({ tasks, work }: Board, agents: Agents) =>
  tasks.filter((task) => isUnseen(task, work, agents)).length;

export const withSeen = (board: Board, id: string): Board => {
  const work = board.work[id];
  return work
    ? { ...board, work: { ...board.work, [id]: { ...work, seen: true } } }
    : board;
};

export const withRelease = (board: Board, id: string): Board => ({
  ...board,
  tasks: board.tasks.map((task) =>
    task.id === id ? { ...task, agent_session: "idle" } : task,
  ),
});

export function progress(tasks: readonly Task[]) {
  const done = tasks.filter((task) => task.status === "done").length;
  const total = tasks.length;
  const fraction = total ? done / total : 0;
  return { done, total, fraction, percent: `${Math.round(fraction * 100)}%` };
}

export type Filters = Readonly<{
  kinds: readonly Kind[];
  priorities: readonly Priority[];
  labels: readonly string[];
  module: string | null;
}>;
export const NO_FILTERS: Filters = {
  kinds: [],
  priorities: [],
  labels: [],
  module: null,
};
export const hasFilters = (filters: Filters) =>
  filters.kinds.length > 0 ||
  filters.priorities.length > 0 ||
  filters.labels.length > 0 ||
  filters.module !== null;

const admits = <T>(chosen: readonly T[], value: T) =>
  chosen.length === 0 || chosen.includes(value);

export const matches = (task: Task, filters: Filters) =>
  admits(filters.kinds, task.kind) &&
  admits(filters.priorities, task.priority) &&
  (filters.labels.length === 0 ||
    filters.labels.some((id) => task.label_ids.includes(id))) &&
  (filters.module === null || task.module_id === filters.module);

export type Swimlanes = "none" | "module" | "priority" | "label";
export type Swimlane = Readonly<{
  key: string;
  title: string;
  by: Exclude<Swimlanes, "none">;
  /** The module or label it stands for, or null for tasks without one. */
  id: string | null;
  priority?: Priority;
  color?: string;
}>;

export function swimlanesOf(
  by: Swimlanes,
  modules: readonly Module[],
  labels: readonly Label[],
): Swimlane[] {
  if (by === "module")
    return [
      ...modules
        .filter((module) => !module.archived)
        .map(({ id, name }) => ({ key: id, title: name, by, id })),
      { key: "none", title: "No module", by, id: null },
    ];
  if (by === "priority")
    return PRIORITIES.map((priority) => ({
      key: priority,
      title: PRIORITY_LABEL[priority],
      by,
      id: null,
      priority,
    }));
  if (by === "label")
    return [
      ...labels.map(({ id, name, color }) => ({
        key: id,
        title: name,
        by,
        id,
        color,
      })),
      { key: "none", title: "No label", by, id: null },
    ];
  return [];
}

export function inSwimlane(task: Task, lane: Swimlane): boolean {
  if (lane.by === "priority") return task.priority === lane.priority;
  if (lane.by === "module") return task.module_id === lane.id;
  return lane.id === null
    ? task.label_ids.length === 0
    : task.label_ids.includes(lane.id);
}

/** What a task becomes when it is dropped into `to` from `from`. */
export function swimlaneChanges(
  task: Task,
  from: Swimlane | undefined,
  to: Swimlane | undefined,
): TaskChanges {
  if (!to || to.key === from?.key) return {};
  if (to.by === "priority") return to.priority ? { priority: to.priority } : {};
  if (to.by === "module") return { module_id: to.id };
  if (to.id === null) return { label_ids: [] };
  const kept = task.label_ids.filter((id) => id !== from?.id && id !== to.id);
  return { label_ids: [...kept, to.id] };
}

/** The task a drop lands above or below. `shown` are the cards where it is
 * dropped and `lane` every task of that lane, both without the moved one:
 * filters, swimlanes and old finished tasks leave out cards the drop must
 * not jump over. */
export type Landing = Readonly<{ before?: string; after?: string }>;
export function landing(
  slot: number,
  shown: readonly Task[],
  lane: readonly Task[],
): Landing {
  const next = shown[slot];
  if (next) return { before: next.id };
  const last = shown.at(-1) ?? lane.at(-1);
  return last ? { after: last.id } : {};
}

/** The board with `id` moved, as the service will answer. */
export function withMove(
  board: Board,
  id: string,
  lane: Lane,
  { before, after }: Landing,
  changes: TaskChanges = {},
): Board {
  const task = board.tasks.find((other) => other.id === id);
  if (!task) return board;
  const moved: Task = {
    ...task,
    ...changes,
    lane_id: lane.id,
    status: lane.status,
    completed_at:
      lane.status === "done" ? (task.completed_at ?? Date.now()) : null,
  };
  const rest = board.tasks.filter((other) => other.id !== id);
  const anchor = before ?? after;
  const at = anchor ? rest.findIndex((other) => other.id === anchor) : -1;
  const index =
    at >= 0
      ? before
        ? at
        : at + 1
      : rest.findIndex((other) => other.lane_id === lane.id);
  const tasks =
    index < 0
      ? [...rest, moved]
      : [...rest.slice(0, index), moved, ...rest.slice(index)];
  return { ...board, tasks };
}

export const withTask = (
  board: Board,
  id: string,
  changes: TaskChanges,
): Board => ({
  ...board,
  tasks: board.tasks.map((task) =>
    task.id === id ? { ...task, ...changes } : task,
  ),
});
