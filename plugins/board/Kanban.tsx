/** The board: a column per lane, or a row of cells per swimlane. A card
 * dragged over a lane opens a gap where it would land; dnd-kit runs the drag
 * and `useDrop` works out the gap from the cards as they are drawn. */
import {
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  Fragment,
  memo,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  CaretDownIcon,
  CaretRightIcon,
  DotsThreeIcon,
  PlusIcon,
} from "../../src/shared/design-system/icons/index";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import {
  MenuItem,
  MenuNote,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuSection,
  MenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import { DndContext } from "../../src/shared/DndContext";
import { usePage } from "./context";
import { BoxIcon } from "./icons";
import {
  ActionPopup,
  editTask,
  LaterItem,
  Submenu,
  TaskContextMenu,
} from "./menus";
import {
  hasFilters,
  holds,
  inSwimlane,
  type Label,
  type Lane,
  landing,
  type Module,
  type Project,
  type Status,
  STATUS_LABEL,
  type Swimlane,
  swimlaneChanges,
  swimlanesOf,
  type Task,
  withMove,
} from "./model";
import {
  AgentChip,
  BlockedChip,
  type BoardIndex,
  Chip,
  Count,
  DueChip,
  KindTile,
  LabelChip,
  LabelDot,
  ModuleChip,
  PriorityChip,
  PriorityMark,
  StatusIcon,
  waitingFor,
} from "./parts";
import { attempt } from "./store";
import { DONE_WINDOW_LABEL, type Prefs, selectTask, useView } from "./view";
import type { LaneItems } from "./ProjectTasks";
import styles from "./Board.module.css";

type Cell = Readonly<{
  key: string;
  items: LaneItems;
  swimlane?: Swimlane;
  shown: readonly Task[];
}>;
type Drag = Readonly<{
  task: Task;
  from: string;
  width: number;
  height: number;
}>;
type Drop = Readonly<{ cell: string; slot: number }>;

const cellsOf = (
  lanes: readonly LaneItems[],
  swimlane?: Swimlane,
): readonly Cell[] =>
  lanes.map((items) => ({
    key: `${items.lane.id}/${swimlane?.key ?? ""}`,
    items,
    ...(swimlane ? { swimlane } : {}),
    shown: swimlane
      ? items.shown.filter((task) => inSwimlane(task, swimlane))
      : items.shown,
  }));

/** Where the dragged card would land: the cell under the pointer (the
 * nearest one between two), and the slot among its other cards. */
function useDrop(board: RefObject<HTMLElement | null>, drag: Drag | null) {
  const [drop, setDrop] = useState<Drop | null>(null);
  useEffect(() => {
    const root = board.current;
    if (!drag || !root) return;
    let pointer: { x: number; y: number } | undefined;
    const find = (): Drop | null => {
      if (!pointer) return null;
      const { x, y } = pointer;
      const edge = root.getBoundingClientRect();
      if (x < edge.left || x > edge.right || y < edge.top || y > edge.bottom)
        return null;
      let nearest: { cell: HTMLElement; distance: number } | undefined;
      for (const cell of root.querySelectorAll<HTMLElement>("[data-cell]")) {
        const box = cell.getBoundingClientRect();
        const distance =
          Math.max(box.left - x, 0, x - box.right) +
          Math.max(box.top - y, 0, y - box.bottom);
        if (!nearest || distance < nearest.distance)
          nearest = { cell, distance };
      }
      const key = nearest?.cell.dataset.cell;
      if (!nearest || !key) return null;
      const cards = [
        ...nearest.cell.querySelectorAll<HTMLElement>(
          "[data-task]:not([data-dragged])",
        ),
      ];
      const slot = cards.findIndex((card) => {
        const box = card.getBoundingClientRect();
        return y < box.top + box.height / 2;
      });
      return { cell: key, slot: slot < 0 ? cards.length : slot };
    };
    const place = () =>
      setDrop((was) => {
        const next = find();
        return was?.cell === next?.cell && was?.slot === next?.slot
          ? was
          : next;
      });
    const move = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      place();
    };
    window.addEventListener("pointermove", move, { capture: true });
    // The lanes scroll under a still pointer near their edges.
    root.addEventListener("scroll", place, { capture: true });
    return () => {
      window.removeEventListener("pointermove", move, { capture: true });
      root.removeEventListener("scroll", place, { capture: true });
      setDrop(null);
    };
  }, [board, drag]);
  return drop;
}

