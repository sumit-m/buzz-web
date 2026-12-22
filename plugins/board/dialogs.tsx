/** The board's dialogs: one at a time, over the page. */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { Field } from "../../src/shared/design-system/ui/Field";
import { Input } from "../../src/shared/design-system/ui/Input";
import { Select } from "../../src/shared/design-system/ui/Select";
import { Switch } from "../../src/shared/design-system/ui/Switch";
import { Textarea } from "../../src/shared/design-system/ui/Textarea";
import { messageOf } from "../shared/server-call";
import { type DialogState, usePage } from "./context";
import { BoxIcon, PROJECT_ICONS, type ProjectIcon, TagIcon } from "./icons";
import {
  DuePicker,
  KindChoices,
  LabelChoices,
  LaneChoices,
  ModuleChoices,
  Picker,
  PriorityChoices,
} from "./menus";
import {
  COLORS,
  KIND_LABEL,
  type Label,
  type Lane,
  type LinkKind,
  type Module,
  PRIORITY_LABEL,
  type Project,
  type Task,
} from "./model";
import {
  KindMark,
  KindTile,
  LabelDot,
  PriorityMark,
  StatusIcon,
} from "./parts";
import { ask, attempt, change } from "./store";
import { currentProject, selectTask, useView } from "./view";
import styles from "./Board.module.css";

type Closable = { onClose(): void };

export function BoardDialog({
  dialog,
  onClose,
}: Closable & { dialog: DialogState | null }) {
  const { go, index } = usePage();
  if (!dialog) return null;
  switch (dialog.kind) {
    case "project":
      return <ProjectDialog onClose={onClose} project={dialog.project} />;
    case "delete-project": {
      const { id, name } = dialog.project;
      return (
        <ConfirmDialog
          confirm="Delete"
          description={`Are you sure you want to delete ${name}? All its tasks, lanes, modules and labels will be permanently erased. They can only be restored from a backup if one exists.`}
          onClose={onClose}
          onConfirm={async () => {
            await change("delete_project", { id });
            go({ view: "overview" });
          }}
          title="Delete project?"
        />
      );
    }
    case "task":
      return (
        <TaskDialog lane={dialog.lane} onClose={onClose} task={dialog.task} />
      );
    case "delete-task": {
      const { task } = dialog;
      return (
        <ConfirmDialog
          confirm="Delete"
          description={`Are you sure you want to delete ${index.identifier(task)}, “${task.title}”? Its notes and history are erased with it. Archive it instead to keep them.`}
          onClose={onClose}
          onConfirm={async () => {
            await change("delete_task", { id: task.id });
            selectTask(null);
          }}
          title="Delete task?"
        />
      );
    }
    case "link":
      return <LinkDialog onClose={onClose} task={dialog.task} />;
    case "archived":
      return <ArchivedDialog onClose={onClose} project={dialog.project} />;
    case "rename-lane":
      return <LaneDialog lane={dialog.lane} onClose={onClose} />;
    case "delete-lane":
      return <DeleteLaneDialog lane={dialog.lane} onClose={onClose} />;
    case "module":
      return (
        <ModuleDialog
          module={dialog.module}
          onClose={onClose}
          project={dialog.project}
        />
      );
    case "delete-module": {
      const { id, name } = dialog.module;
      return (
        <ConfirmDialog
          confirm="Delete"
          description={`Are you sure you want to delete ${name}? Its tasks stay, without a module.`}
          onClose={onClose}
          onConfirm={() => change("delete_module", { id })}
          title="Delete module?"
        />
      );
    }
    case "label":
      return (
        <LabelDialog
          label={dialog.label}
          onClose={onClose}
          project={dialog.project}
        />
      );
    case "delete-label": {
      const { id, name } = dialog.label;
      return (
        <ConfirmDialog
          confirm="Delete"
          description={`Are you sure you want to delete ${name}? It comes off every task that has it.`}
          onClose={onClose}
          onConfirm={() => change("delete_label", { id })}
          title="Delete label?"
        />
      );
    }
  }
}

/** Runs a dialog's save, and says in it when that fails. */
function useSave(onClose: () => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const save = async (work: () => Promise<unknown>) => {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      if ((await work()) !== KEEP_OPEN) onClose();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setPending(false);
    }
  };
  return { pending, error, save };
}
const KEEP_OPEN = Symbol("keep open");

