/** A project's tasks, as a board or a list, with their filters and
 * display options. */
import { useMemo } from "react";
import {
  ArchiveIcon,
  CaretRightIcon,
  ListBulletsIcon,
  SlidersHorizontalIcon,
} from "../../src/shared/design-system/icons/index";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import {
  MenuCheckboxItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuSection,
  MenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import { usePage } from "./context";
import { FilterRow } from "./FilterRow";
import { NewButton, ProjectHeader, Total } from "./Header";
import { KanbanIcon } from "./icons";
import { Kanban, LaneFrame } from "./Kanban";
import { ListLayout } from "./ListLayout";
import { ActionPopup, LaterItem, Submenu } from "./menus";
import {
  type Lane,
  matches,
  type Project,
  STATUS_LABEL,
  STATUSES,
  type Swimlanes,
  type Task,
} from "./model";
import { Count } from "./parts";
import {
  CARD_FIELDS,
  type CardField,
  DONE_WINDOW_LABEL,
  doneCutoff,
  type Prefs,
  setPrefs,
  useView,
} from "./view";
import styles from "./Board.module.css";

const LAYOUTS = [
  { layout: "kanban", label: "Kanban", Icon: KanbanIcon },
  { layout: "list", label: "List", Icon: ListBulletsIcon },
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
  const kanban = prefs.layout === "kanban";
  const LayoutIcon = kanban ? KanbanIcon : ListBulletsIcon;
  return (
    <>
      <ProjectHeader project={project} view="board">
        <CaretRightIcon className={styles.quiet} size={16} />
        <h2 className={styles.crumb}>
          <LayoutIcon size={16} /> Tasks <Total count={total} />
        </h2>
        <span className={styles.tools}>
          <LayoutToggle />
          <DisplayMenu project={project} />
          <NewButton onClick={() => ask({ kind: "task" })} what="task" />
        </span>
      </ProjectHeader>
      <FilterRow labels={labels} modules={modules} />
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

/** Drawn as one more of the header's square buttons. */
function LayoutToggle() {
  const { prefs } = useView();
  return (
    <fieldset aria-label="Layout" className={styles.layouts}>
      {LAYOUTS.map(({ Icon, label, layout }) => (
        <button
          aria-label={label}
          aria-pressed={prefs.layout === layout}
          key={layout}
          onClick={() => setPrefs({ layout })}
          title={label}
          type="button"
        >
          <Icon size={16} />
        </button>
      ))}
    </fieldset>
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
