/** The open task: Details edits it, History lists every change. Choices save
 * at once; the title and notes when typing pauses, on Enter in the title and
 * on leaving the field. */
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Body } from "../../src/bundled/repos/RepoPage";
import {
  ProfileMention,
  useReferenceDirectory,
} from "../../src/features/messages/ReferenceText";
import { profileTarget } from "../../src/features/profiles/target";
import {
  buzzLinkTarget,
  isBuzzLink,
} from "../../src/features/navigation/buzz-links";
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  ArrowsOutIcon,
  CalendarIcon,
  ChatCircleIcon,
  CircleDashedIcon,
  DotsThreeIcon,
  LinkIcon,
  NoteIcon,
  PlusIcon,
  RobotIcon,
  SquaresFourIcon,
  TextAaIcon,
  XIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import {
  MenuRoot,
  MenuSection,
  MenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import { showHostToast } from "../../src/shared/design-system/ui/Toast";
import { FilesLink } from "../files/FilesLink";
import { messageOf } from "../shared/server-call";
import { resume } from "./agents";
import { usePage } from "./context";
import { BoxIcon, PriorityBars, TagIcon } from "./icons";
import {
  ActionPopup,
  DuePicker,
  editTask,
  KindChoices,
  LabelChoices,
  LaneChoices,
  LaterItem,
  ModuleChoices,
  moveToLane,
  Picker,
  PriorityChoices,
  RELEASE_HINT,
  releaseTask,
  TaskMenuItems,
} from "./menus";
import {
  type Attention,
  holds,
  type ItemLink,
  isUnseen,
  KIND_LABEL,
  PRIORITY_LABEL,
  type Task,
  type TaskChange,
  type TaskEdit,
  type Work,
  withSeen,
  withTask,
} from "./model";
import {
  KindMark,
  LabelChip,
  PriorityMark,
  StatusIcon,
  waitingFor,
} from "./parts";
import { ask as askBoard, attempt, change } from "./store";
import { selectTask } from "./view";
import styles from "./Board.module.css";

const TYPING_PAUSE_MS = 2_000;

export function TaskPanel({ task }: { task: Task }) {
  const [tab, setTab] = useState<"details" | "history">("details");
  const { agents, ask, board } = usePage();
  const unseen = isUnseen(task, board.work, agents);
  useEffect(() => {
    if (!unseen) return;
    change("mark_seen", { id: task.id }, (shown) =>
      withSeen(shown, task.id),
    ).catch(() => {});
  }, [task.id, unseen]);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape from any control inside closes the panel
    <div
      className={styles.panel}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) selectTask(null);
      }}
    >
      <header className={styles.panelHead}>
        <span className={styles.tabs}>
          {(["details", "history"] as const).map((name) => (
            <button
              aria-pressed={tab === name}
              key={name}
              onClick={() => setTab(name)}
              type="button"
            >
              {name === "details" ? "Details" : "History"}
            </button>
          ))}
        </span>
        <span className={styles.spacer} />
        <IconButton
          aria-label="Open larger"
          icon={<ArrowsOutIcon size={16} />}
          onClick={() => ask({ kind: "task", task })}
          title="Open larger"
        />
        <MenuRoot>
          <MenuTrigger
            render={
              <IconButton
                aria-label="Task actions"
                icon={<DotsThreeIcon size={16} />}
                title="More"
              />
            }
          />
          <ActionPopup label="Task actions">
            <TaskMenuItems task={task} />
          </ActionPopup>
        </MenuRoot>
        <IconButton
          aria-label="Close"
          icon={<XIcon size={16} />}
          onClick={() => selectTask(null)}
          title="Close"
        />
      </header>
      <div className={styles.panelBody}>
        {tab === "details" ? <Details task={task} /> : <History task={task} />}
      </div>
    </div>
  );
}

/** A text field's typing until it is saved. What someone else saves meanwhile
 * shows only while nothing is being typed. */
