// The snapshot menu's dialogs: download, and restore every community on the
// server (both ask for the password that locks the key in this browser), the
// same restore from a backup file the owner uploads, and the progress of a
// restore as the server reports it.
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";
import {
  CheckIcon,
  CircleDashedIcon,
  CircleNotchIcon,
  CloudDownloadIcon,
  FileZipIcon,
  WarningCircleIcon,
  XIcon,
} from "../../src/shared/design-system/icons";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Checkbox } from "../../src/shared/design-system/ui/Checkbox";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { Field } from "../../src/shared/design-system/ui/Field";
import { Input } from "../../src/shared/design-system/ui/Input";
import { refreshAttention } from "./attention";
import {
  downloadLink,
  type JobStatus,
  readJob,
  restoreFile,
  restoreSnapshot,
  type Snapshot,
  uploadBackup,
  uploadLink,
  verifyPassword,
} from "./client";
import { formatBytes, formatDateTime } from "./format";
import styles from "./Dashboard.module.css";

const WRONG_PASSWORD = "That password does not match. Try again.";
const POLL_MS = 2000;

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** The job the server reports now, or null when it can't be read. */
export const currentJob = (community: string) =>
  readJob(community).catch(() => null);

/** The password field of a dialog that stays mounted while closed: what
 * was typed goes when it closes, and once it has been checked. */
function usePassword(open: boolean) {
  const [password, setPassword] = useState("");
  const [wrong, setWrong] = useState(false);
  useEffect(() => {
    if (open) return;
    setPassword("");
    setWrong(false);
  }, [open]);
  return {
    password,
    wrong,
    field: (
      <Field label="Password" error={wrong ? WRONG_PASSWORD : undefined}>
        <Input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => {
            setPassword(event.currentTarget.value);
            setWrong(false);
          }}
        />
      </Field>
    ),
    /** Whether the password is right; marks the field when it isn't. */
    check: async () => {
      setPassword("");
      const right = await verifyPassword(password);
      setWrong(!right);
      return right;
    },
  };
}

function Failure({ message }: { message: string | undefined }) {
  return message ? (
    <p className={`${styles.danger} text-body-sm`} role="alert">
      {message}
    </p>
  ) : null;
}

/** Starts the browser's download of `url` (the server names the file). */
function startDownload(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
}

export function DownloadDialog({
  community,
  snapshot,
  open,
  onClose,
}: {
  community: string;
  snapshot: Snapshot;
  open: boolean;
  onClose(): void;
}) {
  const form = useId();
  const password = usePassword(open);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setFailure(undefined);
    try {
      if (!(await password.check())) return;
      startDownload(await downloadLink(community, snapshot.id));
      onClose();
    } catch (error) {
      setFailure(messageOf(error));
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={
        <span className={styles.warningTitle}>
          <WarningCircleIcon size={18} aria-hidden="true" />
          Download unencrypted backup of {formatDateTime(snapshot.time)}
        </span>
      }
      actions={
        <>
          <Button variant="subtle" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="prominent"
            type="submit"
            form={form}
            loading={pending}
            disabled={!password.password}
          >
            Download
          </Button>
        </>
      }
    >
      <form id={form} className={styles.dialogBody} onSubmit={submit}>
        <p className="text-body">
          The download file is not encrypted. It holds every message, file and
          repository for every Buzz community on the server, including the agent
          private keys and sign-ins, and the secrets.
        </p>
        <p className="text-body">
          Keep it where only you can open it, and delete it when you no longer
          need it.
        </p>
        {password.field}
        <Failure message={failure} />
      </form>
    </Dialog>
  );
}

function stepState(status: JobStatus, index: number) {
  if (status.state === "done" || index < status.step) return "done";
  if (index > status.step) return "pending";
  return status.state === "failed" ? "failed" : "running";
}

const stepIcon = (icon: ReactNode) => (
  <span className={styles.stepIcon}>{icon}</span>
);
const STEP_ICONS = {
  done: stepIcon(<CheckIcon size={16} aria-hidden="true" />),
  running: stepIcon(<CircleNotchIcon size={16} aria-hidden="true" />),
  failed: stepIcon(<XIcon size={16} aria-hidden="true" />),
  pending: stepIcon(<CircleDashedIcon size={16} aria-hidden="true" />),
} as const;

