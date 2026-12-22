/** A project's labels, each with how far its tasks are. */
import { EmptyState } from "../../src/shared/design-system/ui/EmptyState";
import { usePage } from "./context";
import { NewButton, ProjectHeader } from "./Header";
import { TagIcon } from "./icons";
import { LaterItem } from "./menus";
import { CollectionCard } from "./Modules";
import type { Project } from "./model";
import { LabelDot } from "./parts";
import styles from "./Board.module.css";

export function LabelsPage({ project }: { project: Project }) {
  const { ask, board } = usePage();
  const labels = board.labels.filter(
    ({ project_id }) => project_id === project.id,
  );
  return (
    <>
      <ProjectHeader count={labels.length} project={project} view="labels">
        <span className={styles.tools}>
          <NewButton
            onClick={() => ask({ kind: "label", project })}
            what="label"
          />
        </span>
      </ProjectHeader>
      <div className={styles.collections}>
        {labels.length === 0 ? (
          <EmptyState
            description="Labels sort work across modules, like Bug, Design or Docs."
            frame="none"
            icon={<TagIcon size={24} />}
            title="No labels yet"
          />
        ) : null}
        <div className={styles.collectionGrid}>
          {labels.map((label) => (
            <CollectionCard
              icon={<LabelDot color={label.color} />}
              key={label.id}
              menu={
                <>
                  <LaterItem
                    onChoose={() => ask({ kind: "label", project, label })}
                  >
                    Edit…
                  </LaterItem>
                  <LaterItem
                    onChoose={() => ask({ kind: "delete-label", label })}
                    tone="danger"
                  >
                    Delete…
                  </LaterItem>
                </>
              }
              name={label.name}
              narrowed={{ labels: [label.id] }}
              project={project}
              tasks={board.tasks.filter(({ label_ids }) =>
                label_ids.includes(label.id),
              )}
            />
          ))}
        </div>
      </div>
    </>
  );
}