function ConfirmDialog({
  children,
  confirm,
  description,
  onClose,
  onConfirm,
  title,
}: Closable & {
  children?: ReactNode;
  confirm: string;
  description: string;
  onConfirm(): Promise<unknown>;
  title: string;
}) {
  const { error, pending, save } = useSave(onClose);
  return (
    <Dialog
      actions={
        <>
          <Button disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            // 0.X's confirmation look (web/app/theme.css).
            data-zerox-confirm=""
            disabled={pending}
            loading={pending}
            onClick={() => void save(onConfirm)}
            variant="prominent"
          >
            {confirm}
          </Button>
        </>
      }
      description={description}
      dismissOnOutsideClick
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      open
      size="compact"
      title={title}
    >
      {children}
      <Problem text={error} />
    </Dialog>
  );
}

const Problem = ({ text }: { text: string | undefined }) =>
  text ? (
    <p className={styles.problem} role="alert">
      {text}
    </p>
  ) : null;

const FORM = "board-form";

function FormDialog({
  action,
  children,
  disabled,
  footer,
  onClose,
  onSave,
  size = "compact",
  title,
}: Closable & {
  action: string;
  children: ReactNode;
  disabled: boolean;
  footer?: ReactNode;
  onSave(): Promise<unknown>;
  size?: "compact" | "medium";
  title: ReactNode;
}) {
  const { error, pending, save } = useSave(onClose);
  return (
    <Dialog
      actions={
        <>
          <Button disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={disabled || pending}
            form={FORM}
            loading={pending}
            type="submit"
            variant="prominent"
          >
            {action}
          </Button>
        </>
      }
      initialFocus={() =>
        document
          .getElementById(FORM)
          ?.querySelector<HTMLElement>("input, textarea") ?? true
      }
      leadingActions={footer}
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      open
      size={size}
      title={title}
    >
      <form
        className={styles.form}
        id={FORM}
        onSubmit={(event) => {
          event.preventDefault();
          if (!disabled) void save(onSave);
        }}
      >
        {children}
        <Problem text={error} />
      </form>
    </Dialog>
  );
}

const KEY_LIMIT = 5;
/** Grey marks an archived project. */
const PROJECT_COLORS = COLORS.filter((color) => color !== "gray");

