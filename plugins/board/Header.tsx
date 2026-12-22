/** The page's top row: the project, which its name switches, and the page. */
import { type ReactNode, useRef, useState } from "react";
import {
  ArchiveIcon,
  CaretDownIcon,
  CaretRightIcon,
  CheckIcon,
  PencilSimpleIcon,
  PlusIcon,
  SquaresFourIcon,
  TrashIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { NavigationItem } from "../../src/shared/design-system/ui/NavigationItem";
import {
  PopoverPopup,
  PopoverRoot,
  PopoverTrigger,
} from "../../src/shared/design-system/ui/Popover";
import { SearchField } from "../../src/shared/design-system/ui/SearchField";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
import { usePage } from "./context";
import { BoxIcon, StackIcon, TagIcon, ListDetailsIcon } from "./icons";
import type { Project } from "./model";
import type { ViewName } from "./page";
import { ProjectTile } from "./parts";
import { attempt } from "./store";
import styles from "./Board.module.css";

const VIEW = {
  overview: { label: "Overview", Icon: SquaresFourIcon },
  board: { label: "Board", Icon: StackIcon },
  modules: { label: "Modules", Icon: BoxIcon },
  labels: { label: "Labels", Icon: TagIcon },
};

/** One project at a glance; Overview is every project's. */
const SUMMARY = { label: "Summary", Icon: ListDetailsIcon };

/** The top row with no project to show. */
export function PageTitle({
  children,
  view,
}: {
  children: ReactNode;
  view: ViewName;
}) {
  const { Icon, label } = VIEW[view];
  return (
    <header className={styles.header}>
      <Icon size={18} />
      <h1 className={styles.pageName}>{label}</h1>
      <span className={styles.spacer} />
      {children}
    </header>
  );
}

export const Total = ({ count }: { count: number }) => (
  <span className={styles.total}>{count}</span>
);

/** The view's main action; only "New" where there is little room. */
export function NewButton({
  onClick,
  what,
}: {
  onClick(): void;
  what: string;
}) {
  return (
    <span className={styles.accent}>
      <Button
        aria-label={`New ${what}`}
        onClick={onClick}
        shape="control"
        size="sm"
        variant="prominent"
      >
        <PlusIcon size={16} />
        <span>
          New<span className={styles.roomy}> {what}</span>
        </span>
      </Button>
    </span>
  );
}

export function ProjectHeader({
  children,
  count,
  project,
  view,
}: {
  /** What the view adds: further crumbs, and its tools at the right. */
  children?: ReactNode;
  /** How many there are of what the view lists. */
  count?: number;
  project: Project;
  view: ViewName;
}) {
  const { go } = usePage();
  const { Icon, label } = view === "overview" ? SUMMARY : VIEW[view];
  return (
    <header className={styles.header}>
      {view === "overview" ? (
        <>
          <button
            className={styles.projectName}
            onClick={() => go({ view: "overview" })}
            type="button"
          >
            <SquaresFourIcon size={18} /> Overview
          </button>
          <CaretRightIcon className={styles.quiet} size={16} />
        </>
      ) : null}
      <ProjectTile project={project} />
      <ProjectSwitch project={project} view={view} />
      <CaretRightIcon className={styles.quiet} size={16} />
      <span className={styles.crumb}>
        <Icon size={16} /> {label}
        {count === undefined ? null : <Total count={count} />}
      </span>
      {children}
    </header>
  );
}

function ProjectSwitch({
  project,
  view,
}: {
  project: Project;
  view: ViewName;
}) {
  const { ask, board, go } = usePage();
  const notify = useToastNotification();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLElement>(null);
  /** Runs once the list has closed and given the focus back. */
  const chosen = useRef<(() => void) | undefined>(undefined);
  const wanted = query.trim().toLowerCase();
  const projects = board.projects.filter(
    ({ archived, key, name }) =>
      !archived &&
      (name.toLowerCase().includes(wanted) ||
        key.toLowerCase().includes(wanted)),
  );
  const choose = (choice: () => void) => {
    chosen.current = choice;
    setOpen(false);
  };
  const show = (id: string) => choose(() => go({ view, project: id }));
  const archive = async () => {
    const done = await attempt("set_project_archived", {
      id: project.id,
      archived: true,
    });
    if (done === undefined) return;
    go({ view: "overview" });
    notify(`${project.name} archived`, "success", {
      label: "Undo",
      onClick: () =>
        void attempt("set_project_archived", {
          id: project.id,
          archived: false,
        }),
    });
  };
  const step = (by: number) => {
    const rows = [
      ...(list.current?.querySelectorAll<HTMLElement>(
        "button:not([data-beside])",
      ) ?? []),
    ];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const next = at + by;
    if (next < 0) search.current?.focus();
    else rows[Math.min(next, rows.length - 1)]?.focus();
  };
  return (
    <PopoverRoot
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setQuery("");
      }}
      open={open}
    >
      <PopoverTrigger
        render={
          <button className={styles.projectName} type="button">
            <span className={styles.truncate}>{project.name}</span>
            <CaretDownIcon className={styles.quiet} size={16} />
          </button>
        }
      />
      <PopoverPopup
        aria-label="Projects"
        finalFocus={() => {
          const choice = chosen.current;
          chosen.current = undefined;
          choice?.();
          return !choice;
        }}
        initialFocus={search}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          step(event.key === "ArrowDown" ? 1 : -1);
        }}
        padding="list"
      >
        <SearchField
          inputRef={search}
          label="Search projects"
          onKeyDown={(event) => {
            const [first] = projects;
            if (event.key === "Enter" && first) show(first.id);
          }}
          onValueChange={setQuery}
          placeholder="Search projects"
          value={query}
          variant="compact"
        />
        <div className={styles.projectList} ref={list}>
          <div className={styles.projectRows}>
            {projects.map((other) => (
              <div className={styles.projectRow} key={other.id}>
                <NavigationItem
                  icon={<ProjectTile project={other} size={20} />}
                  label={other.name}
                  onClick={() => show(other.id)}
                  trailing={
                    <span className={styles.projectKey}>
                      {other.key}
                      {other.id === project.id ? <CheckIcon size={16} /> : null}
                    </span>
                  }
                />
                <IconButton
                  aria-label={`Edit ${other.name}`}
                  data-beside=""
                  icon={<PencilSimpleIcon size={16} />}
                  onClick={() =>
                    choose(() => ask({ kind: "project", project: other }))
                  }
                  size="xs"
                  title="Edit project"
                />
              </div>
            ))}
            {projects.length === 0 ? (
              <p className={styles.note}>No matching projects</p>
            ) : null}
          </div>
          <hr className={styles.rule} />
          <NavigationItem
            icon={<PlusIcon size={16} />}
            label="New project"
            onClick={() => choose(() => ask({ kind: "project" }))}
          />
          <NavigationItem
            icon={<ArchiveIcon size={16} />}
            label="Archive project"
            onClick={() => choose(() => void archive())}
          />
          <span className={styles.danger}>
            <NavigationItem
              icon={<TrashIcon size={16} />}
              label="Delete project"
              onClick={() =>
                choose(() => ask({ kind: "delete-project", project }))
              }
            />
          </span>
        </div>
      </PopoverPopup>
    </PopoverRoot>
  );
}
