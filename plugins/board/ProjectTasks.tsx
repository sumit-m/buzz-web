/** A project's tasks, as a board or a list, with their filters and
 * display options. */
import { type ReactNode, useMemo } from "react";
import {
  ArchiveIcon,
  CaretRightIcon,
  ListBulletsIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "../../src/shared/design-system/icons/index";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import {
  MenuCheckboxItem,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuSection,
  MenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import { SegmentedToggle } from "../shared/SegmentedToggle";
import { usePage } from "./context";
import { NewButton, ProjectHeader, Total } from "./Header";
import { BoxIcon, FilterIcon, KanbanIcon } from "./icons";
import { Kanban, LaneFrame } from "./Kanban";
import { ListLayout } from "./ListLayout";
import {
  ActionPopup,
  LabelChoices,
  LaterItem,
  Submenu,
  toggled,
} from "./menus";
import {
  hasFilters,
  type Lane,
  KIND_LABEL,
  KINDS,
  matches,
  PRIORITIES,
  PRIORITY_LABEL,
  type Project,
  STATUS_LABEL,
  STATUSES,
  type Swimlanes,
  type Task,
} from "./model";
import { Count, KindMark, LabelDot, PriorityMark } from "./parts";
import {
  CARD_FIELDS,
  type CardField,
  clearFilters,
  DONE_WINDOW_LABEL,
  doneCutoff,
  type Prefs,
  setFilters,
  setPrefs,
  useView,
} from "./view";
import styles from "./Board.module.css";

const LAYOUTS = [
  { value: "kanban", label: "Kanban" },
  { value: "list", label: "List" },
] as const;

/** One lane with what the board shows of it. */
export type LaneItems = Readonly<{
  lane: Lane;
  /** Every task of the lane. */
  all: readonly Task[];
  /** Those the filters and the done window leave. */
  shown: readonly Task[];
  /** Finished ones only the done window leaves out. */
  older: number;
}>;

export function ProjectTasks({ project }: { project: Project }) {
  const { ask, board, index } = usePage();
  const { filters, prefs } = useView();
  const { doneWindow } = prefs;
  const lanes = useMemo<LaneItems[]>(() => {
    const cutoff = doneCutoff(doneWindow, Date.now());
    return board.lanes
      .filter((lane) => lane.project_id === project.id)
      .map((lane) => {
        const all = board.tasks.filter((task) => task.lane_id === lane.id);
        const admitted = all.filter((task) => matches(task, filters));
        const shown =
          lane.status === "done"
            ? admitted.filter((task) => (task.completed_at ?? 0) >= cutoff)
            : admitted;
        return { lane, all, shown, older: admitted.length - shown.length };
      });
  }, [board, doneWindow, filters, project.id]);
  const modules = board.modules.filter(
    (module) => module.project_id === project.id && !module.archived,
  );
  const labels = board.labels.filter(
    (label) => label.project_id === project.id,
  );
  const total = lanes.reduce(
    (count, { shown, older }) => count + shown.length + older,
    0,
  );
  const module = modules.find(({ id }) => id === filters.module);
  const kanban = prefs.layout === "kanban";
  const LayoutIcon = kanban ? KanbanIcon : ListBulletsIcon;
  return (
    <>
      <ProjectHeader project={project} view="board">
        <CaretRightIcon className={styles.quiet} size={16} />
        <h2 className={styles.crumb}>
          <LayoutIcon size={16} /> Tasks <Total count={total} />
        </h2>
        <span className={styles.scopes}>
          {module ? (
            <Scope onClear={() => setFilters({ module: null })}>
              <BoxIcon size={14} /> {module.name}
            </Scope>
          ) : null}
          {labels
            .filter(({ id }) => filters.labels.includes(id))
            .map((label) => (
              <Scope
                key={label.id}
                onClear={() =>
                  setFilters({ labels: toggled(filters.labels, label.id) })
                }
              >
                <LabelDot color={label.color} /> {label.name}
              </Scope>
            ))}
        </span>
        <span className={styles.tools}>
          <SegmentedToggle<Prefs["layout"]>
            label="Layout"
            onChange={(layout) => setPrefs({ layout })}
            options={LAYOUTS}
            value={prefs.layout}
          />
          <MenuRoot>
            <MenuTrigger
              render={
                <IconButton
                  aria-label="Filter"
                  icon={
                    <span
                      className={styles.filterIcon}
                      data-active={hasFilters(filters) || undefined}
                    >
                      <FilterIcon size={16} />
                    </span>
                  }
                  title="Filter"
                  variant="inset"
                />
              }
            />
            <MenuPopup align="end" aria-label="Filter" size="compact">
              <Submenu label="Type">
                {KINDS.map((kind) => (
                  <MenuCheckboxItem
                    checked={filters.kinds.includes(kind)}
                    key={kind}
                    onCheckedChange={() =>
                      setFilters({
                        kinds: KINDS.filter(
                          (other) =>
                            filters.kinds.includes(other) !== (other === kind),
                        ),
                      })
                    }
                  >
                    <KindMark kind={kind} /> {KIND_LABEL[kind]}
                  </MenuCheckboxItem>
                ))}
              </Submenu>
              <Submenu label="Priority">
                {PRIORITIES.map((priority) => (
                  <MenuCheckboxItem
                    checked={filters.priorities.includes(priority)}
                    key={priority}
                    onCheckedChange={() =>
                      setFilters({
                        priorities: PRIORITIES.filter(
                          (other) =>
                            filters.priorities.includes(other) !==
                            (other === priority),
                        ),
                      })
                    }
                  >
                    <PriorityMark priority={priority} />{" "}
                    {PRIORITY_LABEL[priority]}
                  </MenuCheckboxItem>
                ))}
              </Submenu>
              <Submenu label="Labels">
                <LabelChoices
                  labels={labels}
                  onChange={(chosen) => setFilters({ labels: chosen })}
                  value={filters.labels}
                />
              </Submenu>
              <Submenu label="Module">
                <MenuRadioGroup
                  onValueChange={(id: string) =>
                    setFilters({ module: id || null })
                  }
                  value={filters.module ?? ""}
                >
                  <MenuRadioItem closeOnClick value="">
                    Any
                  </MenuRadioItem>
                  {modules.map(({ id, name }) => (
                    <MenuRadioItem closeOnClick key={id} value={id}>
                      {name}
                    </MenuRadioItem>
                  ))}
                </MenuRadioGroup>
              </Submenu>
              <MenuSection>
                <MenuItem
                  disabled={!hasFilters(filters)}
                  onClick={clearFilters}
                >
                  Clear filters
                </MenuItem>
              </MenuSection>
            </MenuPopup>
          </MenuRoot>
          <DisplayMenu project={project} />
          <NewButton onClick={() => ask({ kind: "task" })} what="task" />
        </span>
      </ProjectHeader>
      {kanban ? (
        <Kanban
          index={index}
          key={project.id}
          labels={labels}
          lanes={lanes}
          modules={modules}
          project={project}
        />
      ) : (
        <ListLayout key={project.id} lanes={lanes} />
      )}
    </>
  );
}

function Scope({
  children,
  onClear,
}: {
  children: ReactNode;
  onClear(): void;
}) {
  return (
    <span className={styles.scope}>
      {children}
      <button
        aria-label="Show all tasks"
        onClick={onClear}
        title="Show all tasks"
        type="button"
      >
        <XIcon size={12} />
      </button>
    </span>
  );
}

const FIELD_LABEL: Record<CardField, string> = {
  id: "ID",
  priority: "Priority",
  due: "Due date",
  labels: "Labels",
  module: "Module",
};
const SWIMLANE_LABEL: Record<Swimlanes, string> = {
  none: "None",
  module: "Module",
  priority: "Priority",
  label: "Label",
};
const DENSITY_LABEL: Record<Prefs["density"], string> = {
  comfortable: "Comfortable",
  compact: "Compact",
};

function Choices<K extends "swimlanes" | "density" | "doneWindow">({
  label,
  name,
  options,
}: {
  label: string;
  name: K;
  options: Record<Prefs[K], string>;
}) {
  const { prefs } = useView();
  return (
    <Submenu label={label}>
      <MenuRadioGroup
        onValueChange={(value: Prefs[K]) => setPrefs({ [name]: value })}
        value={prefs[name]}
      >
        {(Object.keys(options) as Prefs[K][]).map((value) => (
          <MenuRadioItem closeOnClick key={value} value={value}>
            {options[value]}
          </MenuRadioItem>
        ))}
      </MenuRadioGroup>
    </Submenu>
  );
}

function DisplayMenu({ project }: { project: Project }) {
  const { ask } = usePage();
  const { prefs } = useView();
  return (
    <MenuRoot>
      <MenuTrigger
        render={
          <IconButton
            aria-label="Display options"
            icon={<SlidersHorizontalIcon size={16} />}
            title="Display options"
            variant="inset"
          />
        }
      />
      <ActionPopup label="Display options">
        <Submenu label="Show on cards">
          {CARD_FIELDS.map((field) => (
            <MenuCheckboxItem
              checked={!prefs.hidden.includes(field)}
              key={field}
              onCheckedChange={(shown) =>
                setPrefs({
                  hidden: shown
                    ? prefs.hidden.filter((other) => other !== field)
                    : [...prefs.hidden, field],
                })
              }
            >
              {FIELD_LABEL[field]}
            </MenuCheckboxItem>
          ))}
        </Submenu>
        <Choices label="Swimlanes" name="swimlanes" options={SWIMLANE_LABEL} />
        <Choices label="Density" name="density" options={DENSITY_LABEL} />
        <Choices
          label="Done lanes show"
          name="doneWindow"
          options={DONE_WINDOW_LABEL}
        />
        <MenuCheckboxItem
          checked={prefs.backlog}
          onCheckedChange={(backlog) => setPrefs({ backlog })}
        >
          Backlog column
        </MenuCheckboxItem>
        <MenuSection>
          <LaterItem onChoose={() => ask({ kind: "archived", project })}>
            <ArchiveIcon size={16} /> Archived tasks…
          </LaterItem>
        </MenuSection>
      </ActionPopup>
    </MenuRoot>
  );
}

/** The board of someone with no project yet: its lanes, empty. */
export function EmptyBoard() {
  return (
    <div className={styles.board}>
      {STATUSES.map((status) => (
        <LaneFrame
          key={status}
          name={STATUS_LABEL[status]}
          status={status}
          trailing={<Count count={0} />}
        />
      ))}
    </div>
  );
}