function ProjectDialog({
  onClose,
  project,
}: Closable & { project: Project | undefined }) {
  const { go } = usePage();
  const [name, setName] = useState(project?.name ?? "");
  const [key, setKey] = useState(project?.key ?? "");
  const [notes, setNotes] = useState(project?.notes ?? "");
  const [icon, setIcon] = useState(project?.icon ?? "folder");
  const [color, setColor] = useState(project?.color ?? "");
  /** The key follows the name until it is typed. */
  const [keyTyped, setKeyTyped] = useState(project !== undefined);
  const wanted = name.trim();
  useEffect(() => {
    if (keyTyped) return;
    if (!wanted) {
      setKey("");
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      ask<string>(
        "suggest_project_key",
        { name: wanted },
        controller.signal,
      ).then(setKey, () => {});
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [wanted, keyTyped]);
  return (
    <FormDialog
      action={project ? "Save" : "Create"}
      disabled={!wanted || (project !== undefined && !key.trim())}
      onClose={onClose}
      onSave={async () => {
        const fields = { name: wanted, key: key.trim(), notes, icon };
        if (project) {
          await change("update_project", { id: project.id, ...fields, color });
          return;
        }
        const made = await change<Project>("create_project", fields);
        go({ view: "board", project: made.id });
      }}
      title={project ? "Edit project" : "New project"}
    >
      <Field label="Name">
        <Input onValueChange={setName} value={name} />
      </Field>
      <Field description="Starts each task's ID, like WEB-12." label="Key">
        <Input
          maxLength={KEY_LIMIT}
          onValueChange={(value) => {
            setKeyTyped(value !== "");
            setKey(value.toUpperCase());
          }}
          value={key}
        />
      </Field>
      {project ? (
        <>
          <Field label="Description" optional>
            <Textarea
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              value={notes}
            />
          </Field>
          <fieldset className={styles.icons}>
            <legend>Icon</legend>
            {(Object.keys(PROJECT_ICONS) as ProjectIcon[]).map((option) => {
              const Icon = PROJECT_ICONS[option];
              return (
                <button
                  aria-label={option}
                  aria-pressed={icon === option}
                  key={option}
                  onClick={() => setIcon(option)}
                  title={option}
                  type="button"
                >
                  <Icon size={18} />
                </button>
              );
            })}
          </fieldset>
          <Swatches colors={PROJECT_COLORS} onChange={setColor} value={color} />
        </>
      ) : null}
    </FormDialog>
  );
}

/** New task, or one opened larger from its panel. */
function TaskDialog({
  lane: startLane,
  onClose,
  task,
}: Closable & { lane: Lane | undefined; task: Task | undefined }) {
  const { board, index, today } = usePage();
  const { filters, prefs } = useView();
  const project = task ? index.project(task) : currentProject(board, prefs);
  const inProject = <T extends { project_id: string }>(items: readonly T[]) =>
    items.filter((item) => item.project_id === project?.id);
  const lanes = inProject(board.lanes);
  const modules = inProject(board.modules).filter(
    ({ archived, id }) => !archived || id === task?.module_id,
  );
  const labels = inProject(board.labels);
  const [title, setTitle] = useState(task?.title ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [opened] = useState(notes);
  const [laneId, setLaneId] = useState(
    () =>
      task?.lane_id ??
      startLane?.id ??
      lanes.find(({ status }) => status === "todo")?.id ??
      lanes[0]?.id ??
      "",
  );
  const [kind, setKind] = useState(task?.kind ?? "task");
  const [priority, setPriority] = useState(task?.priority ?? "none");
  const [labelIds, setLabelIds] = useState<readonly string[]>(
    task?.label_ids ?? filters.labels,
  );
  const [due, setDue] = useState(task?.due_date ?? null);
  const [moduleId, setModuleId] = useState(
    task ? task.module_id : filters.module,
  );
  const [more, setMore] = useState(false);
  const titleField = useRef<HTMLInputElement>(null);
  const lane = lanes.find(({ id }) => id === laneId);
  const chosen = labels.filter(({ id }) => labelIds.includes(id));
  const save = async () => {
    const changes = {
      notes,
      kind,
      priority,
      label_ids: labelIds,
      due_date: due,
      module_id: moduleId,
    };
    if (task) {
      await change("update_task", {
        id: task.id,
        changes: { ...changes, title: title.trim(), notes_before: opened },
      });
      if (laneId !== task.lane_id)
        await change("move_task", { id: task.id, lane_id: laneId });
      return undefined;
    }
    await change("create_task", {
      lane_id: laneId,
      title: title.trim(),
      changes,
    });
    if (!more) return undefined;
    setTitle("");
    setNotes("");
    titleField.current?.focus();
    return KEEP_OPEN;
  };
  return (
    <FormDialog
      action={task ? "Save" : "Create"}
      disabled={!title.trim() || !lane}
      footer={
        task ? undefined : (
          <Switch
            checked={more}
            label="Create more"
            onCheckedChange={setMore}
          />
        )
      }
      onClose={onClose}
      onSave={save}
      size="medium"
      title={task ? index.identifier(task) : "New task"}
    >
      <Input
        appearance="heading"
        aria-label="Title"
        onValueChange={setTitle}
        placeholder="Title"
        ref={titleField}
        value={title}
      />
      <Textarea
        aria-label="Notes"
        onChange={(event) => setNotes(event.target.value)}
        placeholder="Add notes…"
        rows={8}
        value={notes}
      />
      <div className={styles.pickers}>
        <Picker
          current={
            lane ? (
              <>
                <StatusIcon status={lane.status} /> {lane.name}
              </>
            ) : (
              "Status"
            )
          }
          label="Status"
        >
          <LaneChoices
            lanes={lanes}
            onChange={({ id }) => setLaneId(id)}
            value={laneId}
          />
        </Picker>
        <Picker
          current={
            <>
              <KindMark kind={kind} /> {KIND_LABEL[kind]}
            </>
          }
          label="Type"
        >
          <KindChoices onChange={setKind} value={kind} />
        </Picker>
        <Picker
          current={
            <>
              <PriorityMark priority={priority} />{" "}
              {priority === "none" ? "Priority" : PRIORITY_LABEL[priority]}
            </>
          }
          label="Priority"
        >
          <PriorityChoices onChange={setPriority} value={priority} />
        </Picker>
        <Picker
          current={
            <>
              {chosen[0] ? (
                <LabelDot color={chosen[0].color} />
              ) : (
                <TagIcon size={16} />
              )}{" "}
              {chosen.length > 1
                ? `${chosen.length} labels`
                : (chosen[0]?.name ?? "Labels")}
            </>
          }
          label="Labels"
        >
          <LabelChoices
            labels={labels}
            onChange={setLabelIds}
            value={labelIds}
          />
        </Picker>
        <DuePicker
          empty="Due date"
          onChange={setDue}
          today={today}
          value={due}
        />
        {modules.length ? (
          <Picker
            current={
              <>
                <BoxIcon size={16} />{" "}
                {modules.find(({ id }) => id === moduleId)?.name ?? "Module"}
              </>
            }
            label="Module"
          >
            <ModuleChoices
              modules={modules}
              onChange={setModuleId}
              value={moduleId}
            />
          </Picker>
        ) : null}
      </div>
    </FormDialog>
  );
}

const LINKS = {
  evidence: "Link to a result",
  blocks: "Blocks",
  blockedBy: "Blocked by",
  relates: "Relates to",
} as const;
type LinkChoice = keyof typeof LINKS;
const MATCHES = 8;

function LinkDialog({ onClose, task }: Closable & { task: Task }) {
  const { board, index } = usePage();
  const [choice, setChoice] = useState<LinkChoice>("evidence");
  const [address, setAddress] = useState("");
  const [query, setQuery] = useState("");
  const [other, setOther] = useState<Task>();
  const wanted = query.trim().toLowerCase();
  const candidates = board.tasks
    .filter(
      (candidate) =>
        candidate.id !== task.id &&
        (candidate.title.toLowerCase().includes(wanted) ||
          index.identifier(candidate).toLowerCase().includes(wanted)),
    )
    .slice(0, MATCHES);
  const toResult = choice === "evidence";
  const save = () => {
    const kind: LinkKind = choice === "blockedBy" ? "blocks" : choice;
    if (toResult)
      return change("create_item_link", {
        source_item: task.id,
        kind,
        target_ref: address.trim(),
      });
    const [source, target] =
      choice === "blockedBy" ? [other, task] : [task, other];
    return change("create_item_link", {
      source_item: source?.id,
      kind,
      target_item: target?.id,
    });
  };
  return (
    <FormDialog
      action="Add"
      disabled={toResult ? !address.trim() : !other}
      onClose={onClose}
      onSave={save}
      title={`Add link to ${index.identifier(task)}`}
    >
      <Select
        groups={[
          {
            label: "Kind",
            options: (Object.keys(LINKS) as LinkChoice[]).map((value) => ({
              value,
              label: LINKS[value],
            })),
          },
        ]}
        label="Kind"
        onValueChange={(value) => setChoice(value as LinkChoice)}
        value={choice}
        variant="field"
      />
      {toResult ? (
        <Field
          description="A Buzz link to a message, commit, review, Folder or file, or a web address."
          label="Address"
        >
          <Input
            onValueChange={setAddress}
            placeholder="buzz://… or https://…"
            value={address}
          />
        </Field>
      ) : (
        <>
          <Field label="Task">
            <Input
              onValueChange={(value) => {
                setQuery(value);
                setOther(undefined);
              }}
              placeholder="Search by ID or title"
              value={query}
            />
          </Field>
          <div className={styles.rows}>
            {candidates.map((candidate) => (
              <button
                aria-pressed={candidate === other}
                className={styles.row}
                data-compact=""
                data-selected={candidate === other || undefined}
                key={candidate.id}
                onClick={() => setOther(candidate)}
                type="button"
              >
                <KindTile kind={candidate.kind} />
                <span className={styles.rowId}>
                  {index.identifier(candidate)}
                </span>
                <span className={styles.rowTitle}>{candidate.title}</span>
              </button>
            ))}
            {candidates.length === 0 ? (
              <p className={styles.quiet}>No matching tasks</p>
            ) : null}
          </div>
        </>
      )}
    </FormDialog>
  );
}

function ArchivedDialog({ onClose, project }: Closable & { project: Project }) {
  const { board, index } = usePage();
  const [tasks, setTasks] = useState<readonly Task[]>();
  const [error, setError] = useState<string>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: a changed board may have other archived tasks
  useEffect(() => {
    const controller = new AbortController();
    ask<Task[]>("archived_tasks", { project_id: project.id }, controller.signal)
      .then(setTasks)
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(messageOf(failure));
      });
    return () => controller.abort();
  }, [project.id, board]);
  return (
    <Dialog
      dismissOnOutsideClick
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
      title="Archived tasks"
    >
      <Problem text={error} />
      {tasks?.length === 0 ? (
        <p className={styles.quiet}>Nothing archived.</p>
      ) : null}
      {tasks?.map((task) => (
        <div className={styles.archivedRow} key={task.id}>
          <KindTile kind={task.kind} />
          <span className={styles.rowId}>{index.identifier(task)}</span>
          <span className={styles.rowTitle}>{task.title}</span>
          <Button
            onClick={() => void attempt("restore_task", { id: task.id })}
            shape="control"
            size="xs"
          >
            Restore
          </Button>
        </div>
      ))}
    </Dialog>
  );
}

function LaneDialog({ lane, onClose }: Closable & { lane: Lane }) {
  const [name, setName] = useState(lane.name);
  return (
    <FormDialog
      action="Save"
      disabled={!name.trim()}
      onClose={onClose}
      onSave={() => change("rename_lane", { id: lane.id, name: name.trim() })}
      title="Rename lane"
    >
      <Field label="Name">
        <Input onValueChange={setName} value={name} />
      </Field>
    </FormDialog>
  );
}

function DeleteLaneDialog({ lane, onClose }: Closable & { lane: Lane }) {
  const { board } = usePage();
  const others = board.lanes.filter(
    ({ id, project_id }) => project_id === lane.project_id && id !== lane.id,
  );
  const [to, setTo] = useState(
    () =>
      (others.find(({ status }) => status === lane.status) ?? others[0])?.id ??
      "",
  );
  return (
    <ConfirmDialog
      confirm="Delete"
      description={`Are you sure you want to delete ${lane.name}? Its tasks move to another lane.`}
      onClose={onClose}
      onConfirm={() =>
        change("delete_lane", { id: lane.id, move_tasks_to: to })
      }
      title="Delete lane?"
    >
      <Select
        groups={[
          {
            label: "Lanes",
            options: others.map(({ id, name }) => ({ value: id, label: name })),
          },
        ]}
        label="Move its tasks to"
        onValueChange={setTo}
        value={to}
        variant="field"
      />
    </ConfirmDialog>
  );
}

function ModuleDialog({
  module,
  onClose,
  project,
}: Closable & { module: Module | undefined; project: Project }) {
  const [name, setName] = useState(module?.name ?? "");
  const [description, setDescription] = useState(module?.description ?? "");
  return (
    <FormDialog
      action={module ? "Save" : "Create"}
      disabled={!name.trim()}
      onClose={onClose}
      onSave={() =>
        change(module ? "update_module" : "create_module", {
          ...(module ? { id: module.id } : {}),
          project_id: project.id,
          name: name.trim(),
          description,
        })
      }
      title={module ? "Edit module" : "New module"}
    >
      <Field label="Name">
        <Input onValueChange={setName} value={name} />
      </Field>
      <Field label="Description" optional>
        <Textarea
          onChange={(event) => setDescription(event.target.value)}
          placeholder="What this module delivers"
          rows={3}
          value={description}
        />
      </Field>
    </FormDialog>
  );
}

function Swatches({
  colors,
  onChange,
  value,
}: {
  colors: readonly string[];
  onChange(color: string): void;
  value: string;
}) {
  return (
    <fieldset className={styles.swatches}>
      <legend>Color</legend>
      {colors.map((option) => (
        <button
          aria-label={option}
          aria-pressed={value === option}
          data-color={option}
          key={option}
          onClick={() => onChange(option)}
          title={option}
          type="button"
        />
      ))}
    </fieldset>
  );
}

function LabelDialog({
  label,
  onClose,
  project,
}: Closable & { label: Label | undefined; project: Project }) {
  const { board } = usePage();
  const [name, setName] = useState(label?.name ?? "");
  const [color, setColor] = useState<string>(() => {
    if (label) return label.color;
    const used = board.labels
      .filter(({ project_id }) => project_id === project.id)
      .map((other) => other.color);
    // Grey is offered, not suggested.
    return (
      COLORS.find((option) => option !== "gray" && !used.includes(option)) ??
      COLORS[0]
    );
  });
  return (
    <FormDialog
      action={label ? "Save" : "Create"}
      disabled={!name.trim()}
      onClose={onClose}
      onSave={() =>
        change(label ? "update_label" : "create_label", {
          ...(label ? { id: label.id } : {}),
          project_id: project.id,
          name: name.trim(),
          color,
        })
      }
      title={label ? "Edit label" : "New label"}
    >
      <Field label="Name">
        <Input onValueChange={setName} value={name} />
      </Field>
      <Swatches colors={COLORS} onChange={setColor} value={color} />
    </FormDialog>
  );
}
