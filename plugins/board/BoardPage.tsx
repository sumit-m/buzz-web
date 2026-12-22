/** The Tasks page: Overview, then a project's Summary, Board, Modules and
 * Labels, with the open task's panel beside them. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useShellPane } from "../../src/app/shell/ShellPaneToggle";
import type { Navigation } from "../../src/features/navigation/controller";
import type { PageProps } from "../../src/features/pages/service";
import type { Panels } from "../../src/features/panels/service";
import type { RelayData } from "../../src/features/relay/service";
import { PlusIcon } from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { EmptyState } from "../../src/shared/design-system/ui/EmptyState";
import { FullPageSurface } from "../../src/shared/design-system/ui/FullPageSurface";
import { useRelay } from "../shared/relay";
import { useAgents } from "./agents";
import { type DialogState, type PageContext, PageProvider } from "./context";
import { BoardDialog } from "./dialogs";
import { PageTitle, ProjectHeader } from "./Header";
import { StackIcon } from "./icons";
import { LabelsPage } from "./Labels";
import type { Task } from "./model";
import { ModulesPage } from "./Modules";
import { AllProjects, ProjectSummary } from "./Overview";
import { type BoardRoute, boardTarget, routeOf } from "./page";
import { indexOf, useToday } from "./parts";
import { Search } from "./Search";
import { openPage, refresh, useBoard } from "./store";
import { TaskPanel } from "./TaskPanel";
import {
  currentProject,
  selectTask,
  setSearching,
  showProject,
  useView,
} from "./view";
import { EmptyBoard, ProjectTasks } from "./ProjectTasks";
import styles from "./Board.module.css";

/** Names the task panel's width, which the viewer drags. */
const TASK_PANEL = "buzz-web.board.task";

export function createBoardPage({
  open,
  relay,
  useSplit,
}: {
  open: Navigation["open"];
  relay: RelayData;
  useSplit: Panels["ui"]["useSplit"];
}) {
  return function BoardPage({ navigation }: PageProps) {
    const { scope, session } = useRelay(relay);
    const split = useSplit(session?.scope, TASK_PANEL, 330, 280);
    const { status, board } = useBoard();
    const agents = useAgents();
    const { prefs, searching, task: selected } = useView();
    const today = useToday();
    const [dialog, setDialog] = useState<DialogState | null>(null);
    const route = routeOf(navigation?.target) ?? { view: "overview" as const };

    useEffect(() => openPage(), []);
    const { project: routed, task: linked } = route;
    const visit = navigation?.openingId;
    // biome-ignore lint/correctness/useExhaustiveDependencies: a new visit shows its project and task again
    useEffect(() => {
      if (routed) showProject(routed);
      if (linked) selectTask(linked);
    }, [routed, linked, visit]);

    const go = useCallback(
      (next: BoardRoute) => void open(boardTarget(next)),
      [],
    );
    const openTask = useCallback(
      (task: Task) =>
        go({ view: "board", project: task.project_id, task: task.id }),
      [go],
    );
    const index = useMemo(() => indexOf(board, agents), [board, agents]);
    const page = useMemo<PageContext>(
      () => ({
        agents,
        ask: setDialog,
        board,
        go,
        index,
        open,
        openTask,
        scope,
        session,
        today,
      }),
      [agents, board, go, index, openTask, scope, session, today],
    );

    const project =
      route.view === "overview"
        ? board.projects.find(({ id, archived }) => id === routed && !archived)
        : currentProject(board, prefs);
    const inProject = (wanted: string | null) =>
      project && route.view === "board"
        ? board.tasks.find(
            ({ id, project_id }) => id === wanted && project_id === project.id,
          )
        : undefined;
    const task = inProject(selected);
    // The app's sidebar button closes the task's panel, and opens the last
    // one again.
    const [last, setLast] = useState<string | null>(null);
    if (task && task.id !== last) setLast(task.id);
    const again = task ? undefined : inProject(last);
    useShellPane({
      available: (task ?? again) !== undefined,
      open: task !== undefined,
      toggle: () => selectTask(again?.id ?? null),
    });

    if (status === "absent")
      return (
        <FullPageSurface>
          <EmptyState
            action={<Button onClick={() => void refresh()}>Try again</Button>}
            description="This server's board service did not answer."
            frame="none"
            icon={<StackIcon size={24} />}
            title="Tasks can't be reached"
          />
        </FullPageSurface>
      );

    return (
      <PageProvider value={page}>
        <div className={styles.layout} ref={split.ref}>
          <div className={styles.main}>
            <div className={styles.page}>
              {project && route.view !== "overview" ? null : project ? (
                <ProjectHeader project={project} view={route.view} />
              ) : (
                <PageTitle view={route.view}>
                  <Button
                    onClick={() => setDialog({ kind: "project" })}
                    shape="control"
                    size="sm"
                  >
                    <PlusIcon size={16} /> New project
                  </Button>
                </PageTitle>
              )}
              {route.view === "overview" ? (
                project ? (
                  <ProjectSummary project={project} />
                ) : (
                  <AllProjects />
                )
              ) : route.view === "board" ? (
                project ? (
                  <ProjectTasks project={project} />
                ) : (
                  <EmptyBoard />
                )
              ) : route.view === "modules" ? (
                project ? (
                  <ModulesPage project={project} />
                ) : null
              ) : project ? (
                <LabelsPage project={project} />
              ) : null}
            </div>
          </div>
          {task ? (
            <aside aria-label="Task" className={styles.taskPanel}>
              {split.handle}
              <TaskPanel key={task.id} task={task} />
            </aside>
          ) : null}
        </div>
        <BoardDialog dialog={dialog} onClose={() => setDialog(null)} />
        <Search onClose={() => setSearching(false)} open={searching} />
      </PageProvider>
    );
  };
}
