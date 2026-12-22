/** A project's modules, each with how far it is. */
import { type ReactNode, useState } from "react";
import {
  CaretDownIcon,
  CaretRightIcon,
  DotsThreeIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { EmptyState } from "../../src/shared/design-system/ui/EmptyState";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import {
  MenuItem,
  MenuRoot,
  MenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import { usePage } from "./context";
import { BoxIcon } from "./icons";
import { ActionPopup, LaterItem } from "./menus";
import {
  type Filters,
  type Module,
  type Project,
  progress,
  type Task,
} from "./model";
import { ProgressBar } from "./parts";
import { attempt } from "./store";
import { narrowTo } from "./view";
import styles from "./Board.module.css";

export function CollectionBar({
  action,
  count,
  icon,
  onAction,
  title,
}: {
  action: string;
  count: number;
  icon: ReactNode;
  onAction(): void;
  title: string;
}) {
  return (
    <div className={styles.toolbar}>
      {icon}
      <h2 className={styles.toolbarTitle}>{title}</h2>
      <span className={styles.total}>{count}</span>
      <span className={styles.spacer} />
      <span className={styles.accent}>
        <Button
          onClick={onAction}
          shape="control"
          size="sm"
          variant="prominent"
        >
          {action}
        </Button>
      </span>
    </div>
  );
}

/** A module or label as a card: its progress, and its work items a click
 * away. */
export function CollectionCard({
  children,
  icon,
  menu,
  name,
  narrowed,
  project,
  tasks,
}: {
  children?: ReactNode;
  icon: ReactNode;
  menu: ReactNode;
  name: string;
  narrowed: Partial<Filters>;
  project: Project;
  tasks: readonly Task[];
}) {
  const { go } = usePage();
  const { done, fraction, percent, total } = progress(tasks);
  return (
    <article className={styles.collection}>
      <header>
        {icon}
        <h3 className={styles.truncate}>{name}</h3>
        <MenuRoot>
          <MenuTrigger
            render={
              <IconButton
                aria-label={`Options for ${name}`}
                icon={<DotsThreeIcon size={16} />}
                size="xs"
                title="More"
              />
            }
          />
          <ActionPopup label={`Options for ${name}`}>{menu}</ActionPopup>
        </MenuRoot>
      </header>
      {children}
      <ProgressBar fraction={fraction} label={`${name}: done`} />
      <p className={styles.progressLine}>
        {done} of {total} done <span>{percent}</span>
      </p>
      <span className={styles.collectionOpen}>
        <Button
          onClick={() => {
            narrowTo(project.id, narrowed);
            go({ view: "board", project: project.id });
          }}
          shape="control"
          size="xs"
        >
          View work items
        </Button>
      </span>
    </article>
  );
}

export function ModulesPage({ project }: { project: Project }) {
  const { ask, board } = usePage();
  const [archivedShown, setArchivedShown] = useState(false);
  const modules = board.modules.filter(
    ({ project_id }) => project_id === project.id,
  );
  const active = modules.filter(({ archived }) => !archived);
  const archived = modules.filter((module) => module.archived);
  const create = () => ask({ kind: "module", project });
  const card = (module: Module) => (
    <CollectionCard
      icon={<BoxIcon className={styles.moduleIcon} size={18} />}
      key={module.id}
      menu={
        <>
          <LaterItem onChoose={() => ask({ kind: "module", project, module })}>
            Edit…
          </LaterItem>
          <MenuItem
            onClick={() =>
              void attempt("set_module_archived", {
                id: module.id,
                archived: !module.archived,
              })
            }
          >
            {module.archived ? "Unarchive" : "Archive"}
          </MenuItem>
          <LaterItem
            onChoose={() => ask({ kind: "delete-module", module })}
            tone="danger"
          >
            Delete…
          </LaterItem>
        </>
      }
      name={module.name}
      narrowed={{ module: module.id }}
      project={project}
      tasks={board.tasks.filter(({ module_id }) => module_id === module.id)}
    >
      <p className={styles.description}>
        {module.description || "No description."}
      </p>
    </CollectionCard>
  );
  const Caret = archivedShown ? CaretDownIcon : CaretRightIcon;
  return (
    <>
      <CollectionBar
        action="New module"
        count={active.length}
        icon={<BoxIcon size={18} />}
        onAction={create}
        title="Modules"
      />
      <div className={styles.collections}>
        {modules.length === 0 ? (
          <EmptyState
            description="A module groups related work, like an epic or a feature, so you can see how far it is."
            frame="none"
            icon={<BoxIcon size={24} />}
            title="No modules yet"
          />
        ) : null}
        <div className={styles.collectionGrid}>{active.map(card)}</div>
        {archived.length > 0 ? (
          <>
            <button
              aria-expanded={archivedShown}
              className={styles.fold}
              onClick={() => setArchivedShown(!archivedShown)}
              type="button"
            >
              Archived <Caret size={12} />
            </button>
            {archivedShown ? (
              <div className={styles.collectionGrid}>{archived.map(card)}</div>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}
