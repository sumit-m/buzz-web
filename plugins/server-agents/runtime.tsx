// A server agent's profile, after 0.X's Runtime panel: Stop/Start, Restart
// and Disable/Enable as tiles before Message, and a Runtime tab with its
// unit's state, how it is set up (model, effort and mode asked of its harness
// live; about and memory editable) and its harness log (buzz-acp and the
// harness, from the server's journal).
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Agent, AgentViewProps } from "../../src/features/agents/service";
import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  CaretRightIcon,
  CheckIcon,
  CopyIcon,
  CpuIcon,
  FileTextIcon,
  GaugeIcon,
  PencilSimpleIcon,
  PlayIcon,
  StopIcon,
  TerminalWindowIcon,
} from "../../src/shared/design-system/icons";
import { Badge } from "../../src/shared/design-system/ui/Badge";
import { Button } from "../../src/shared/design-system/ui/Button";
import { InlineHeader } from "../../src/shared/design-system/ui/Header";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { Input } from "../../src/shared/design-system/ui/Input";
import { PreferenceRow } from "../../src/shared/design-system/ui/PreferenceRow";
import { SettingsGroup } from "../../src/shared/design-system/ui/SettingsGroup";
import {
  type Edit,
  type LogLine,
  type Runtime,
  editAgent,
  readLog,
  control,
  runtime,
  setEnabled,
} from "./client";
import { archiveAgent } from "../../src/features/agents/relay-removal";
import type { RelayData } from "../../src/features/relay/service";
import type { RelaySession } from "../../src/features/relay/session";
import { useRelaySession } from "../media/GeneratedMessage";
import { ModelRows } from "./models";
import { AgentSettings, type SettingsSave, useSave } from "./settings";
import styles from "./runtime.module.css";

const LOG_LINES = 300;
const LOG_REFRESH_MS = 30_000;

/** Tells every view of an agent's runtime to read it again. */
const changed = new EventTarget();
const announce = (pubkey: string) =>
  changed.dispatchEvent(new CustomEvent("changed", { detail: pubkey }));

const message = (reason: unknown) =>
  reason instanceof Error ? reason.message : String(reason);

function useRuntime(agent: Agent) {
  const [state, setState] = useState<{ runtime?: Runtime; error?: string }>({});
  const [reads, setReads] = useState(0);
  useEffect(() => {
    const again = (event: Event) => {
      if ((event as CustomEvent<string>).detail === agent.pubkey)
        setReads((count) => count + 1);
    };
    changed.addEventListener("changed", again);
    return () => changed.removeEventListener("changed", again);
  }, [agent.pubkey]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `reads` asks again.
  useEffect(() => {
    const controller = new AbortController();
    runtime(agent.relay, agent.pubkey, controller.signal).then(
      (runtime) => setState({ runtime }),
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ error: message(error) });
      },
    );
    return () => controller.abort();
  }, [agent.relay, agent.pubkey, reads]);
  return { ...state, reload: () => setReads((count) => count + 1) };
}

/** Disabled: off on the server until enabled, and its identity archived,
 * so nothing offers it (pickers, mentions, new DMs); it stays a member of its
 * channels. Enable unarchives it and starts it. */
async function switchAgent(
  agent: Agent,
  session: RelaySession | undefined,
  enable: boolean,
) {
  const signal = AbortSignal.timeout(60_000);
  if (!session) throw new Error("Connect to its community first");
  const { archives } = session;
  if (enable) {
    if (archives.supported) {
      await archives.ensure();
      await archives.refresh();
      if (archives.state(agent.pubkey) === "archived")
        await archives.request("unarchive", agent.pubkey, signal);
    }
    await setEnabled(agent.relay, agent.pubkey, true, signal);
  } else {
    await setEnabled(agent.relay, agent.pubkey, false, signal);
    await archiveAgent(session, agent.pubkey, signal);
  }
}

/** Delete's wording: deleted from the server, or only from this
 * community while another one keeps its key. */
