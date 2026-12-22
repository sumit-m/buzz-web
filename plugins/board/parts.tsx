/** The small pieces every page of the board draws a task with. */
import type { ReactNode } from "react";
import {
  CalendarIcon,
  CircleDashedIcon,
  CircleIcon,
  HandStopIcon,
  RobotIcon,
  SparklesIcon,
} from "../../src/shared/design-system/icons/index";
import { useLocalDay } from "../../src/shared/use-local-day";
import {
  BoxIcon,
  BugIcon,
  DoneIcon,
  ImprovementIcon,
  InProgressIcon,
  isProjectIcon,
  PriorityBars,
  PROJECT_ICONS,
  TaskIcon,
} from "./icons";
import {
  type Agents,
  type Attention,
  agentName,
  attentionOf,
  type Board,
  dayLabel,
  dayString,
  holds,
  isOverdue,
  type Kind,
  KIND_LABEL,
  type Label,
  type Module,
  type Priority,
  PRIORITY_LABEL,
  type Project,
  type Status,
  STATUS_LABEL,
  type Task,
} from "./model";
import styles from "./Board.module.css";

const KIND_ICON = {
  task: TaskIcon,
  bug: BugIcon,
  feature: SparklesIcon,
  improvement: ImprovementIcon,
};

/** The viewer's day, new at midnight. */
export function useToday(): string {
  useLocalDay();
  return dayString(new Date());
}

export function KindMark({ kind }: { kind: Kind }) {
  const Icon = KIND_ICON[kind];
  return <Icon size={16} className={styles.kindMark} data-kind={kind} />;
}

export function KindTile({ kind }: { kind: Kind }) {
  const Icon = KIND_ICON[kind];
  return (
    <span
      aria-label={KIND_LABEL[kind]}
      className={styles.kindTile}
      data-kind={kind}
      role="img"
    >
      <Icon size={14} />
    </span>
  );
}

export function StatusIcon({
  status,
  size = 16,
}: {
  status: Status;
  size?: number;
}) {
  const Icon = {
    backlog: CircleDashedIcon,
    todo: CircleIcon,
    doing: InProgressIcon,
    done: DoneIcon,
  }[status];
  return (
    <span
      aria-label={STATUS_LABEL[status]}
      className={styles.status}
      data-status={status}
      role="img"
    >
      <Icon size={size} />
    </span>
  );
}

export function PriorityMark({ priority }: { priority: Priority }) {
  return (
    <span
      aria-label={PRIORITY_LABEL[priority]}
      className={styles.priority}
      data-priority={priority}
      role="img"
      title={PRIORITY_LABEL[priority]}
    >
      <PriorityBars priority={priority} />
    </span>
  );
}

export function ProjectTile({
  project,
  size = 24,
}: {
  project: Pick<Project, "icon" | "color">;
  size?: number;
}) {
  const Icon =
    PROJECT_ICONS[isProjectIcon(project.icon) ? project.icon : "folder"];
  return (
    <span
      aria-hidden="true"
      className={styles.projectTile}
      data-color={project.color}
      style={{ width: size, height: size, borderRadius: size / 4 }}
    >
      <Icon size={Math.round(size * 0.66)} />
    </span>
  );
}

export const LabelDot = ({ color }: { color: string }) => (
  <span aria-hidden="true" className={styles.dot} data-color={color} />
);

export function Chip({
  children,
  title,
  tone,
}: {
  children: ReactNode;
  title?: string;
  tone?: "danger";
}) {
  return (
    <span className={styles.chip} data-tone={tone} title={title}>
      {children}
    </span>
  );
}

export const LabelChip = ({ label }: { label: Label }) => (
  <Chip>
    <LabelDot color={label.color} />
    <span className={styles.truncate}>{label.name}</span>
  </Chip>
);

export const ModuleChip = ({ module }: { module: Module }) => (
  <Chip title={`Module: ${module.name}`}>
    <BoxIcon size={14} />
    <span className={styles.truncate}>{module.name}</span>
  </Chip>
);

export function DueChip({ task, today }: { task: Task; today: string }) {
  if (!task.due_date) return null;
  return (
    <Chip {...(isOverdue(task, today) ? { tone: "danger" as const } : {})}>
      <CalendarIcon size={14} />
      {dayLabel(task.due_date, today)}
    </Chip>
  );
}

export const BlockedChip = () => (
  <Chip title="Blocked by an unfinished task">
    <HandStopIcon size={14} />
    Blocked
  </Chip>
);

/** Who holds a task that goes well; one that needs its owner says so in
 * words of its own. */
export function AgentChip({ index, task }: { index: BoardIndex; task: Task }) {
  if (!holds(task) || index.attention(task)) return null;
  const doing = index.doing(task);
  return (
    <Chip title={`${index.agent(task)} · ${doing}`}>
      <RobotIcon size={14} />
      <span className={styles.truncate}>
        {index.agent(task)}
        {index.work(task)?.helper ? ` · ${doing.toLowerCase()}` : null}
      </span>
    </Chip>
  );
}

export const PriorityChip = ({ priority }: { priority: Priority }) => (
  <Chip>
    <PriorityMark priority={priority} />
  </Chip>
);

export const Count = ({ count }: { count: number }) => (
  <span className={styles.count}>{count}</span>
);

export function ProgressBar({
  fraction,
  label,
}: {
  fraction: number;
  label: string;
}) {
  const percent = Math.round(fraction * 100);
  return (
    <div
      aria-label={label}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={percent}
      className={styles.progress}
      role="progressbar"
    >
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}

/** Who waits, as every page words it. */
export const waitingFor = ({ agent, label }: Attention) =>
  `${label} · ${agent}`;

/** What the pages look up by id, for one board. */
export function indexOf(board: Board, agents: Agents) {
  const byId = <T extends { id: string }>(items: readonly T[]) =>
    new Map(items.map((item) => [item.id, item]));
  const projects = byId(board.projects);
  const labels = byId(board.labels);
  const modules = byId(board.modules);
  return {
    project: (task: Task) => projects.get(task.project_id),
    identifier: (task: Task) =>
      `${projects.get(task.project_id)?.key ?? "?"}-${task.number}`,
    labels: (task: Task) =>
      task.label_ids.flatMap((id) => labels.get(id) ?? []),
    module: (task: Task) =>
      task.module_id ? modules.get(task.module_id) : undefined,
    blocked: new Set(board.blocked),
    attention: (task: Task) => attentionOf(task, board.work, agents),
    /** The agent that holds the task, or had it last, as Buzz names it. */
    agent: (task: Task) => agentName(task, board.work, agents),
    work: (task: Task) => board.work[task.id],
    doing: (task: Task) => {
      const work = board.work[task.id];
      if (holds(task))
        return work?.helper ? `Waiting on ${work.helper}` : "Working";
      return work?.finished ? "Finished it" : "Not working on it";
    },
  };
}
export type BoardIndex = ReturnType<typeof indexOf>;