/** A restore's or an update's title, its icon in a slot the steps below
 * line up with; an update's icon pulses while it runs (`busy`). */
function JobTitle({
  kind,
  busy = false,
  children,
}: {
  kind: "update" | "restore";
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={styles.jobTitle} data-kind={kind}>
      <span className={styles.jobIcon}>
        {kind === "update" ? (
          <CloudDownloadIcon
            size={18}
            aria-hidden="true"
            className={busy ? styles.pulse : undefined}
          />
        ) : (
          <WarningCircleIcon size={18} aria-hidden="true" />
        )}
      </span>
      {children}
    </span>
  );
}

type JobKind = NonNullable<JobStatus["job"]>["kind"];
const RESTORES: readonly JobKind[] = ["restore", "restore-file"];

/** The steps of the job the server runs (a restore unless `kinds` says
 * otherwise), read every 2 seconds until it ends. Reports from before `skip`
 * (the `started` of the job that ran before this one was asked for) are an
 * earlier job's. A failed read is the server busy restoring or restarting
 * its API, so it keeps asking. */
function JobProgress({
  community,
  skip,
  initial,
  kinds = RESTORES,
  stopped = "The restore stopped.",
  stepName = (name) => name,
  onEnd,
}: {
  community: string;
  skip: number | undefined;
  initial?: JobStatus | undefined;
  kinds?: readonly JobKind[];
  stopped?: string;
  /** A step's name as this page shows it; the server's by default. */
  stepName?: (name: string, index: number) => string;
  onEnd(status: JobStatus): void;
}) {
  const [status, setStatus] = useState<JobStatus | undefined>(initial);
  const ended = useEffectEvent(onEnd);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const poll = async () => {
      const next = await readJob(community, controller.signal).catch(
        () => null,
      );
      if (stopped) return;
      const ours = next?.job ? kinds.includes(next.job.kind) : false;
      if (next && ours && next.started !== skip) {
        setStatus(next);
        if (next.state !== "running") return ended(next);
      }
      timer = setTimeout(poll, POLL_MS);
    };
    timer = setTimeout(poll, initial ? POLL_MS : 0);
    return () => {
      stopped = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [community, skip, initial, kinds]);
  if (!status)
    return (
      <p className={`${styles.muted} text-body-sm`} role="status">
        Starting…
      </p>
    );
  return (
    <>
      <ol className={`${styles.steps} text-body-sm`} aria-live="polite">
        {status.steps.map((name, index) => {
          const state = stepState(status, index);
          return (
            <li key={name} data-state={state}>
              {STEP_ICONS[state]}
              {stepName(name, index)}
            </li>
          );
        })}
      </ol>
      {status.state === "failed" && (
        <Failure message={status.error ?? stopped} />
      )}
    </>
  );
}

/** A restore ends with the page loaded afresh, Buzz back. */
function restoreEnded(status: JobStatus) {
  refreshAttention();
  if (status.state === "done") location.reload();
}

export function RestoreDialog({
  community,
  communities,
  snapshot,
  open,
  onClose,
}: {
  community: string;
  communities: readonly string[];
  snapshot: Snapshot;
  open: boolean;
  onClose(): void;
}) {
  const form = useId();
  const password = usePassword(open);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [watch, setWatch] = useState<{ skip: number | undefined }>();
  const [ended, setEnded] = useState(false);
  const [safety, setSafety] = useState(true);
  const when = formatDateTime(snapshot.time);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setFailure(undefined);
    try {
      if (!(await password.check())) return;
      const before = await currentJob(community);
      await restoreSnapshot(community, snapshot.id, safety);
      refreshAttention();
      setWatch({ skip: before?.started });
    } catch (error) {
      setFailure(messageOf(error));
    } finally {
      setPending(false);
    }
  };
  const running = watch !== undefined && !ended;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      preventClose={running}
      dismissOnOutsideClick={!watch}
      title={
        <JobTitle kind="restore">
          {watch ? `Restoring Buzz to ${when}` : `Restore Buzz to ${when}?`}
        </JobTitle>
      }
      actions={
        watch ? (
          ended && (
            <Button variant="subtle" onClick={onClose}>
              Close
            </Button>
          )
        ) : (
          <>
            <Button variant="subtle" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              type="submit"
              form={form}
              loading={pending}
              disabled={!password.password}
            >
              Restore
            </Button>
          </>
        )
      }
    >
      {watch ? (
        <div className={styles.dialogBody}>
          <JobProgress
            community={community}
            skip={watch.skip}
            onEnd={(status) => {
              setEnded(true);
              restoreEnded(status);
            }}
          />
        </div>
      ) : (
        <form id={form} className={styles.dialogBody} onSubmit={submit}>
          <RestoreWarning
            when={when}
            communities={communities}
            safety={safety}
            onSafety={setSafety}
          />
          {password.field}
          <Failure message={failure} />
        </form>
      )}
    </Dialog>
  );
}

