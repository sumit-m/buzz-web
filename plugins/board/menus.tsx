/** The board's menus: a task's actions and the pickers of one property. */
import {
  createContext,
  type ReactElement,
  type ReactNode,
  useContext,
  useRef,
  useState,
} from "react";
import {
  ArchiveIcon,
  CalendarIcon,
  CopyIcon,
  LinkIcon,
  PencilSimpleIcon,
  RobotIcon,
  TrashIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Calendar } from "../../src/shared/design-system/ui/Calendar";
import {
  ContextMenuRoot,
  ContextMenuTrigger,
  MenuCheckboxItem,
  MenuItem,
  MenuNote,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuSection,
  MenuSubmenu,
  MenuSubmenuPopup,
  MenuSubmenuTrigger,
  MenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import {
  PopoverPopup,
  PopoverRoot,
  PopoverTrigger,
} from "../../src/shared/design-system/ui/Popover";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
import { writeClipboardText } from "../../src/shared/clipboard";
import { usePage } from "./context";
import {
  addDays,
  dayDate,
  dayLabel,
  dayString,
  holds,
  KIND_LABEL,
  KINDS,
  type Label,
  type Lane,
  type Module,
  PRIORITIES,
  PRIORITY_LABEL,
  type Task,
  type TaskChanges,
  withMove,
  withRelease,
  withTask,
} from "./model";
import { KindMark, LabelDot, PriorityMark, StatusIcon } from "./parts";
import { attempt } from "./store";
import { currentView, selectTask } from "./view";
import styles from "./Board.module.css";

/** Runs a choice once the menu has closed and given focus back: one that
 * opens a field or a dialog would otherwise lose it (in Firefox). */
type Later = (choice: () => void) => void;
const LaterContext = createContext<Later>((choice) => choice());

export function ActionPopup({
  children,
  label,
  align = "end",
}: {
  children: ReactNode;
  label: string;
  align?: "start" | "end";
}) {
  const chosen = useRef<(() => void) | undefined>(undefined);
  return (
    <MenuPopup
      align={align}
      aria-label={label}
      finalFocus={() => {
        const choice = chosen.current;
        chosen.current = undefined;
        choice?.();
        return !choice;
      }}
    >
      <LaterContext.Provider
        value={(choice) => {
          chosen.current = choice;
        }}
      >
        {children}
      </LaterContext.Provider>
    </MenuPopup>
  );
}

/** An item whose choice opens something that takes the focus. */
export function LaterItem({
  children,
  onChoose,
  tone,
}: {
  children: ReactNode;
  onChoose(): void;
  tone?: "danger";
}) {
  const later = useContext(LaterContext);
  return (
    <MenuItem {...(tone ? { tone } : {})} onClick={() => later(onChoose)}>
      {children}
    </MenuItem>
  );
}

export const editTask = (task: Task, changes: TaskChanges) =>
  attempt("update_task", { id: task.id, changes }, (board) =>
    withTask(board, task.id, changes),
  );

/** To the top of `lane`, as choosing a status does. */
export const moveToLane = (task: Task, lane: Lane) =>
  attempt("move_task", { id: task.id, lane_id: lane.id }, (board) =>
    withMove(board, task.id, lane, {}),
  );

export async function archiveTask(
  task: Task,
  identifier: string,
  notify: ReturnType<typeof useToastNotification>,
) {
  if (currentView().task === task.id) selectTask(null);
  const done = await attempt("archive_task", { id: task.id }, (board) => ({
    ...board,
    tasks: board.tasks.filter((other) => other.id !== task.id),
  }));
  if (done === undefined) return;
  notify(`${identifier} archived`, "success", {
    label: "Undo",
    onClick: () => void attempt("restore_task", { id: task.id }),
  });
}

export const toggled = (ids: readonly string[], id: string) =>
  ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];

export function LaneChoices({
  lanes,
  value,
  onChange,
}: {
  lanes: readonly Lane[];
  value: string;
  onChange(lane: Lane): void;
}) {
  return (
    <MenuRadioGroup
      value={value}
      onValueChange={(id: string) => {
        const lane = lanes.find((other) => other.id === id);
        if (lane) onChange(lane);
      }}
    >
      {lanes.map((lane) => (
        <MenuRadioItem closeOnClick key={lane.id} value={lane.id}>
          <StatusIcon status={lane.status} /> {lane.name}
        </MenuRadioItem>
      ))}
    </MenuRadioGroup>
  );
}