export function Kanban({
  index,
  labels,
  lanes,
  modules,
  project,
}: {
  index: BoardIndex;
  labels: readonly Label[];
  lanes: readonly LaneItems[];
  modules: readonly Module[];
  project: Project;
}) {
  const { filters, prefs, task: selected } = useView();
  const { today } = usePage();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [folded, setFolded] = useState<readonly string[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const drop = useDrop(root, drag);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 6 },
    }),
  );
  const columns = lanes.filter(
    ({ lane }) => prefs.backlog || lane.status !== "backlog",
  );
  const rows = swimlanesOf(prefs.swimlanes, modules, labels).map(
    (swimlane) => ({ swimlane, cells: cellsOf(columns, swimlane) }),
  );
  const cells = rows.length
    ? rows.flatMap((row) => row.cells)
    : cellsOf(columns);

  const land = () => {
    const to = cells.find((cell) => cell.key === drop?.cell);
    if (drag && drop && to) {
      const { task } = drag;
      const from = cells.find((cell) => cell.key === drag.from);
      const others = (tasks: readonly Task[]) =>
        tasks.filter((other) => other.id !== task.id);
      const { lane, all } = to.items;
      const spot = landing(drop.slot, others(to.shown), others(all));
      const changes = swimlaneChanges(task, from?.swimlane, to.swimlane);
      const stayed =
        to.key === drag.from &&
        to.shown.findIndex(({ id }) => id === task.id) === drop.slot;
      if (!stayed)
        void attempt(
          "move_task",
          { id: task.id, lane_id: lane.id, ...spot, changes },
          (board) => withMove(board, task.id, lane, spot, changes),
        );
    }
    setDrag(null);
  };

  const cards = (cell: Cell) => {
    const others = cell.shown.filter(({ id }) => id !== drag?.task.id);
    const slot = drop?.cell === cell.key ? drop.slot : null;
    const gap = <div className={styles.gap} style={{ height: drag?.height }} />;
    return (
      <>
        {cell.shown.map((task) => {
          const dragged = drag?.task.id === task.id;
          return (
            <Fragment key={task.id}>
              {!dragged && slot !== null && others[slot]?.id === task.id
                ? gap
                : null}
              <DraggableCard
                cell={cell.key}
                // Its own place closes while the gap is in the same cell.
                collapsed={dragged && slot !== null}
                dragged={dragged}
                index={index}
                onRenamed={() => setRenaming(null)}
                prefs={prefs}
                renaming={renaming === task.id}
                selected={selected === task.id}
                startRename={setRenaming}
                task={task}
                today={today}
              />
            </Fragment>
          );
        })}
        {slot !== null && slot >= others.length ? gap : null}
        {cell.shown.length === 0 && slot === null ? (
          <p className={styles.emptyCell}>
            {rows.length
              ? "Empty"
              : hasFilters(filters)
                ? "No matching tasks"
                : "Drop tasks here"}
          </p>
        ) : null}
      </>
    );
  };

  const frame = (items: LaneItems, children?: ReactNode) => (
    <LaneFrame
      key={items.lane.id}
      name={items.lane.name}
      status={items.lane.status}
      trailing={
        <LaneControls
          items={items}
          lanes={lanes}
          onAdd={() => setAdding(items.lane.id)}
        />
      }
    >
      {children}
    </LaneFrame>
  );

  return (
    <DndContext
      autoScroll={{ threshold: { x: 0.1, y: 0.15 } }}
      onDragCancel={() => setDrag(null)}
      onDragEnd={land}
      onDragStart={({ active, activatorEvent }) => {
        const data = active.data.current as
          | { task: Task; cell: string }
          | undefined;
        const box = (activatorEvent.target as Element)
          .closest("[data-task]")
          ?.getBoundingClientRect();
        if (!data || !box) return;
        setRenaming(null);
        setDrag({
          task: data.task,
          from: data.cell,
          width: box.width,
          height: box.height,
        });
      }}
      sensors={sensors}
    >
      <TaskContextMenu
        onRename={(task) => setRenaming(task.id)}
        render={
          <div
            className={styles.board}
            data-density={prefs.density}
            data-dragging={drag ? "" : undefined}
            data-swimlanes={rows.length ? "" : undefined}
            ref={root}
          />
        }
      >
        {rows.length ? (
          <div className={styles.swimlanes}>
            <div className={styles.columnHeads}>
              {columns.map((items) => frame(items))}
              <AddLane project={project} />
            </div>
            {columns.some(({ lane }) => lane.id === adding) ? (
              <div className={styles.columnHeads}>
                {columns.map(({ lane }) => (
                  <div className={styles.cell} key={lane.id}>
                    {lane.id === adding ? (
                      <NewTask lane={lane} onClose={() => setAdding(null)} />
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
            {rows.map((row) => (
              <SwimlaneRow
                folded={folded.includes(row.swimlane.key)}
                key={row.swimlane.key}
                onFold={() =>
                  setFolded((was) =>
                    was.includes(row.swimlane.key)
                      ? was.filter((key) => key !== row.swimlane.key)
                      : [...was, row.swimlane.key],
                  )
                }
                swimlane={row.swimlane}
                total={row.cells.reduce(
                  (count, { shown }) => count + shown.length,
                  0,
                )}
              >
                {row.cells.map((cell) => (
                  <div
                    className={styles.cell}
                    data-cell={cell.key}
                    key={cell.key}
                  >
                    {cards(cell)}
                  </div>
                ))}
              </SwimlaneRow>
            ))}
          </div>
        ) : (
          <>
            {cells.map((cell) =>
              frame(
                cell.items,
                <div className={styles.laneScroll} data-cell={cell.key}>
                  {cards(cell)}
                  {adding === cell.items.lane.id ? (
                    <NewTask
                      lane={cell.items.lane}
                      onClose={() => setAdding(null)}
                    />
                  ) : (
                    <button
                      className={styles.newTask}
                      onClick={() => setAdding(cell.items.lane.id)}
                      type="button"
                    >
                      <PlusIcon size={16} /> New task
                    </button>
                  )}
                  {cell.items.older > 0 ? (
                    <p className={styles.older}>
                      {cell.items.older} older hidden ·{" "}
                      {DONE_WINDOW_LABEL[prefs.doneWindow].toLowerCase()} shown
                    </p>
                  ) : null}
                </div>,
              ),
            )}
            <AddLane project={project} />
          </>
        )}
      </TaskContextMenu>
      <DragOverlay dropAnimation={null}>
        {drag ? (
          <div
            className={styles.lifted}
            data-density={prefs.density}
            data-waiting={index.attention(drag.task) ? "" : undefined}
            style={{ width: drag.width }}
          >
            <TaskCard
              index={index}
              prefs={prefs}
              task={drag.task}
              today={today}
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

export function LaneFrame({
  children,
  name,
  status,
  trailing,
}: {
  children?: ReactNode;
  name: string;
  status: Status;
  trailing?: ReactNode;
}) {
  return (
    <section aria-label={name} className={styles.lane}>
      <header className={styles.laneHead}>
        <StatusIcon size={18} status={status} />
        <h3 className={styles.truncate}>{name}</h3>
        {trailing}
      </header>
      {children}
    </section>
  );
}

const BOARD_STATUSES = ["todo", "doing", "done"] as const;

function LaneControls({
  items: { lane, shown },
  lanes,
  onAdd,
}: {
  items: LaneItems;
  lanes: readonly LaneItems[];
  onAdd(): void;
}) {
  const { ask } = usePage();
  const movable = lanes
    .map((items) => items.lane)
    .filter(({ status }) => status !== "backlog");
  const at = movable.findIndex(({ id }) => id === lane.id);
  const move = (index: number) =>
    void attempt("move_lane", { id: lane.id, index });
  return (
    <>
      <Count count={shown.length} />
      <span className={styles.spacer} />
      <IconButton
        aria-label={`Add a task to ${lane.name}`}
        icon={<PlusIcon size={16} />}
        onClick={onAdd}
        size="xs"
        title={`Add a task to ${lane.name}`}
      />
      <MenuRoot>
        <MenuTrigger
          render={
            <IconButton
              aria-label={`Options for ${lane.name}`}
              icon={<DotsThreeIcon size={16} />}
              size="xs"
              title="Lane options"
            />
          }
        />
        <ActionPopup label={`Options for ${lane.name}`}>
          <LaterItem onChoose={() => ask({ kind: "rename-lane", lane })}>
            Rename…
          </LaterItem>
          {lane.status === "backlog" ? null : (
            <>
              <Submenu label="Counts as">
                <MenuRadioGroup
                  onValueChange={(status: Status) =>
                    void attempt("set_lane_status", { id: lane.id, status })
                  }
                  value={lane.status}
                >
                  {BOARD_STATUSES.map((status) => (
                    <MenuRadioItem closeOnClick key={status} value={status}>
                      <StatusIcon status={status} /> {STATUS_LABEL[status]}
                    </MenuRadioItem>
                  ))}
                </MenuRadioGroup>
                <MenuNote>
                  How this lane's tasks count in progress and completion.
                </MenuNote>
              </Submenu>
              <MenuSection>
                <MenuItem disabled={at <= 0} onClick={() => move(at - 1)}>
                  Move left
                </MenuItem>
                <MenuItem
                  disabled={at >= movable.length - 1}
                  onClick={() => move(at + 1)}
                >
                  Move right
                </MenuItem>
              </MenuSection>
              <MenuSection>
                <LaterItem
                  onChoose={() => ask({ kind: "delete-lane", lane })}
                  tone="danger"
                >
                  Delete lane…
                </LaterItem>
              </MenuSection>
            </>
          )}
        </ActionPopup>
      </MenuRoot>
    </>
  );
}

/** A + after the last lane, which opens into a name field. */
function AddLane({ project }: { project: Project }) {
  const [naming, setNaming] = useState(false);
  if (!naming)
    return (
      <span className={styles.addLane}>
        <IconButton
          aria-label="Add lane"
          icon={<PlusIcon size={16} />}
          onClick={() => setNaming(true)}
          title="Add lane"
          variant="inset"
        />
      </span>
    );
  return (
    <input
      aria-label="Lane name"
      // biome-ignore lint/a11y/noAutofocus: the field the button just opened
      autoFocus
      className={styles.laneName}
      onBlur={() => setNaming(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape") setNaming(false);
        const name = event.currentTarget.value.trim();
        if (event.key !== "Enter" || !name) return;
        void attempt("create_lane", {
          project_id: project.id,
          name,
          status: "doing",
        });
        setNaming(false);
      }}
      placeholder="Lane name"
    />
  );
}

function SwimlaneRow({
  children,
  folded,
  onFold,
  swimlane,
  total,
}: {
  children: ReactNode;
  folded: boolean;
  onFold(): void;
  swimlane: Swimlane;
  total: number;
}) {
  const Caret = folded ? CaretRightIcon : CaretDownIcon;
  return (
    <section aria-label={swimlane.title} className={styles.swimlane}>
      <button
        aria-expanded={!folded}
        className={styles.swimlaneHead}
        onClick={onFold}
        type="button"
      >
        <Caret size={14} />
        {swimlane.priority ? (
          <PriorityMark priority={swimlane.priority} />
        ) : swimlane.by === "module" ? (
          <BoxIcon size={16} />
        ) : (
          <LabelDot color={swimlane.color ?? "none"} />
        )}
        {swimlane.title}
        <span className={styles.count}>
          {total === 1 ? "1 item" : `${total} items`}
        </span>
      </button>
      {folded ? null : <div className={styles.cells}>{children}</div>}
    </section>
  );
}

/** Adds a task per Enter; Escape, or leaving it empty, closes it. */
export function NewTask({ lane, onClose }: { lane: Lane; onClose(): void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const add = () => {
    const title = field.current?.value.trim();
    if (!title || !field.current) return;
    field.current.value = "";
    void attempt("create_task", { lane_id: lane.id, title }).then((task) => {
      if (task === undefined && field.current && !field.current.value)
        field.current.value = title;
    });
  };
  return (
    <textarea
      aria-label={`New task in ${lane.name}`}
      // biome-ignore lint/a11y/noAutofocus: the field the button just opened
      autoFocus
      className={styles.titleField}
      onBlur={(event) => {
        if (!event.currentTarget.value.trim()) onClose();
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") onClose();
        if (event.key !== "Enter") return;
        event.preventDefault();
        add();
      }}
      placeholder="Task title"
      ref={field}
      rows={2}
    />
  );
}

export function RenameField({
  onClose,
  task,
}: {
  onClose(): void;
  task: Task;
}) {
  const save = (title: string) => {
    if (title && title !== task.title) void editTask(task, { title });
    onClose();
  };
  return (
    <textarea
      aria-label="Task title"
      // biome-ignore lint/a11y/noAutofocus: the title being renamed
      autoFocus
      className={styles.titleField}
      defaultValue={task.title}
      onBlur={(event) => save(event.currentTarget.value.trim())}
      onClick={(event) => event.stopPropagation()}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") onClose();
        if (event.key !== "Enter") return;
        event.preventDefault();
        save(event.currentTarget.value.trim());
      }}
      rows={2}
    />
  );
}

type CardProps = {
  index: BoardIndex;
  onRenamed?: () => void;
  prefs: Prefs;
  renaming?: boolean;
  task: Task;
  today: string;
};

const DraggableCard = memo(function DraggableCard({
  cell,
  collapsed,
  dragged,
  selected,
  startRename,
  ...card
}: CardProps & {
  cell: string;
  collapsed: boolean;
  dragged: boolean;
  selected: boolean;
  startRename(id: string): void;
}) {
  const { task, renaming } = card;
  const { listeners, setNodeRef } = useDraggable({
    id: `${cell}/${task.id}`,
    data: { task, cell },
    disabled: renaming ?? false,
  });
  return (
    // biome-ignore lint/a11y/useSemanticElements: a card holds a field while its task is renamed, which a button can't
    <div
      {...listeners}
      aria-pressed={selected}
      className={styles.card}
      data-collapsed={collapsed || undefined}
      data-dragged={dragged || undefined}
      data-selected={selected || undefined}
      data-task={task.id}
      data-waiting={card.index.attention(task) ? "" : undefined}
      onClick={() => selectTask(selected ? null : task.id)}
      onDoubleClick={() => startRename(task.id)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Escape") selectTask(null);
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        selectTask(task.id);
      }}
      ref={setNodeRef}
      role="button"
      tabIndex={0}
    >
      <TaskCard {...card} />
    </div>
  );
});

function TaskCard({
  index,
  onRenamed,
  prefs,
  renaming,
  task,
  today,
}: CardProps) {
  const shows = (field: Prefs["hidden"][number]) =>
    !prefs.hidden.includes(field);
  const labels = shows("labels") ? index.labels(task) : [];
  const module = shows("module") ? index.module(task) : undefined;
  const [first] = labels;
  const attention = index.attention(task);
  const chips = [
    holds(task) && !attention ? (
      <AgentChip index={index} key="agent" task={task} />
    ) : null,
    index.blocked.has(task.id) ? <BlockedChip key="blocked" /> : null,
    shows("priority") && task.priority !== "none" ? (
      <PriorityChip key="priority" priority={task.priority} />
    ) : null,
    labels.length > 2 && first ? (
      <Chip key="labels" title={labels.map(({ name }) => name).join(", ")}>
        <LabelDot color={first.color} /> {labels.length} labels
      </Chip>
    ) : (
      labels.map((label) => <LabelChip key={label.id} label={label} />)
    ),
    module ? <ModuleChip key="module" module={module} /> : null,
    shows("due") && task.due_date ? (
      <DueChip key="due" task={task} today={today} />
    ) : null,
  ]
    .flat()
    .filter(Boolean);
  return (
    <>
      {shows("id") ? (
        <span className={styles.cardId}>
          <KindTile kind={task.kind} /> {index.identifier(task)}
        </span>
      ) : null}
      {renaming && onRenamed ? (
        <RenameField onClose={onRenamed} task={task} />
      ) : (
        <span
          className={styles.cardTitle}
          data-done={task.status === "done" || undefined}
        >
          {task.title}
        </span>
      )}
      {attention ? (
        <span className={styles.cardWaiting}>
          <strong>{waitingFor(attention)}</strong>
          {attention.reason ? <span>{attention.reason}</span> : null}
        </span>
      ) : null}
      {chips.length ? <span className={styles.chips}>{chips}</span> : null}
    </>
  );
}