/** What a restore replaces, the same for a snapshot and a file, and the
 * choice of a snapshot of the current state first (on unless unticked). */
function RestoreWarning({
  when,
  communities,
  safety,
  onSafety,
}: {
  when: string;
  communities: readonly string[];
  safety: boolean;
  onSafety(safety: boolean): void;
}) {
  return (
    <>
      <p className="text-body">
        You are about to restore Buzz to {when}. Any messages, files,
        repositories, Folders and new members added to the{" "}
        {communities.length === 1 ? "community" : "communities"} below after{" "}
        {when} would be lost.
      </p>
      <ul className={`${styles.communities} text-body`}>
        {communities.map((host) => (
          <li key={host}>{host}</li>
        ))}
      </ul>
      <p className="text-body">
        Buzz goes offline for a few minutes and everyone is disconnected.
      </p>
      <div className={styles.safety}>
        <Checkbox
          checked={safety}
          onCheckedChange={onSafety}
          label="Take a snapshot of the current state before restore"
        />
        <p
          className={`buzz-choice-description ${safety ? "" : styles.danger}`}
          aria-live="polite"
        >
          {safety
            ? "Allows you to undo the restore by taking a current snapshot first."
            : `Restore cannot be rolled back, anything after ${when} will be permanently lost.`}
        </p>
      </div>
    </>
  );
}

/** Restore from a backup file the owner picked (a Download, from this
 * server or another): the same warning and password, then the upload, then
 * the server's restore steps. */
export function RestoreFileDialog({
  community,
  communities,
  file,
  time,
  open,
  onChange,
  onClose,
}: {
  community: string;
  communities: readonly string[];
  file: File;
  /** The backup's time, read from the file. */
  time: number;
  open: boolean;
  /** Pick another file. */
  onChange(): void;
  onClose(): void;
}) {
  const form = useId();
  const password = usePassword(open);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [sent, setSent] = useState<number>();
  const [watch, setWatch] = useState<{ skip: number | undefined }>();
  const [ended, setEnded] = useState(false);
  const [safety, setSafety] = useState(true);
  const upload = useRef<AbortController>(undefined);
  const [cancellable, setCancellable] = useState(false);
  useEffect(() => () => upload.current?.abort(), []);
  const when = formatDateTime(time);
  const uploading = sent !== undefined && !watch;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setFailure(undefined);
    try {
      if (!(await password.check())) return;
      const before = await currentJob(community);
      const url = await uploadLink(community, file.size);
      setSent(0);
      upload.current = new AbortController();
      setCancellable(true);
      await uploadBackup(url, file, setSent, upload.current.signal);
      upload.current = undefined;
      setCancellable(false);
      await restoreFile(community, safety);
      refreshAttention();
      setWatch({ skip: before?.started });
    } catch (error) {
      setSent(undefined);
      // A cancelled upload goes back to the form; the server discards the
      // part it received.
      if (!upload.current?.signal.aborted) setFailure(messageOf(error));
      upload.current = undefined;
      setCancellable(false);
    } finally {
      setPending(false);
    }
  };
  const running = (uploading || watch !== undefined) && !ended;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      preventClose={running}
      dismissOnOutsideClick={!running && !watch}
      title={
        <JobTitle kind="restore">
          {sent !== undefined
            ? `Restoring Buzz to ${when}`
            : `Restore Buzz to ${when}?`}
        </JobTitle>
      }
      actions={
        sent !== undefined ? (
          ended ? (
            <Button variant="subtle" onClick={onClose}>
              Close
            </Button>
          ) : (
            cancellable && (
              <Button variant="subtle" onClick={() => upload.current?.abort()}>
                Cancel upload
              </Button>
            )
          )
        ) : (
          <>
            <Button variant="subtle" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              type="submit"
              form={form}
              loading={pending}
              disabled={!password.password}
            >
              Restore
            </Button>
          </>
        )
      }
    >
      {sent !== undefined ? (
        <div className={styles.dialogBody}>
          <ol className={`${styles.steps} text-body-sm`} aria-live="polite">
            <li data-state={watch ? "done" : "running"}>
              {STEP_ICONS[watch ? "done" : "running"]}
              {watch
                ? `Uploaded ${formatBytes(file.size)}`
                : `Uploading ${formatBytes(sent)} of ${formatBytes(file.size)}`}
            </li>
          </ol>
          {watch && (
            <JobProgress
              community={community}
              skip={watch.skip}
              onEnd={(status) => {
                setEnded(true);
                restoreEnded(status);
              }}
            />
          )}
        </div>
      ) : (
        <form id={form} className={styles.dialogBody} onSubmit={submit}>
          <div className={styles.fileBox}>
            <FileZipIcon size={20} aria-hidden="true" />
            <span className={styles.fileName}>
              <span className="text-label">{file.name}</span>
              <span className={`${styles.muted} text-caption`}>
                {formatBytes(file.size)} · backup of {when}
              </span>
            </span>
            <Button size="sm" variant="subtle" type="button" onClick={onChange}>
              Change
            </Button>
          </div>
          <RestoreWarning
            when={when}
            communities={communities}
            safety={safety}
            onSafety={setSafety}
          />
          {password.field}
          <Failure message={failure} />
        </form>
      )}
    </Dialog>
  );
}