function useDraft(task: Task, field: "title" | "notes") {
  const saved = task[field];
  const [draft, setDraft] = useState<string | null>(null);
  /** The text last saved from here, or shown when this typing began. */
  const over = useRef(saved);
  const latest = useRef({ draft, saved, task });
  latest.current = { draft, saved, task };
  const flush = useCallback(async () => {
    const now = latest.current;
    if (now.draft === null) return;
    const text = field === "title" ? now.draft.trim() : now.draft;
    if (text === now.saved || (field === "title" && !text)) {
      setDraft(null);
      return;
    }
    const changes = { [field]: text };
    const before = over.current;
    const edit: TaskEdit =
      field === "notes" ? { ...changes, notes_before: before } : changes;
    // Typing goes on while this is saved, over what is being saved.
    over.current = text;
    try {
      await change("update_task", { id: now.task.id, changes: edit }, (board) =>
        withTask(board, now.task.id, changes),
      );
      setDraft((typed) => (typed === now.draft ? null : typed));
    } catch (error) {
      if (over.current === text) over.current = before;
      showHostToast(messageOf(error), "error");
    }
  }, [field]);
  useEffect(() => {
    if (draft === null) return;
    const timer = setTimeout(() => void flush(), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [draft, flush]);
  useEffect(() => () => void flush(), [flush]);
  const set = (text: string) => {
    if (draft === null) over.current = saved;
    setDraft(text);
  };
  return { value: draft ?? saved, set, flush };
}

/** A textarea as tall as its text. */
export function GrowingText({
  label,
  ...props
}: Omit<React.ComponentProps<"textarea">, "ref"> & { label: string }) {
  const field = useRef<HTMLTextAreaElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: its height follows its text
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [props.value]);
  return <textarea {...props} aria-label={label} ref={field} rows={1} />;
}

function Property({
  children,
  icon,
  label,
}: {
  children: ReactNode;
  icon: ReactNode;
  label: string;
}) {
  return (
    <div className={styles.property}>
      <span className={styles.propertyName}>
        {icon} {label}
      </span>
      <span className={styles.propertyValue}>{children}</span>
    </div>
  );
}

function Details({ task }: { task: Task }) {
  const { ask, board, go, index, today } = usePage();
  const title = useDraft(task, "title");
  const attention = index.attention(task);
  const work = index.work(task);
  const inProject = <T extends { project_id: string }>(items: readonly T[]) =>
    items.filter((item) => item.project_id === task.project_id);
  const lanes = inProject(board.lanes);
  const lane = lanes.find(({ id }) => id === task.lane_id);
  const labels = inProject(board.labels);
  const modules = inProject(board.modules).filter(
    ({ archived, id }) => !archived || id === task.module_id,
  );
  const links = board.links.filter(
    ({ source_item, target_item }) =>
      source_item === task.id || target_item === task.id,
  );
  return (
    <>
      <p className={styles.breadcrumb}>
        {index.project(task)?.name} › {index.identifier(task)}
      </p>
      <GrowingText
        className={styles.panelTitle}
        label="Title"
        onBlur={() => void title.flush()}
        onChange={(event) => title.set(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.currentTarget.blur();
        }}
        value={title.value}
      />
      {attention ? (
        <section className={styles.panelWaiting}>
          <h3>{waitingFor(attention)}</h3>
          {attention.reason ? <p>{attention.reason}</p> : null}
          <AgentActions attention={attention} task={task} />
        </section>
      ) : null}
      {work && !attention ? (
        <Property icon={<RobotIcon size={16} />} label="Agent">
          <AgentPill agent={work.agent} name={index.agent(task)} />
          {holds(task) && work.helper ? (
            <>
              <span className={styles.quiet}>waiting on</span>
              <HelperPill name={work.helper} />
            </>
          ) : null}
          <ConversationButton work={work} />
        </Property>
      ) : null}
      <Property icon={<CircleDashedIcon size={16} />} label="Status">
        <Picker
          current={
            <>
              <StatusIcon status={task.status} /> {lane?.name}
            </>
          }
          label="Status"
        >
          <LaneChoices
            lanes={lanes}
            onChange={(next) => void moveToLane(task, next)}
            value={task.lane_id}
          />
        </Picker>
      </Property>
      <Property icon={<SquaresFourIcon size={16} />} label="Type">
        <Picker
          current={
            <>
              <KindMark kind={task.kind} /> {KIND_LABEL[task.kind]}
            </>
          }
          label="Type"
        >
          <KindChoices
            onChange={(kind) => void editTask(task, { kind })}
            value={task.kind}
          />
        </Picker>
      </Property>
      <Property icon={<PriorityBars priority="high" />} label="Priority">
        <Picker
          current={
            <>
              <PriorityMark priority={task.priority} />{" "}
              {PRIORITY_LABEL[task.priority]}
            </>
          }
          label="Priority"
        >
          <PriorityChoices
            onChange={(priority) => void editTask(task, { priority })}
            value={task.priority}
          />
        </Picker>
      </Property>
      <Property icon={<TagIcon size={16} />} label="Labels">
        {index.labels(task).map((label) => (
          <LabelChip key={label.id} label={label} />
        ))}
        <MenuRoot>
          <MenuTrigger
            render={
              <IconButton
                aria-label="Add or remove labels"
                icon={<PlusIcon size={16} />}
                size="xs"
                title="Add or remove labels"
                variant="inset"
              />
            }
          />
          <ActionPopup label="Labels">
            <LabelChoices
              labels={labels}
              onChange={(label_ids) => void editTask(task, { label_ids })}
              value={task.label_ids}
            />
            <MenuSection>
              <LaterItem
                onChoose={() =>
                  go({ view: "labels", project: task.project_id })
                }
              >
                Manage labels
              </LaterItem>
            </MenuSection>
          </ActionPopup>
        </MenuRoot>
      </Property>
      <Property icon={<CalendarIcon size={16} />} label="Due date">
        <DuePicker
          onChange={(due_date) => void editTask(task, { due_date })}
          today={today}
          value={task.due_date}
        />
      </Property>
      <Property icon={<BoxIcon size={16} />} label="Module">
        <Picker current={index.module(task)?.name ?? "None"} label="Module">
          <ModuleChoices
            modules={modules}
            onChange={(module_id) => void editTask(task, { module_id })}
            value={task.module_id}
          />
        </Picker>
      </Property>
      <section className={styles.panelSection}>
        <header>
          <h3>Links</h3>
          <IconButton
            aria-label="Add link"
            icon={<PlusIcon size={16} />}
            onClick={() => ask({ kind: "link", task })}
            size="xs"
            title="Add link"
          />
        </header>
        {links.map((link) => (
          <LinkRow key={link.id} link={link} task={task} />
        ))}
      </section>
      <Notes task={task} />
      <p className={styles.created}>Created {timestamp(task.created_at)}</p>
    </>
  );
}

/** An agent as a message's mention shows it. */
function AgentPill({ agent, name }: { agent: string; name: string }) {
  const { session } = usePage();
  const { agents, profiles } = useReferenceDirectory(session);
  return (
    <span className={styles.agentPill}>
      <ProfileMention
        agents={agents}
        media={session?.media}
        profiles={profiles}
        resolveName={() => name}
        target={profileTarget(agent) ?? agent}
        text={`@${name}`}
        viewer={session?.viewer}
      />
    </span>
  );
}

/** The agent another one waits on, which is known only by the name it gave. */
function HelperPill({ name: given }: { name: string }) {
  const { session } = usePage();
  const { agents, profiles } = useReferenceDirectory(session);
  const name = given.replace(/^@/, "");
  const called = (other: string | undefined) =>
    other?.toLowerCase() === name.toLowerCase();
  const agent =
    agents.find((known) => called(known.name))?.pubkey ??
    [...profiles].find(
      ([, profile]) => profile.isAgent && called(profile.name),
    )?.[0];
  return <AgentPill agent={agent ?? ""} name={name} />;
}

/** Opens the message that asked the agent. */
function ConversationButton({
  size = "sm",
  work,
}: {
  size?: "xs" | "sm";
  work: Work;
}) {
  const { open, scope } = usePage();
  if (!scope) return null;
  return (
    <Button
      onClick={() =>
        void open({
          version: 1,
          kind: "conversation",
          scope,
          channelId: work.channel,
          messageId: work.message,
          ...(work.thread ? { threadRootId: work.thread } : {}),
          messageLink: true,
        })
      }
      shape="control"
      size={size}
    >
      <span className={styles.pickerValue}>
        {size === "sm" ? <ChatCircleIcon size={16} /> : null} Conversation
      </span>
    </Button>
  );
}

/** What the viewer can do about an agent that needs them. */
function AgentActions({
  attention,
  task,
}: {
  attention: Attention;
  task: Task;
}) {
  const { index } = usePage();
  const work = index.work(task);
  const goOn = (stopped: Work) => {
    try {
      resume(task, stopped, index.identifier(task));
      showHostToast(`Asked ${index.agent(task)} to continue`, "success");
    } catch (error) {
      showHostToast(messageOf(error), "error");
    }
  };
  return (
    <div className={styles.panelWaitingActions}>
      {work && attention.kind === "interrupted" ? (
        <Button onClick={() => goOn(work)} shape="control" size="xs">
          Resume
        </Button>
      ) : null}
      {work ? <ConversationButton size="xs" work={work} /> : null}
      <Button
        onClick={() => void releaseTask(task)}
        shape="control"
        size="xs"
        title={RELEASE_HINT}
      >
        Release
      </Button>
    </div>
  );
}

const timestamp = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

const LINK_LABEL = {
  blocks: ["Blocks", "Blocked by"],
  relates: ["Relates to", "Relates to"],
  evidence: ["Link", "Link"],
} as const;

/** An address the page can open: a Buzz link or a web page. */
const isWebLink = (address: string) => /^https?:\/\//i.test(address);

function LinkRow({ link, task }: { link: ItemLink; task: Task }) {
  const { board, index, open, openTask, scope } = usePage();
  const outgoing = link.source_item === task.id;
  const other = board.tasks.find(
    ({ id }) => id === (outgoing ? link.target_item : link.source_item),
  );
  const address = link.target_ref ?? "";
  const target =
    isBuzzLink(address) && scope ? buzzLinkTarget(address, scope) : null;
  const content = (
    <>
      <span className={styles.linkKind}>
        {LINK_LABEL[link.kind][outgoing ? 0 : 1]}
      </span>
      <span className={styles.linkText}>
        {link.kind !== "evidence" ? (
          other ? (
            `${index.identifier(other)} · ${other.title}`
          ) : (
            "An archived task"
          )
        ) : target ? (
          <FilesLink url={address} />
        ) : (
          address
        )}
      </span>
    </>
  );
  return (
    <div className={styles.linkRow}>
      {link.kind === "evidence" && isWebLink(address) && !target ? (
        <a href={address} rel="noreferrer" target="_blank">
          {content}
        </a>
      ) : (
        <button
          disabled={!other && !target}
          onClick={() => {
            if (other) openTask(other);
            else if (target) void open(target);
          }}
          type="button"
        >
          {content}
        </button>
      )}
      <IconButton
        aria-label="Remove link"
        icon={<XIcon size={14} />}
        onClick={() =>
          void attempt("delete_item_link", { id: link.id }, (shown) => ({
            ...shown,
            links: shown.links.filter(({ id }) => id !== link.id),
          }))
        }
        size="xs"
        title="Remove link"
      />
    </div>
  );
}

/** The notes as Markdown; a click on them edits the text. */
function Notes({ task }: { task: Task }) {
  const { open, scope } = usePage();
  const [editing, setEditing] = useState(false);
  const notes = useDraft(task, "notes");
  return (
    <section className={styles.panelSection}>
      <header>
        <h3>Notes</h3>
      </header>
      {editing ? (
        <GrowingText
          autoFocus
          className={styles.notesField}
          label="Notes"
          onBlur={() => {
            setEditing(false);
            void notes.flush();
          }}
          onChange={(event) => notes.set(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.currentTarget.blur();
          }}
          placeholder="Add notes…"
          value={notes.value}
        />
      ) : (
        // biome-ignore lint/a11y/useSemanticElements: the notes hold links, which a button can't
        <div
          aria-label="Edit notes"
          className={styles.notes}
          onClick={(event) => {
            if (!(event.target as Element).closest("a, button"))
              setEditing(true);
          }}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget || event.key !== "Enter")
              return;
            event.preventDefault();
            setEditing(true);
          }}
          role="button"
          tabIndex={0}
        >
          {notes.value.trim() && scope ? (
            <Body open={open} scope={scope} text={notes.value} />
          ) : (
            <span className={styles.quiet}>{notes.value || "Add notes…"}</span>
          )}
        </div>
      )}
    </section>
  );
}

