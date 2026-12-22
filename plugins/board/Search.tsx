/** One search over every project: work items, modules and projects, ranked by
 * the board service. */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { NavigationItem } from "../../src/shared/design-system/ui/NavigationItem";
import { SearchField } from "../../src/shared/design-system/ui/SearchField";
import { messageOf } from "../shared/server-call";
import { usePage } from "./context";
import { BoxIcon } from "./icons";
import type { Module, Project, Task } from "./model";
import { KindTile, ProjectTile } from "./parts";
import { ask } from "./store";
import { narrowTo } from "./view";
import styles from "./Board.module.css";

type Found = Readonly<{
  tasks: readonly Task[];
  modules: readonly Module[];
  projects: readonly Project[];
}>;
const NOTHING: Found = { tasks: [], modules: [], projects: [] };
const DEBOUNCE_MS = 120;

export function Search({ onClose, open }: { onClose(): void; open: boolean }) {
  const input = useRef<HTMLElement>(null);
  const chosen = useRef(false);
  return (
    <Dialog
      dismissOnOutsideClick
      finalFocus={() => !chosen.current}
      initialFocus={input}
      motion="none"
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      open={open}
      presentation="search"
      title="Search tasks"
    >
      {open ? (
        <SearchBody
          choose={(choice) => {
            chosen.current = true;
            onClose();
            choice();
          }}
          input={input}
        />
      ) : null}
    </Dialog>
  );
}

type Row = Readonly<{
  key: string;
  icon: ReactNode;
  label: ReactNode;
  trailing: ReactNode;
  choose(): void;
}>;

function SearchBody({
  choose,
  input,
}: {
  choose(choice: () => void): void;
  input: React.RefObject<HTMLElement | null>;
}) {
  const { board, go, index, openTask } = usePage();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState(NOTHING);
  const [error, setError] = useState<string>();
  const [at, setAt] = useState(0);
  const wanted = query.trim();
  useEffect(() => {
    if (!wanted) {
      setFound(NOTHING);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      ask<Found>("search", { query: wanted, limit: 30 }, controller.signal)
        .then((next) => {
          setFound(next);
          setAt(0);
          setError(undefined);
        })
        .catch((failure: unknown) => {
          if (!controller.signal.aborted) setError(messageOf(failure));
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [wanted]);

  const projectOf = (id: string) => {
    const project = board.projects.find((other) => other.id === id);
    return project ? (
      <span className={styles.rowProject}>
        <ProjectTile project={project} size={16} />
        <span className={styles.truncate}>{project.name}</span>
      </span>
    ) : null;
  };
  const groups: { title: string; rows: Row[] }[] = [
    {
      title: "Tasks",
      rows: found.tasks.map((task) => ({
        key: task.id,
        icon: <KindTile kind={task.kind} />,
        label: (
          <>
            <span className={styles.rowId}>{index.identifier(task)}</span>{" "}
            <Marked text={task.title} words={wanted} />
          </>
        ),
        trailing: (
          <>
            {board.lanes.find(({ id }) => id === task.lane_id)?.name}
            {projectOf(task.project_id)}
          </>
        ),
        choose: () => openTask(task),
      })),
    },
    {
      title: "Modules",
      rows: found.modules.map((module) => ({
        key: module.id,
        icon: <BoxIcon size={16} />,
        label: <Marked text={module.name} words={wanted} />,
        trailing: projectOf(module.project_id),
        choose: () => {
          narrowTo(module.project_id, { module: module.id });
          go({ view: "board", project: module.project_id });
        },
      })),
    },
    {
      title: "Projects",
      rows: found.projects.map((project) => ({
        key: project.id,
        icon: <ProjectTile project={project} size={20} />,
        label: <Marked text={project.name} words={wanted} />,
        trailing: project.key,
        choose: () => go({ view: "overview", project: project.id }),
      })),
    },
  ].filter(({ rows }) => rows.length > 0);
  const rows = groups.flatMap((group) => group.rows);
  const current = rows[Math.min(at, rows.length - 1)];
  return (
    <>
      <SearchField
        inputRef={input}
        label="Search tasks"
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
          if (step) {
            event.preventDefault();
            setAt(Math.max(0, Math.min(at + step, rows.length - 1)));
          } else if (event.key === "Enter" && current) {
            event.preventDefault();
            choose(current.choose);
          }
        }}
        onValueChange={setQuery}
        placeholder="Search tasks, modules and projects"
        value={query}
        variant="palette"
      />
      <div className={styles.results}>
        {error ? (
          <p className={styles.note} role="alert">
            {error}
          </p>
        ) : null}
        {groups.map(({ rows: listed, title }) => (
          <section aria-label={title} key={title}>
            <h3 className={styles.resultsHead}>
              {title} · {listed.length}
            </h3>
            {listed.map((row) => (
              <Result
                current={row === current}
                key={row.key}
                onChoose={() => choose(row.choose)}
                row={row}
              />
            ))}
          </section>
        ))}
        {wanted && !error && rows.length === 0 ? (
          <p className={styles.note}>Nothing found</p>
        ) : null}
      </div>
    </>
  );
}

function Result({
  current,
  onChoose,
  row,
}: {
  current: boolean;
  onChoose(): void;
  row: Row;
}) {
  const item = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (current) item.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  return (
    <div ref={item}>
      <NavigationItem
        highlighted={current}
        icon={row.icon}
        label={row.label}
        onClick={onChoose}
        trailing={<span className={styles.resultEnd}>{row.trailing}</span>}
        variant="option"
      />
    </div>
  );
}

/** `text` with the searched words marked. */
function Marked({ text, words }: { text: string; words: string }) {
  const parts = words
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  let at = 0;
  return text
    .split(new RegExp(`(${parts.join("|")})`, "gi"))
    .map((piece, position) => {
      const key = at;
      at += piece.length;
      return position % 2 ? (
        <mark className={styles.mark} key={key}>
          {piece}
        </mark>
      ) : (
        piece
      );
    });
}