/** A restore or an update already running when the page opened. An update
 * that ends reloads the figures; a new web app offers its own Reload. */
export function RunningJobDialog({
  community,
  status,
  snapshot,
  onUpdated,
}: {
  community: string;
  status: JobStatus;
  snapshot: Snapshot | undefined;
  onUpdated(): void;
}) {
  const [open, setOpen] = useState(true);
  const [result, setResult] = useState<JobStatus>();
  const updating = status.job?.kind === "update";
  const when = snapshot ? ` to ${formatDateTime(snapshot.time)}` : "";
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      preventClose={!result}
      dismissOnOutsideClick={false}
      title={
        <JobTitle kind={updating ? "update" : "restore"} busy={!result}>
          {updating ? "Updating Buzz" : `Restoring Buzz${when}`}
        </JobTitle>
      }
      actions={
        result && (
          <Button variant="subtle" onClick={() => setOpen(false)}>
            Close
          </Button>
        )
      }
    >
      <div className={styles.dialogBody}>
        <JobProgress
          community={community}
          skip={undefined}
          initial={status}
          {...(updating ? updateProgress(false) : {})}
          onEnd={(next) => {
            setResult(next);
            if (updating) onUpdated();
            else restoreEnded(next);
          }}
        />
      </div>
    </Dialog>
  );
}

const UPDATE_KINDS: readonly JobKind[] = ["update"];
/** The update's progress; its second step mentions restarting only when
 * this page reloads afterwards (a new web app), as the server's restarts
 * don't touch it. */
const updateProgress = (reload: boolean) => ({
  kinds: UPDATE_KINDS,
  stopped: "The update stopped.",
  stepName: (name: string, index: number) =>
    index === 1
      ? reload
        ? "Installing packages and restarting"
        : "Installing packages"
      : name,
});

/** An update the owner just started: its steps, then the page loaded afresh
 * when it brought a new web app (`reload`), else the figures read again. */
export function UpdateDialog({
  community,
  skip,
  reload,
  onClose,
  onUpdated,
}: {
  community: string;
  skip: number | undefined;
  reload: boolean;
  onClose(): void;
  onUpdated(): void;
}) {
  const [result, setResult] = useState<JobStatus>();
  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      preventClose={!result}
      dismissOnOutsideClick={false}
      title={
        <JobTitle kind="update" busy={!result}>
          Updating Buzz
        </JobTitle>
      }
      actions={
        result && (
          <Button variant="subtle" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      <div className={styles.dialogBody}>
        <JobProgress
          community={community}
          skip={skip}
          {...updateProgress(reload)}
          onEnd={(next) => {
            setResult(next);
            if (next.state === "done" && reload) location.reload();
            else onUpdated();
          }}
        />
      </div>
    </Dialog>
  );
}
