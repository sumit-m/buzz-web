/** The tasks as a list: a section per lane, a row per task. */
import { useState } from "react";
import { PlusIcon } from "../../src/shared/design-system/icons/index";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { usePage } from "./context";
import { NewTask, RenameField } from "./Kanban";
import { TaskContextMenu } from "./menus";
import type { Task } from "./model";
import {
  AgentChip,
  BlockedChip,
  DueChip,
  KindTile,
  LabelChip,
  ModuleChip,
  PriorityChip,
  PriorityMark,
  ProjectTile,
  StatusIcon,
  waitingFor,
} from "./parts";
import { DONE_WINDOW_LABEL, selectTask, useView } from "./view";
import type { LaneItems } from "./ProjectTasks";
import styles from "./Board.module.css";

export function ListLayout({ lanes }: { lanes: readonly LaneItems[] }) {
  const { prefs, task: selected } = useView();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  return (
    <TaskContextMenu
      onRename={(task) => setRenaming(task.id)}
      render={<div className={styles.list} />}
    >
      {lanes.map(({ lane, older, shown }) => (
        <section aria-label={lane.name} key={lane.id}>
          <header className={styles.listHead}>
            <StatusIcon size={18} status={lane.status} />
            <h3>{lane.name}</h3>
            <span className={styles.quiet}>{shown.length}</span>
            <span className={styles.spacer} />
            <IconButton
              aria-label={`Add a task to ${lane.name}`}
              icon={<PlusIcon size={16} />}
              onClick={() => setAdding(lane.id)}
              size="xs"
              title={`Add a task to ${lane.name}`}
            />
          </header>
          {shown.map((task) =>
            renaming === task.id ? (
              <RenameField
                key={task.id}
                onClose={() => setRenaming(null)}
                task={task}
              />
            ) : (
              <TaskRow
                key={task.id}
                onDoubleClick={() => setRenaming(task.id)}
                onOpen={() => selectTask(selected === task.id ? null : task.id)}
                selected={selected === task.id}
                task={task}
              />
            ),
          )}
          {adding === lane.id ? (
            <NewTask lane={lane} onClose={() => setAdding(null)} />
          ) : null}
          {older > 0 ? (
            <p className={styles.older}>
              {older} older hidden ·{" "}
              {DONE_WINDOW_LABEL[prefs.doneWindow].toLowerCase()} shown
            </p>
          ) : null}
        </section>
      ))}
    </TaskContextMenu>
  );
}

/** `compact` keeps what fits a narrow card: a high priority and the due day. */
export function TaskRow({
  compact,
  onDoubleClick,
  onOpen,
  selected,
  showProject,
  showReason = !compact,
  task,
}: {
  compact?: boolean;
  onDoubleClick?: () => void;
  onOpen(): void;
  selected?: boolean;
  showProject?: boolean;
  /** Why it needs the viewer; left out of narrow lists. */
  showReason?: boolean;
  task: Task;
}) {
  const { index, today } = usePage();
  const project = showProject ? index.project(task) : undefined;
  const module = compact ? undefined : index.module(task);
  const attention = index.attention(task);
  const pressing = task.priority === "urgent" || task.priority === "high";
  return (
    <button
      aria-pressed={selected}
      className={styles.row}
      data-compact={compact || undefined}
      data-selected={selected || undefined}
      data-task={task.id}
      data-waiting={(attention && !compact) || undefined}
      onClick={onOpen}
      onDoubleClick={onDoubleClick}
      type="button"
    >
      <KindTile kind={task.kind} />
      <span className={styles.rowId}>{index.identifier(task)}</span>
      <span
        className={styles.rowTitle}
        data-done={task.status === "done" || undefined}
      >
        {task.title}
      </span>
      {attention && showReason ? (
        <span className={styles.rowReason} title={attention.reason}>
          {compact ? attention.agent : waitingFor(attention)}
          {attention.reason ? ` · ${attention.reason}` : null}
        </span>
      ) : null}
      {project && !compact ? (
        <span className={styles.rowProject}>
          <ProjectTile project={project} size={16} />
          <span className={styles.truncate}>{project.name}</span>
        </span>
      ) : null}
      {compact ? (
        pressing ? (
          <PriorityMark priority={task.priority} />
        ) : null
      ) : (
        <>
          <AgentChip index={index} task={task} />
          {index.blocked.has(task.id) ? <BlockedChip /> : null}
          {module ? <ModuleChip module={module} /> : null}
          {index
            .labels(task)
            .slice(0, 2)
            .map((label) => (
              <LabelChip key={label.id} label={label} />
            ))}
        </>
      )}
      <DueChip task={task} today={today} />
      {!compact && task.priority !== "none" ? (
        <PriorityChip priority={task.priority} />
      ) : null}
      {project && compact ? (
        <span title={project.name}>
          <ProjectTile project={project} size={18} />
        </span>
      ) : null}
    </button>
  );
}