export function KindChoices({
  value,
  onChange,
}: {
  value: Task["kind"];
  onChange(kind: Task["kind"]): void;
}) {
  return (
    <MenuRadioGroup value={value} onValueChange={onChange}>
      {KINDS.map((kind) => (
        <MenuRadioItem closeOnClick key={kind} value={kind}>
          <KindMark kind={kind} /> {KIND_LABEL[kind]}
        </MenuRadioItem>
      ))}
    </MenuRadioGroup>
  );
}

export function PriorityChoices({
  value,
  onChange,
}: {
  value: Task["priority"];
  onChange(priority: Task["priority"]): void;
}) {
  return (
    <MenuRadioGroup value={value} onValueChange={onChange}>
      {PRIORITIES.map((priority) => (
        <MenuRadioItem closeOnClick key={priority} value={priority}>
          <PriorityMark priority={priority} /> {PRIORITY_LABEL[priority]}
        </MenuRadioItem>
      ))}
    </MenuRadioGroup>
  );
}

export function LabelChoices({
  labels,
  value,
  onChange,
}: {
  labels: readonly Label[];
  value: readonly string[];
  onChange(ids: string[]): void;
}) {
  if (labels.length === 0) return <MenuNote>No labels yet</MenuNote>;
  return labels.map((label) => (
    <MenuCheckboxItem
      checked={value.includes(label.id)}
      key={label.id}
      onCheckedChange={() => onChange(toggled(value, label.id))}
    >
      <LabelDot color={label.color} /> {label.name}
    </MenuCheckboxItem>
  ));
}

export function ModuleChoices({
  modules,
  value,
  onChange,
}: {
  modules: readonly Module[];
  value: string | null;
  onChange(id: string | null): void;
}) {
  return (
    <MenuRadioGroup
      value={value ?? ""}
      onValueChange={(id: string) => onChange(id || null)}
    >
      <MenuRadioItem closeOnClick value="">
        None
      </MenuRadioItem>
      {modules.map((module) => (
        <MenuRadioItem closeOnClick key={module.id} value={module.id}>
          {module.name}
        </MenuRadioItem>
      ))}
    </MenuRadioGroup>
  );
}

export function Submenu({
  children,
  label,
}: {
  children: ReactNode;
  label: ReactNode;
}) {
  return (
    <MenuSubmenu>
      <MenuSubmenuTrigger>{label}</MenuSubmenuTrigger>
      <MenuSubmenuPopup>{children}</MenuSubmenuPopup>
    </MenuSubmenu>
  );
}

/** A task's actions, in its panel's menu and on a right-click. */
export const RELEASE_HINT =
  "Take the task from the agent; it can't change it any more";
export const releaseTask = (task: Task) =>
  attempt("release_task", { id: task.id }, (board) =>
    withRelease(board, task.id),
  );

export function TaskMenuItems({
  onRename,
  task,
}: {
  onRename?: () => void;
  task: Task;
}) {
  const { ask, board, index } = usePage();
  const notify = useToastNotification();
  const lanes = board.lanes.filter(
    (lane) => lane.project_id === task.project_id,
  );
  const labels = board.labels.filter(
    (label) => label.project_id === task.project_id,
  );
  const identifier = index.identifier(task);
  return (
    <>
      {onRename ? (
        <MenuSection>
          <LaterItem onChoose={onRename}>
            <PencilSimpleIcon size={16} /> Rename
          </LaterItem>
        </MenuSection>
      ) : null}
      <MenuSection>
        <Submenu label="Status">
          <LaneChoices
            lanes={lanes}
            onChange={(lane) => void moveToLane(task, lane)}
            value={task.lane_id}
          />
        </Submenu>
        <Submenu label="Priority">
          <PriorityChoices
            onChange={(priority) => void editTask(task, { priority })}
            value={task.priority}
          />
        </Submenu>
        <Submenu label="Type">
          <KindChoices
            onChange={(kind) => void editTask(task, { kind })}
            value={task.kind}
          />
        </Submenu>
        <Submenu label="Labels">
          <LabelChoices
            labels={labels}
            onChange={(label_ids) => void editTask(task, { label_ids })}
            value={task.label_ids}
          />
        </Submenu>
      </MenuSection>
      {holds(task) ? (
        <MenuSection>
          <MenuItem onClick={() => void releaseTask(task)} title={RELEASE_HINT}>
            <RobotIcon size={16} /> Release from {index.agent(task)}
          </MenuItem>
        </MenuSection>
      ) : null}
      <MenuSection>
        <MenuItem
          onClick={() =>
            void writeClipboardText(identifier).then(
              () => notify(`${identifier} copied`, "success"),
              () => notify("The ID could not be copied", "error"),
            )
          }
        >
          <CopyIcon size={16} /> Copy ID
        </MenuItem>
        <LaterItem onChoose={() => ask({ kind: "link", task })}>
          <LinkIcon size={16} /> Add link…
        </LaterItem>
      </MenuSection>
      <MenuSection>
        <MenuItem onClick={() => void archiveTask(task, identifier, notify)}>
          <ArchiveIcon size={16} /> Archive
        </MenuItem>
        <LaterItem
          onChoose={() => ask({ kind: "delete-task", task })}
          tone="danger"
        >
          <TrashIcon size={16} /> Delete task…
        </LaterItem>
      </MenuSection>
    </>
  );
}

