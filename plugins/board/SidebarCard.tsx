/** The Tasks card in the sidebar: the board's pages, then the current
 * project's modules and labels, each opening the tasks narrowed to it. */
import type { ReactNode } from "react";
import type { SidebarCardBodyProps } from "../../src/features/channel-navigation/sidebar-sections-service";
import {
  CaretDownIcon,
  CaretRightIcon,
  SquaresFourIcon,
} from "../../src/shared/design-system/icons/index";
import { NavigationItem } from "../../src/shared/design-system/ui/NavigationItem";
import { useAgents } from "./agents";
import { BoxIcon, StackIcon, TagIcon } from "./icons";
import { type Label, type Module, needsOwner, unseenCount } from "./model";
import { type BoardRoute, boardTarget, routeOf } from "./page";
import { LabelDot } from "./parts";
import { useBoard } from "./store";
import {
  clearFilters,
  currentProject,
  hasNarrowing,
  isNarrowedTo,
  narrowTo,
  setPrefs,
  useView,
} from "./view";
import styles from "./Board.module.css";

const PAGES = [
  { view: "overview", label: "Overview", icon: <SquaresFourIcon size={16} /> },
  { view: "board", label: "Board", icon: <StackIcon size={16} /> },
  { view: "modules", label: "Modules", icon: <BoxIcon size={16} /> },
  { view: "labels", label: "Labels", icon: <TagIcon size={16} /> },
] as const;

export function BoardCard({ open, target }: SidebarCardBodyProps) {
  const { board } = useBoard();
  const agents = useAgents();
  const { filters, prefs } = useView();
  const shown = routeOf(target);
  const project = currentProject(board, prefs);
  const go = (view: BoardRoute["view"]) =>
    open(
      boardTarget({
        view,
        ...(project && view !== "overview" ? { project: project.id } : {}),
      }),
    );
  const narrowed = [
    ...board.modules.filter(
      (module) => module.project_id === project?.id && !module.archived,
    ),
    ...board.labels.filter((label) => label.project_id === project?.id),
  ];
  const waiting = needsOwner(board, agents).length > 0;
  const unseen = unseenCount(board, agents);
  const onBoard = shown?.view === "board";
  const current = onBoard
    ? narrowed.find((item) => isNarrowedTo(filters, item))
    : undefined;
  const row = (item: Module | Label, icon: ReactNode) => (
    <NavigationItem
      icon={icon}
      key={item.id}
      label={item.name}
      onClick={() => {
        narrowTo(
          item.project_id,
          "archived" in item ? { module: item.id } : { labels: [item.id] },
        );
        go("board");
      }}
      selected={item === current}
    />
  );
  return (
    <div className={styles.cardRows} data-board-card="">
      {PAGES.map(({ view, label, icon }) => (
        <NavigationItem
          icon={icon}
          key={view}
          label={label}
          onClick={() => {
            if (view === "board" && hasNarrowing(filters)) clearFilters();
            go(view);
          }}
          selected={shown?.view === view && !current}
          trailing={
            view === "overview" && (waiting || unseen > 0) ? (
              <span className={styles.news}>
                {unseen > 0 ? (
                  <span
                    aria-label={`${unseen} you haven't looked at`}
                    role="img"
                    title={`${unseen} you haven't looked at`}
                  >
                    {unseen}
                  </span>
                ) : null}
                {waiting ? (
                  <span
                    aria-label="An agent needs you"
                    className={styles.attention}
                    role="img"
                    title="An agent needs you"
                  />
                ) : null}
              </span>
            ) : undefined
          }
        />
      ))}
      <Fold id="modules" label="Modules">
        {narrowed.flatMap((item) =>
          "archived" in item ? row(item, <BoxIcon size={16} />) : [],
        )}
      </Fold>
      <Fold id="labels" label="Labels">
        {narrowed.flatMap((item) =>
          "archived" in item
            ? []
            : row(
                item,
                <span className={styles.rowDot}>
                  <LabelDot color={item.color} />
                </span>,
              ),
        )}
      </Fold>
    </div>
  );
}

function Fold({
  children,
  id,
  label,
}: {
  children: readonly ReactNode[];
  id: string;
  label: string;
}) {
  const { folded } = useView().prefs;
  if (children.length === 0) return null;
  const open = !folded.includes(id);
  const Caret = open ? CaretDownIcon : CaretRightIcon;
  return (
    <>
      <button
        aria-expanded={open}
        className={styles.fold}
        onClick={() =>
          setPrefs({
            folded: open
              ? [...folded, id]
              : folded.filter((other) => other !== id),
          })
        }
        type="button"
      >
        {label}
        <Caret size={12} aria-hidden="true" />
      </button>
      {open ? children : null}
    </>
  );
}
