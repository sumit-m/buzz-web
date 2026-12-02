// The snapshot menu's dialogs: download, and restore every community on the
// server (both ask for the password that locks the key in this browser), and
// the progress of a restore as the server reports it.
import {
  type FormEvent,
  useEffect,
  useEffectEvent,
  useId,
  useState,
} from "react";
import {
  CheckCircleIcon,
  CircleDashedIcon,
  CircleNotchIcon,
  WarningCircleIcon,
  XCircleIcon,
} from "../../src/shared/design-system/icons";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { Field } from "../../src/shared/design-system/ui/Field";
import { Input } from "../../src/shared/design-system/ui/Input";
import { refreshAttention } from "./attention";
import {
  downloadLink,
  type JobStatus,
  readJob,
  restoreSnapshot,
  type Snapshot,
  verifyPassword,
} from "./client";
import { formatDateTime } from "./format";
import styles from "./Dashboard.module.css";

const WRONG_PASSWORD = "That password doesn't match. Try again.";
const POLL_MS = 2000;

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** The job the server reports now, or null when it can't be read. */
const currentJob = (community: string) => readJob(community).catch(() => null);

function usePassword() {
  const [password, setPassword] = useState("");
  const [wrong, setWrong] = useState(false);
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
  const password = usePassword();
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

const STEP_ICONS = {
  done: <CheckCircleIcon size={16} aria-hidden="true" />,
  running: <CircleNotchIcon size={16} aria-hidden="true" />,
  failed: <XCircleIcon size={16} aria-hidden="true" />,
  pending: <CircleDashedIcon size={16} aria-hidden="true" />,
} as const;

/** The steps of the restore the server runs, read every 2 seconds until it
 * ends. Reports from before `skip` (the `started` of the job that ran before
 * this one was asked for) are an earlier job's. A failed read is the server
 * busy restoring, so it keeps asking. */
function JobProgress({
  community,
  skip,
  initial,
  onEnd,
}: {
  community: string;
  skip: number | undefined;
  initial?: JobStatus | undefined;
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
      if (next && next.job?.kind === "restore" && next.started !== skip) {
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
  }, [community, skip, initial]);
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
              {name}
            </li>
          );
        })}
      </ol>
      {status.state === "failed" && (
        <Failure message={status.error ?? "The restore stopped."} />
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
  const password = usePassword();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [watch, setWatch] = useState<{ skip: number | undefined }>();
  const [ended, setEnded] = useState(false);
  const when = formatDateTime(snapshot.time);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setFailure(undefined);
    try {
      if (!(await password.check())) return;
      const before = await currentJob(community);
      await restoreSnapshot(community, snapshot.id);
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
        <span className={styles.dangerTitle}>
          <WarningCircleIcon size={18} aria-hidden="true" />
          {watch ? `Restoring Buzz to ${when}` : `Restore Buzz to ${when}?`}
        </span>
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
            Buzz goes offline for a few minutes and everyone is disconnected. A
            snapshot of everything as it is now is taken first, so you can undo
            this.
          </p>
          {password.field}
          <Failure message={failure} />
        </form>
      )}
    </Dialog>
  );
}

/** A restore already running when the page opened. */
export function RunningJobDialog({
  community,
  status,
  snapshot,
}: {
  community: string;
  status: JobStatus;
  snapshot: Snapshot | undefined;
}) {
  const [open, setOpen] = useState(true);
  const [result, setResult] = useState<JobStatus>();
  const when = snapshot ? ` to ${formatDateTime(snapshot.time)}` : "";
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      preventClose={!result}
      dismissOnOutsideClick={false}
      title={`Restoring Buzz${when}`}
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
          onEnd={(next) => {
            setResult(next);
            restoreEnded(next);
          }}
        />
      </div>
    </Dialog>
  );
}