/** One context menu for every task drawn inside it, marked `data-task`. */
export function TaskContextMenu({
  children,
  onRename,
  render,
}: {
  children: ReactNode;
  onRename(task: Task): void;
  render: ReactElement;
}) {
  const { board } = usePage();
  const [id, setId] = useState<string>();
  const task = board.tasks.find((other) => other.id === id);
  return (
    <ContextMenuRoot>
      <ContextMenuTrigger
        onContextMenuCapture={(event) => {
          const card = (event.target as Element).closest<HTMLElement>(
            "[data-task]",
          );
          if (card) setId(card.dataset.task);
          else event.stopPropagation();
        }}
        render={render}
      >
        {children}
      </ContextMenuTrigger>
      <ActionPopup align="start" label="Task actions">
        {task ? (
          <TaskMenuItems onRename={() => onRename(task)} task={task} />
        ) : null}
      </ActionPopup>
    </ContextMenuRoot>
  );
}

/** A property's value as a button that opens its choices. */
export function Picker({
  children,
  current,
  label,
}: {
  children: ReactNode;
  current: ReactNode;
  label: string;
}) {
  return (
    <MenuRoot>
      <MenuTrigger
        render={
          <Button aria-label={label} shape="control" size="sm">
            <span className={styles.pickerValue}>{current}</span>
          </Button>
        }
      />
      <MenuPopup align="end" aria-label={label}>
        {children}
      </MenuPopup>
    </MenuRoot>
  );
}

const SOON = [
  ["Today", 0],
  ["Tomorrow", 1],
  ["In a week", 7],
  ["In two weeks", 14],
] as const;

export function DuePicker({
  empty = "None",
  onChange,
  today,
  value,
}: {
  empty?: ReactNode;
  onChange(day: string | null): void;
  today: string;
  value: string | null;
}) {
  const [open, setOpen] = useState(false);
  const choose = (day: string | null) => {
    setOpen(false);
    if (day !== value) onChange(day);
  };
  return (
    <PopoverRoot onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        render={
          <Button aria-label="Due date" shape="control" size="sm">
            <span className={styles.pickerValue}>
              {value ? (
                <>
                  <CalendarIcon size={16} /> {dayLabel(value, today)}
                </>
              ) : (
                empty
              )}
            </span>
          </Button>
        }
      />
      <PopoverPopup align="end" aria-label="Due date" size="fit">
        <div className={styles.dueChoices}>
          {SOON.map(([name, days]) => (
            <Button
              key={name}
              onClick={() => choose(addDays(today, days))}
              shape="control"
              size="xs"
            >
              {name}
            </Button>
          ))}
        </div>
        <Calendar
          {...(value ? { defaultMonth: dayDate(value) } : {})}
          mode="single"
          onSelect={(date) => {
            if (date) choose(dayString(date));
          }}
          selected={value ? dayDate(value) : undefined}
        />
        {value ? (
          <Button
            onClick={() => choose(null)}
            shape="control"
            size="xs"
            variant="ghost"
          >
            No due date
          </Button>
        ) : null}
      </PopoverPopup>
    </PopoverRoot>
  );
}