const FIELD_ICON: Record<string, ReactNode> = {
  agent: <RobotIcon size={16} />,
  created: <PlusIcon size={16} />,
  title: <TextAaIcon size={16} />,
  notes: <NoteIcon size={16} />,
  status: <CircleDashedIcon size={16} />,
  type: <SquaresFourIcon size={16} />,
  priority: <PriorityBars priority="high" />,
  "due date": <CalendarIcon size={16} />,
  module: <BoxIcon size={16} />,
  labels: <TagIcon size={16} />,
  links: <LinkIcon size={16} />,
  archived: <ArchiveIcon size={16} />,
  restored: <ArrowCounterClockwiseIcon size={16} />,
};

function History({ task }: { task: Task }) {
  const [changes, setChanges] = useState<readonly TaskChange[]>();
  const [error, setError] = useState<string>();
  // `task` is a new object whenever the board was read again.
  useEffect(() => {
    const controller = new AbortController();
    askBoard<TaskChange[]>("task_history", { id: task.id }, controller.signal)
      .then((found) => {
        setChanges(found);
        setError(undefined);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(messageOf(failure));
      });
    return () => controller.abort();
  }, [task]);
  if (error)
    return (
      <p className={styles.note} role="alert">
        {error}
      </p>
    );
  // Newest first: a field's first entry is what it holds now.
  return changes?.map((entry, at) => (
    <HistoryEntry
      entry={entry}
      key={entry.seq ?? entry.at}
      past={changes.findIndex(({ field }) => field === entry.field) < at}
    />
  ));
}

/** `past` when the field changed again after this. */
function HistoryEntry({ entry, past }: { entry: TaskChange; past: boolean }) {
  const { actor, at, field, new_value, old_value, seq } = entry;
  const edited = !["created", "archived", "restored"].includes(field);
  return (
    <article className={styles.change}>
      <header>
        {FIELD_ICON[field] ?? <CircleDashedIcon size={16} />}
        <h3>{field.charAt(0).toUpperCase() + field.slice(1)}</h3>
        {seq && edited && past ? (
          <span className={styles.revert}>
            <IconButton
              aria-label="Restore this value"
              icon={<ArrowCounterClockwiseIcon size={14} />}
              onClick={() => void attempt("restore_change", { change: seq })}
              size="xs"
              title="Restore this value"
            />
          </span>
        ) : null}
        <time dateTime={new Date(at).toISOString()}>{timestamp(at)}</time>
      </header>
      {field === "created" ? (
        <p>In {new_value}</p>
      ) : edited ? (
        <>
          <p data-old="">{old_value || "None"}</p>
          <p>{new_value || "None"}</p>
        </>
      ) : null}
      {actor ? <p className={styles.quiet}>{actor}</p> : null}
    </article>
  );
}
