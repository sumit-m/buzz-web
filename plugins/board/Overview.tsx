/** Overview, every project at once, and Summary, one of them at a glance. */
import { type ReactNode, useState } from "react";
import {
  CalendarIcon,
  ChartBarIcon,
  CheckCircleIcon,
  CircleIcon,
  WarningCircleIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { usePage } from "./context";
import {
  BoxIcon,
  DoneIcon,
  InProgressIcon,
  OverdueIcon,
  StackIcon,
  TagIcon,
} from "./icons";
import { TaskRow } from "./ListLayout";
import {
  dueBuckets,
  type Filters,
  type Label,
  type Module,
  needsOwner,
  type Project,
  progress,
  STATUS_LABEL,
  type Status,
  type Task,
} from "./model";
import { LabelDot, ProgressBar, ProjectTile } from "./parts";
import { attempt } from "./store";
import { narrowTo } from "./view";
import styles from "./Board.module.css";

const LISTED = 8;

function Section({
  children,
  icon,
  title,
}: {
  children: ReactNode;
  icon: ReactNode;
  title: string;
}) {
  return (
    <section className={styles.section}>
      <h2>
        {icon} {title}
      </h2>
      {children}
    </section>
  );
}

function TaskList({
  empty,
  tasks,
  ...row
}: {
  compact?: boolean;
  empty: string;
  showProject?: boolean;
  showReason?: boolean;
  tasks: readonly Task[];
}) {
  const { openTask } = usePage();
  if (tasks.length === 0) return <p className={styles.quiet}>{empty}</p>;
  return (
    <div className={styles.rows}>
      {tasks.map((task) => (
        <TaskRow
          key={task.id}
          onOpen={() => openTask(task)}
          task={task}
          {...row}
        />
      ))}
    </div>
  );
}

/** What an agent can't go on with alone; nothing when there is none. */
function NeedsYou() {
  const { agents, board } = usePage();
  const tasks = needsOwner(board, agents);
  if (tasks.length === 0) return null;
  return (
    <Section icon={<WarningCircleIcon size={18} />} title="Needs you">
      <TaskList compact empty="" showProject showReason tasks={tasks} />
    </Section>
  );
}

export function AllProjects() {
  const { board, today } = usePage();
  const [archivedShown, setArchivedShown] = useState(false);
  const { overdue, week } = dueBuckets(board.tasks, today);
  const active = board.projects.filter(({ archived }) => !archived);
  const archived = board.projects.filter((project) => project.archived);
  return (
    <div className={styles.overview}>
      <NeedsYou />
      <div className={styles.pair}>
        <Section icon={<OverdueIcon size={18} />} title="Overdue">
          <TaskList
            compact
            empty="Nothing overdue."
            showProject
            tasks={overdue.slice(0, LISTED)}
          />
        </Section>
        <Section icon={<CalendarIcon size={18} />} title="Due this week">
          <TaskList
            compact
            empty="Nothing due this week."
            showProject
            tasks={week.slice(0, LISTED)}
          />
        </Section>
      </div>
      <Section icon={<InProgressIcon size={18} />} title="In progress">
        <TaskList
          empty="Nothing in progress."
          showProject
          tasks={board.tasks
            .filter(({ status }) => status === "doing")
            .slice(0, 10)}
        />
      </Section>
      <Section icon={<StackIcon size={18} />} title="Projects">
        <div className={styles.projects}>
          {active.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
        {active.length === 0 ? (
          <p className={styles.quiet}>No projects yet.</p>
        ) : null}
        {archived.length > 0 ? (
          <span>
            <Button
              aria-expanded={archivedShown}
              onClick={() => setArchivedShown(!archivedShown)}
              size="xs"
              variant="ghost"
            >
              {archivedShown ? "Hide archived" : "Show archived"}
            </Button>
          </span>
        ) : null}
        {archivedShown
          ? archived.map((project) => (
              <div className={styles.archivedRow} key={project.id}>
                <ProjectTile project={{ ...project, color: "gray" }} />
                <span className={styles.truncate}>{project.name}</span>
                <span className={styles.quiet}>{project.key}</span>
                <span className={styles.spacer} />
                <Button
                  onClick={() =>
                    void attempt("set_project_archived", {
                      id: project.id,
                      archived: false,
                    })
                  }
                  shape="control"
                  size="xs"
                >
                  Restore
                </Button>
              </div>
            ))
          : null}
      </Section>
    </div>
  );
}

function ProjectCard({ project }: { project: Project }) {
  const { board, go } = usePage();
  const { done, fraction, percent, total } = progress(
    board.tasks.filter((task) => task.project_id === project.id),
  );
  return (
    <button
      className={styles.projectCard}
      data-color={project.color}
      onClick={() => go({ view: "overview", project: project.id })}
      type="button"
    >
      <span className={styles.projectCardTop}>
        <ProjectTile project={project} />
        <span className={styles.truncate}>{project.name}</span>
        <span className={styles.projectKey}>{project.key}</span>
      </span>
      <ProgressBar fraction={fraction} label={`${project.name}: done`} />
      <span className={styles.progressLine}>
        {total - done} open <span>{percent}</span>
      </span>
    </button>
  );
}

const PROGRESS_ORDER: readonly Status[] = ["done", "doing", "todo", "backlog"];

export function ProjectSummary({ project }: { project: Project }) {
  const { board, today } = usePage();
  const inProject = <T extends { project_id: string }>(items: readonly T[]) =>
    items.filter((item) => item.project_id === project.id);
  const tasks = inProject(board.tasks);
  const { overdue, week } = dueBuckets(tasks, today);
  const { done, percent, total } = progress(tasks);
  const of = (status: Status) =>
    tasks.filter((task) => task.status === status).length;
  const tiles = [
    ["Open", total - done, <CircleIcon key="open" size={16} />, undefined],
    [
      "In progress",
      of("doing"),
      <InProgressIcon key="doing" size={16} />,
      "doing",
    ],
    [
      "Overdue",
      overdue.length,
      <WarningCircleIcon key="overdue" size={16} />,
      "overdue",
    ],
    ["Done", done, <DoneIcon key="done" size={16} />, "done"],
  ] as const;
  const finished = tasks
    .filter(({ status }) => status === "done")
    .sort((a, b) => (b.completed_at ?? 0) - (a.completed_at ?? 0));
  return (
    <div className={styles.overview}>
      {project.notes ? (
        <p className={styles.projectNotes}>{project.notes}</p>
      ) : null}
      <div className={styles.tiles}>
        {tiles.map(([name, count, icon, tone]) => (
          <div className={styles.tile} key={name}>
            <span data-tone={tone}>
              {icon} {name}
            </span>
            <strong>{count}</strong>
          </div>
        ))}
      </div>
      <Section icon={<ChartBarIcon size={18} />} title="Progress">
        <div className={styles.lanesBar}>
          {PROGRESS_ORDER.map((status) =>
            of(status) > 0 ? (
              <span
                data-status={status}
                key={status}
                style={{ flexGrow: of(status) }}
              />
            ) : null,
          )}
        </div>
        <div className={styles.legend}>
          {PROGRESS_ORDER.map((status) => (
            <span data-status={status} key={status}>
              {STATUS_LABEL[status]} {of(status)}
            </span>
          ))}
          <strong>{percent} done</strong>
        </div>
      </Section>
      <div className={styles.pair}>
        <Section icon={<CalendarIcon size={18} />} title="Due soon">
          <TaskList
            compact
            empty="Nothing due in the next 7 days."
            tasks={[...overdue, ...week].slice(0, LISTED)}
          />
        </Section>
        <Section
          icon={<CheckCircleIcon size={18} />}
          title="Recently completed"
        >
          <TaskList
            compact
            empty="Nothing finished yet."
            tasks={finished.slice(0, LISTED)}
          />
        </Section>
      </div>
      <div className={styles.pair}>
        <Section icon={<TagIcon size={18} />} title="Labels">
          <Breakdown
            empty="No labels yet."
            items={inProject(board.labels)}
            narrow={({ id }) => ({ labels: [id] })}
            project={project}
            tasksOf={({ id }) =>
              tasks.filter(({ label_ids }) => label_ids.includes(id))
            }
          />
        </Section>
        <Section icon={<BoxIcon size={18} />} title="Modules">
          <Breakdown
            empty="No modules yet."
            items={inProject(board.modules).filter(({ archived }) => !archived)}
            narrow={({ id }) => ({ module: id })}
            project={project}
            tasksOf={({ id }) =>
              tasks.filter(({ module_id }) => module_id === id)
            }
          />
        </Section>
      </div>
    </div>
  );
}

/** How far each label or module is; one opens its tasks. */
function Breakdown<T extends Label | Module>({
  empty,
  items,
  narrow,
  project,
  tasksOf,
}: {
  empty: string;
  items: readonly T[];
  narrow(item: T): Partial<Filters>;
  project: Project;
  tasksOf(item: T): readonly Task[];
}) {
  const { go } = usePage();
  if (items.length === 0) return <p className={styles.quiet}>{empty}</p>;
  return (
    <div className={styles.rows}>
      {items.map((item) => {
        const { done, fraction, total } = progress(tasksOf(item));
        return (
          <button
            className={styles.breakdown}
            key={item.id}
            onClick={() => {
              narrowTo(project.id, narrow(item));
              go({ view: "board", project: project.id });
            }}
            type="button"
          >
            <span>
              {"color" in item ? <LabelDot color={item.color} /> : null}
              <span className={styles.truncate}>{item.name}</span>
              <span className={styles.quiet}>
                {done}/{total}
              </span>
            </span>
            <ProgressBar fraction={fraction} label={`${item.name}: done`} />
          </button>
        );
      })}
    </div>
  );
}
