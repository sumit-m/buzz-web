// The snapshot menu's dialogs: download and restore the community (both ask
// for the password that locks the key in this browser), restore a Folder,
// and the progress of a restore as the server reports it.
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
  XCircleIcon,
} from "../../src/shared/design-system/icons";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { Field } from "../../src/shared/design-system/ui/Field";
import { Input } from "../../src/shared/design-system/ui/Input";
import { Select } from "../../src/shared/design-system/ui/Select";
import { refreshAttention } from "./attention";
import {
  type Community,
  downloadLink,
  type JobStatus,
  readJob,
  restoreCommunity,
  restoreFolder,
  type Snapshot,
  verifyPassword,
} from "./client";
import { formatBytes, formatDateTime } from "./format";
import styles from "./Dashboard.module.css";

const WRONG_PASSWORD = "That password doesn't match. Try again.";
const POLL_MS = 2000;

type JobKind = "restore" | "restore-folder";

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
  const size =
    snapshot.total === null ? "" : ` (${formatBytes(snapshot.total)})`;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={`Download the backup of ${formatDateTime(snapshot.time)}${size}`}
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
          This file isn't encrypted. It holds everything needed to run this
          community: every message, file and repository, the agents' private
          keys and sign-ins, and the server's secrets. Anyone who has it can
          read every conversation and act as your agents.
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

/** The steps of the `kind` job the server runs, read every 2 seconds until it
 * ends. Reports from before `skip` (the `started` of the job that ran before
 * this one was asked for) are an earlier job's. A failed read is the server
 * busy restoring, so it keeps asking. */
function JobProgress({
  community,
  kind,
  skip,
  initial,
  onEnd,
}: {
  community: string;
  kind: JobKind;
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
      if (next && next.job?.kind === kind && next.started !== skip) {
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
  }, [community, kind, skip, initial]);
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

/** A community restore ends with the page loaded afresh, Buzz back. */
function communityRestoreEnded(status: JobStatus) {
  refreshAttention();
  if (status.state === "done") location.reload();
}

export function RestoreDialog({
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
      await restoreCommunity(community, snapshot.id);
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
        watch
          ? `Restoring the community to ${when}`
          : `Restore the community to ${when}?`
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
            kind="restore"
            skip={watch.skip}
            onEnd={(status) => {
              setEnded(true);
              communityRestoreEnded(status);
            }}
          />
        </div>
      ) : (
        <form id={form} className={styles.dialogBody} onSubmit={submit}>
          <p className="text-body">
            Everything after that time is lost: messages, files, repositories,
            folder changes and new members. Buzz goes offline for a few minutes
            and everyone is disconnected.
          </p>
          <p className="text-body">
            A snapshot of the community as it is now is taken first, so you can
            undo this.
          </p>
          {password.field}
          <Failure message={failure} />
        </form>
      )}
    </Dialog>
  );
}

/** `#research · data` for each Folder, by its channel's name. */
function folderChoices(
  folders: Community["folders"],
  channels: Readonly<Record<string, string>> | null | undefined,
) {
  return folders.map(([name, channelId], index) => ({
    value: String(index),
    name,
    label: `#${channels?.[channelId] ?? channelId.slice(0, 8)} · ${name}`,
  }));
}

export function RestoreFolderDialog({
  community,
  snapshot,
  folders,
  channels,
  open,
  onClose,
}: {
  community: string;
  snapshot: Snapshot;
  folders: Community["folders"];
  channels: Readonly<Record<string, string>> | null | undefined;
  open: boolean;
  onClose(): void;
}) {
  const choices = folderChoices(folders, channels);
  const [choice, setChoice] = useState(choices[0]?.value ?? "");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [watch, setWatch] = useState<{ skip: number | undefined }>();
  const [result, setResult] = useState<JobStatus>();
  const start = async () => {
    const folder = choices.find((entry) => entry.value === choice)?.name;
    if (!folder) return;
    setPending(true);
    setFailure(undefined);
    try {
      const before = await currentJob(community);
      await restoreFolder(community, snapshot.id, folder);
      refreshAttention();
      setWatch({ skip: before?.started });
    } catch (error) {
      setFailure(messageOf(error));
    } finally {
      setPending(false);
    }
  };
  const done = result?.state === "done";
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={
        done
          ? `The files are restored in ${result.restoredTo ?? "the Folder"}`
          : `Restore a Folder from ${formatDateTime(snapshot.time)}`
      }
      description={
        done
          ? "Nothing is overwritten, and Buzz stays online."
          : watch
            ? undefined
            : "Its files come back in a new subfolder inside it. Nothing is overwritten, and Buzz stays online."
      }
      actions={
        watch ? (
          <Button variant={done ? "prominent" : "subtle"} onClick={onClose}>
            {done ? "Done" : "Close"}
          </Button>
        ) : (
          <>
            <Button variant="subtle" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="prominent"
              loading={pending}
              disabled={!choice}
              onClick={() => void start()}
            >
              Restore
            </Button>
          </>
        )
      }
    >
      {done ? null : watch ? (
        <div className={styles.dialogBody}>
          <JobProgress
            community={community}
            kind="restore-folder"
            skip={watch.skip}
            onEnd={(status) => {
              refreshAttention();
              setResult(status);
            }}
          />
        </div>
      ) : (
        <div className={styles.dialogBody}>
          {choices.length ? (
            <Select
              label="Folder"
              variant="field"
              value={choice}
              onValueChange={setChoice}
              groups={[{ label: "Folders", options: choices }]}
            />
          ) : (
            <p className={`${styles.muted} text-body-sm`}>
              This community has no Folders.
            </p>
          )}
          <Failure message={failure} />
        </div>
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
  const kind =
    status.job?.kind === "restore-folder" ? "restore-folder" : "restore";
  const when = snapshot ? ` to ${formatDateTime(snapshot.time)}` : "";
  const restored = kind === "restore-folder" && result?.state === "done";
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      preventClose={kind === "restore" && !result}
      dismissOnOutsideClick={false}
      title={
        restored
          ? `The files are restored in ${result.restoredTo ?? "the Folder"}`
          : kind === "restore"
            ? `Restoring the community${when}`
            : status.job?.kind === "restore-folder"
              ? `Restoring the Folder ${status.job.folder}`
              : "Restoring a Folder"
      }
      description={
        restored ? "Nothing is overwritten, and Buzz stays online." : undefined
      }
      actions={
        (kind === "restore-folder" || result) && (
          <Button
            variant={restored ? "prominent" : "subtle"}
            onClick={() => setOpen(false)}
          >
            {restored ? "Done" : "Close"}
          </Button>
        )
      }
    >
      {!restored && (
        <div className={styles.dialogBody}>
          <JobProgress
            community={community}
            kind={kind}
            skip={undefined}
            initial={status}
            onEnd={(next) => {
              setResult(next);
              if (kind === "restore") communityRestoreEnded(next);
              else refreshAttention();
            }}
          />
        </div>
      )}
    </Dialog>
  );
}