export function ServerAgentDelete({ agent }: { agent: Agent }) {
  const { runtime } = useRuntime(agent);
  const archived =
    "Its identity is archived and it no longer appears in member lists or mention suggestions. Its messages stay.";
  return (
    <>
      <span className="block">
        {runtime?.sharedKey
          ? `Delete ${agent.name} from this community? ${archived}`
          : `Delete ${agent.name}? Its workspace, key and data are deleted permanently. ${archived}`}
      </span>
      <span className="mt-3 block">This action cannot be undone.</span>
    </>
  );
}

/** Stop or Start, Restart, and Disable or Enable, before Message on the
 * agent's profile, as 0.X's: they act on its process on the server at once.
 * Stop keeps it off until Start (or the server restarts); Disable keeps it
 * off for good and hides it until Enable. A running turn is cancelled from
 * the channel's working row instead (the type's `interrupt`). */
export const createServerAgentActions = (relay: RelayData) =>
  function ServerAgentHeroActions(props: {
    agent: Agent;
    variant: "glass" | "subtle";
  }) {
    return <ServerAgentActions {...props} session={useRelaySession(relay)} />;
  };

function ServerAgentActions({
  agent,
  variant,
  session,
}: {
  agent: Agent;
  variant: "glass" | "subtle";
  session: RelaySession | undefined;
}) {
  const { runtime } = useRuntime(agent);
  const [pending, setPending] = useState<"toggle" | "restart" | "switch">();
  const [error, setError] = useState("");
  const state = runtime?.status.state;
  const live = state !== undefined && state !== "stopped" && state !== "failed";
  const act = (verb: "start" | "stop" | "restart") => {
    setPending(verb === "restart" ? "restart" : "toggle");
    setError("");
    control(agent.relay, agent.pubkey, verb, AbortSignal.timeout(60_000))
      .catch((reason: unknown) => setError(message(reason)))
      .finally(() => {
        setPending(undefined);
        announce(agent.pubkey);
      });
  };
  const flip = () => {
    if (!runtime) return;
    setPending("switch");
    setError("");
    switchAgent(agent, session, runtime.disabled)
      .catch((reason: unknown) => setError(message(reason)))
      .finally(() => {
        setPending(undefined);
        announce(agent.pubkey);
      });
  };
  const blocked = !runtime || runtime.disabled || pending !== undefined;
  return (
    <>
      <Button
        size="sm"
        shape="control"
        variant="prominent"
        disabled={blocked}
        loading={pending === "toggle"}
        title={runtime?.disabled ? "Enable it first" : undefined}
        onClick={() => act(live ? "stop" : "start")}
      >
        {live ? (
          <StopIcon aria-hidden="true" />
        ) : (
          <PlayIcon aria-hidden="true" />
        )}
        {live ? "Stop" : "Start"}
      </Button>
      <Button
        size="sm"
        shape="control"
        variant={variant}
        disabled={blocked}
        loading={pending === "restart"}
        onClick={() => act("restart")}
      >
        <ArrowClockwiseIcon aria-hidden="true" />
        Restart
      </Button>
      <Button
        size="sm"
        shape="control"
        variant={variant}
        disabled={!runtime || (pending !== undefined && pending !== "switch")}
        loading={pending === "switch"}
        onClick={flip}
      >
        <span
          aria-hidden="true"
          className={styles.switchIcon}
          data-switch={runtime?.disabled ? "enable" : "disable"}
        />
        {runtime?.disabled ? "Enable" : "Disable"}
      </Button>
      {error && (
        <p
          role="alert"
          className="m-0 w-full text-center text-body-sm text-danger"
        >
          {error}
        </p>
      )}
    </>
  );
}

const STATES: Record<Runtime["status"]["state"], string> = {
  running: "Running",
  starting: "Starting",
  waiting: "Restarting",
  stopping: "Stopping",
  failed: "Failed",
  stopped: "Stopped",
};

const megabytes = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;
const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} days`;
}

function statusLine(runtime: Runtime) {
  const { status } = runtime;
  if (runtime.disabled)
    return "Disabled: off on the server and offered nowhere until enabled.";
  const parts: string[] = [];
  if (status.state === "running" && status.since)
    parts.push(
      `Since ${new Date(status.since * 1000).toLocaleString([], {
        dateStyle: "short",
        timeStyle: "short",
      })} (${duration(Date.now() / 1000 - status.since)})`,
    );
  if (status.memory.current)
    parts.push(
      status.memory.max
        ? `${megabytes(status.memory.current)} of ${megabytes(status.memory.max)}`
        : megabytes(status.memory.current),
    );
  parts.push(
    status.restarts === 1 ? "1 restart" : `${status.restarts} restarts`,
  );
  if (status.last_exit) parts.push(`Last exit: ${status.last_exit}`);
  return parts.join(" · ");
}

function level(line: LogLine) {
  const tagged = / (ERROR|WARN) /.exec(` ${line.text.slice(0, 40)} `)?.[1];
  if (tagged === "ERROR" || line.priority <= 3) return "error";
  if (tagged === "WARN" || line.priority === 4) return "warn";
  return undefined;
}

/** buzz-acp's own timestamp repeats the journal's; the line keeps the rest. */
const shown = (text: string) =>
  text.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z\s+/, "").trimStart();

/** The nearest ancestor that scrolls vertically. */
function scrollerOf(element: HTMLElement) {
  for (let at = element.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if (overflowY === "auto" || overflowY === "scroll") return at;
  }
  return undefined;
}

function HarnessLog({
  agent,
  unit,
  back,
}: {
  agent: Agent;
  /** The agent's systemd unit, whose journal this is. */
  unit?: string | undefined;
  back: () => void;
}) {
  const [state, setState] = useState<{ lines?: LogLine[]; error?: string }>({});
  const [reads, setReads] = useState(0);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `reads` asks again.
  useEffect(() => {
    const controller = new AbortController();
    readLog(agent.relay, agent.pubkey, LOG_LINES, controller.signal).then(
      (lines) => setState({ lines }),
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ error: message(error) });
      },
    );
    return () => controller.abort();
  }, [agent.relay, agent.pubkey, reads]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") setReads((n) => n + 1);
    }, LOG_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  // The log takes the rest of the panel, down to the bottom of whatever
  // scrolls it, so it doesn't sit at a fixed height in empty space.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once it shows.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const size = () => {
      const bottom =
        scrollerOf(element)?.getBoundingClientRect().bottom ??
        window.innerHeight;
      const room = bottom - element.getBoundingClientRect().top - 16;
      element.style.height = `${Math.max(256, Math.floor(room))}px`;
    };
    size();
    window.addEventListener("resize", size);
    return () => window.removeEventListener("resize", size);
  }, [!!state.lines?.length]);
  // The newest lines are at the end; only the log's own box scrolls.
  // biome-ignore lint/correctness/useExhaustiveDependencies: new lines scroll.
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [state.lines]);
  const text = () =>
    (state.lines ?? [])
      .map((line) => `${new Date(line.at).toISOString()} ${shown(line.text)}`)
      .join("\n");
  return (
    <div>
      <div className={styles.logHeader}>
        <IconButton
          aria-label="Back to Runtime"
          icon={<ArrowLeftIcon aria-hidden="true" />}
          onClick={back}
        />
        <div className={styles.logTitle}>
          <h4 className="m-0 text-label">Harness log</h4>
          <span className={styles.logSubtitle}>
            {agent.name}
            {unit && ` · ${unit}`}
          </span>
        </div>
        <IconButton
          aria-label={copied ? "Copied" : "Copy the log"}
          title={copied ? "Copied" : "Copy"}
          icon={
            copied ? (
              <CheckIcon aria-hidden="true" />
            ) : (
              <CopyIcon aria-hidden="true" />
            )
          }
          disabled={!state.lines?.length}
          onClick={() =>
            void navigator.clipboard.writeText(text()).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        />
        <IconButton
          aria-label="Refresh the log"
          title={`Refresh (the last ${LOG_LINES} lines; also every 30 seconds)`}
          icon={<ArrowClockwiseIcon aria-hidden="true" />}
          onClick={() => setReads((n) => n + 1)}
        />
      </div>
      {state.error ? (
        <p role="alert" className="text-body-sm text-danger">
          {state.error}
        </p>
      ) : !state.lines ? (
        <p className="text-body-sm text-secondary">Reading the log…</p>
      ) : !state.lines.length ? (
        <p className="text-body-sm text-secondary">The log is empty.</p>
      ) : (
        <div
          ref={box}
          className={styles.log}
          role="log"
          aria-label="Harness log"
        >
          {state.lines.map((line, index) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: lines repeat.
              key={index}
              className={styles.line}
              data-level={level(line)}
            >
              <span className={styles.time}>{clock(line.at)}</span>
              <span>{shown(line.text)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Row(props: {
  icon: ReactNode;
  title: string;
  subtitle: ReactNode;
  trailing?: ReactNode;
}) {
  return <PreferenceRow {...props} />;
}

/** A setting kept in agents.toml on the server, edited in place; saving
 * restarts the agent. */
function TextRow({
  title,
  value,
  placeholder,
  check,
  save,
}: {
  title: string;
  value: string;
  placeholder: string;
  /** Why `text` can't be saved, if so. */
  check?(text: string): string | undefined;
  save(text: string): Promise<void>;
}) {
  const [draft, setDraft] = useState<string>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const commit = () => {
    if (draft === undefined) return;
    const problem = check?.(draft.trim());
    if (problem) return setError(problem);
    setPending(true);
    setError("");
    save(draft.trim())
      .then(() => setDraft(undefined))
      .catch((reason: unknown) => setError(message(reason)))
      .finally(() => setPending(false));
  };
  return (
    <>
      <PreferenceRow
        icon={<PencilSimpleIcon size={20} aria-hidden="true" />}
        title={title}
        subtitle={
          draft === undefined ? (
            value || placeholder
          ) : (
            <Input
              aria-label={title}
              value={draft}
              disabled={pending}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") commit();
                if (event.key === "Escape") setDraft(undefined);
              }}
            />
          )
        }
        trailing={
          draft === undefined ? (
            <Button size="sm" onClick={() => setDraft(value)}>
              Edit
            </Button>
          ) : (
            <span className="flex items-center gap-2">
              <Button
                size="sm"
                disabled={pending}
                onClick={() => setDraft(undefined)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                variant="prominent"
                loading={pending}
                onClick={commit}
              >
                Save
              </Button>
            </span>
          )
        }
      />
      {error && (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      )}
    </>
  );
}

const SIZE = /^\d+[KMG]?$/i;

/** Model, effort and mode as the harness offers them now; saving restarts
 * the agent. */
function ServerModelSettings({
  agent,
  runtime,
  saved,
  settings: effort,
}: {
  agent: Agent;
  runtime: Runtime;
  saved(): void;
  settings: SettingsSave;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const edit = (change: Edit) => {
    setPending(true);
    setError("");
    editAgent(agent.relay, agent.pubkey, change, AbortSignal.timeout(120_000))
      .then(saved)
      .catch((reason: unknown) => setError(message(reason)))
      .finally(() => setPending(false));
  };
  return (
    <>
      <ModelRows
        agent={agent}
        harness={runtime.harness}
        model={runtime.model ?? undefined}
        mode={runtime.permissionMode ?? undefined}
        effort={runtime.effort ?? undefined}
        pending={pending || effort.pending}
        saveModel={(model) => edit({ model })}
        saveMode={(mode) => edit({ mode })}
        saveEffort={(next) => void effort.save({ effort: next })}
      />
      {(error || effort.error) && (
        <p role="alert" className="text-body-sm text-danger">
          {error || effort.error}
        </p>
      )}
    </>
  );
}

/** The Runtime tab, with the owner's session for choosing people. */
export const createRuntimeTab = (relay: RelayData) =>
  function ServerRuntimeTab(props: AgentViewProps) {
    return <RuntimeTab {...props} session={useRelaySession(relay)} />;
  };

function RuntimeTab({
  agent,
  session,
}: AgentViewProps & { session: RelaySession | undefined }) {
  const { runtime, error, reload } = useRuntime(agent);
  const settings = useSave(agent, runtime, () => announce(agent.pubkey));
  const [view, setView] = useState<"runtime" | "log">("runtime");
  if (view === "log")
    return (
      <HarnessLog
        agent={agent}
        unit={runtime && `buzz-agent@${runtime.status.name}.service`}
        back={() => setView("runtime")}
      />
    );
  if (error)
    return (
      <div>
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
        <Button size="sm" onClick={reload}>
          Retry
        </Button>
      </div>
    );
  if (!runtime)
    return <p className="text-body-sm text-secondary">Reading the server…</p>;
  const { status } = runtime;
  const failed = status.state === "failed" || !!status.last_exit;
  return (
    <div>
      <div>
        <InlineHeader title="Activity" level={4} />
        <SettingsGroup>
          <Row
            icon={<GaugeIcon size={20} aria-hidden="true" />}
            title="Status"
            subtitle={statusLine(runtime)}
            trailing={
              <span className="flex items-center gap-2">
                <Badge
                  tone={
                    status.state === "running" && !runtime.disabled
                      ? "success"
                      : "neutral"
                  }
                >
                  {runtime.disabled ? "Disabled" : STATES[status.state]}
                </Badge>
                <IconButton
                  aria-label="Read the status again"
                  icon={<ArrowClockwiseIcon aria-hidden="true" />}
                  onClick={reload}
                />
              </span>
            }
          />
          <Row
            icon={<FileTextIcon size={20} aria-hidden="true" />}
            title="Harness log"
            subtitle="buzz-acp and harness, from server's journal"
            trailing={
              <span className="flex items-center gap-2">
                {failed && (
                  <span className="text-body-sm text-danger">Error</span>
                )}
                <IconButton
                  aria-label="Open the harness log"
                  icon={<CaretRightIcon aria-hidden="true" />}
                  onClick={() => setView("log")}
                />
              </span>
            }
          />
        </SettingsGroup>
      </div>
      <div className="mt-section-gap">
        <InlineHeader title="Agent configuration" level={4} />
        <SettingsGroup>
          <Row
            icon={<TerminalWindowIcon size={20} aria-hidden="true" />}
            title="Runtime"
            subtitle={<code>{runtime.command || runtime.harness}</code>}
          />
          <Row
            icon={<TerminalWindowIcon size={20} aria-hidden="true" />}
            title="ACP command"
            subtitle={<code>{runtime.acp}</code>}
          />
          <AgentSettings
            runtime={runtime}
            settings={settings}
            session={session}
          />
          <TextRow
            title="About"
            value={runtime.about ?? ""}
            placeholder="What it shows in its profile"
            save={(about) =>
              editAgent(
                agent.relay,
                agent.pubkey,
                { about },
                AbortSignal.timeout(120_000),
              ).then(() => void announce(agent.pubkey))
            }
          />
          <TextRow
            title="Memory limit"
            value={runtime.memoryMax ?? ""}
            placeholder="None"
            check={(text) =>
              text && !SIZE.test(text) ? "A size such as 512M or 4G" : undefined
            }
            save={(memoryMax) =>
              editAgent(
                agent.relay,
                agent.pubkey,
                { memoryMax },
                AbortSignal.timeout(120_000),
              ).then(() => void announce(agent.pubkey))
            }
          />
        </SettingsGroup>
      </div>
      <div className="mt-section-gap">
        <InlineHeader title="Model settings" level={4} />
        <SettingsGroup>
          {runtime.preset ? (
            <ServerModelSettings
              agent={agent}
              runtime={runtime}
              saved={() => announce(agent.pubkey)}
              settings={settings}
            />
          ) : (
            <>
              <Row
                icon={<CpuIcon size={20} aria-hidden="true" />}
                title="Model"
                subtitle={runtime.model ?? "The harness's default"}
              />
              {runtime.permissionMode && (
                <Row
                  icon={<GaugeIcon size={20} aria-hidden="true" />}
                  title="Permission mode"
                  subtitle={runtime.permissionMode}
                />
              )}
            </>
          )}
        </SettingsGroup>
      </div>
    </div>
  );
}
