import { useRef, useState } from "react";
import {
  ArchiveIcon,
  BoxArrowUpIcon,
  CheckCircleIcon,
  DotsThreeIcon,
  XCircleIcon,
} from "../../../src/shared/design-system/icons";
import { Button } from "../../../src/shared/design-system/ui/Button";
import { IconButton } from "../../../src/shared/design-system/ui/IconButton";
import {
  MenuItem,
  MenuPopup,
  MenuRoot,
  MenuTrigger,
} from "../../../src/shared/design-system/ui/Menu";
import { Switch } from "../../../src/shared/design-system/ui/Switch";
import { refreshAttention } from "../attention";
import { type Backups, type Snapshot, switchBackups } from "../client";
import { readBackupFile } from "../backup-file";
import { DownloadDialog, RestoreDialog, RestoreFileDialog } from "../dialogs";
import { messageOf } from "../../shared/server-call";
import {
  formatBytes,
  formatBytesOf,
  formatDate,
  formatDateTime,
  formatDuration,
  formatWhen,
} from "../format";
import styles from "../Dashboard.module.css";
import { Section, Tile, Tiles, type Tone } from "./parts";

const NEWEST = 4;
const RESTORE_TEST_DAYS = 90;

const capitalized = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

type Action = Readonly<{
  kind: "download" | "restore";
  snapshot: Snapshot;
  key: number;
}>;

function lastRun(
  backups: Backups,
  newest: Snapshot | undefined,
  at: number,
): { value: string; tone: Tone; detail?: string } {
  const { result, started, finished } = backups.lastRun;
  const took =
    started !== null && finished !== null
      ? ` · ${formatDuration(finished - started)}`
      : "";
  if (result === "success")
    return {
      value: `Succeeded${took}`,
      tone: undefined,
      ...(finished !== null && {
        detail: capitalized(formatWhen(finished, at)),
      }),
    };
  if (result === "failed")
    return {
      value: `Failed${took}`,
      tone: "danger",
      ...(finished !== null && {
        detail: capitalized(formatWhen(finished, at)),
      }),
    };
  if (result === "running")
    return {
      value: "Running",
      tone: undefined,
      ...(started !== null && { detail: `Since ${formatWhen(started, at)}` }),
    };
  // Runs from before the server's backup unit left only their snapshots.
  if (newest)
    return {
      value: "Succeeded",
      tone: undefined,
      detail: capitalized(formatWhen(newest.time, at)),
    };
  return { value: "Not run yet", tone: undefined };
}

function restoreTest(
  restored: number | null,
  at: number,
): { value: string; tone: Tone } {
  if (restored === null) return { value: "Never", tone: "warning" };
  return {
    value: formatDate(restored),
    tone: at - restored > RESTORE_TEST_DAYS * 86_400 ? "warning" : undefined,
  };
}

export function BackupSection({
  backups,
  communities,
  origin,
  at,
  onChanged,
}: {
  backups: Backups;
  /** Every community on this server: a restore puts back all of them. */
  communities: readonly string[];
  /** The community's relay origin, for the client. */
  origin: string;
  at: number;
  onChanged(): void;
}) {
  const [switching, setSwitching] = useState<boolean>();
  const [failure, setFailure] = useState<string>();
  const [showAll, setShowAll] = useState(false);
  const [action, setAction] = useState<Action>();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<{
    file: File;
    time: number;
    key: number;
  }>();
  const [fileOpen, setFileOpen] = useState(false);
  const chooser = useRef<HTMLInputElement>(null);
  const snapshots = [...backups.snapshots].sort((a, b) => b.time - a.time);
  const shown = showAll ? snapshots : snapshots.slice(0, NEWEST);
  // The newest nightly run's snapshot; a restore's safety snapshot isn't one.
  const newest = snapshots.find(
    (snapshot) => !snapshot.tags.includes("before-restore"),
  );
  const enabled = switching ?? backups.enabled;
  const ran =
    backups.lastRun.finished ?? backups.lastRun.started ?? newest?.time ?? null;
  const run = lastRun(backups, newest, at);
  const test = restoreTest(backups.restored, at);

  const toggle = async (next: boolean) => {
    setSwitching(next);
    setFailure(undefined);
    try {
      await switchBackups(origin, next);
      refreshAttention();
      onChanged();
    } catch (error) {
      setFailure(messageOf(error));
    } finally {
      setSwitching(undefined);
    }
  };
  const act = (kind: Action["kind"], snapshot: Snapshot) => {
    setAction({ kind, snapshot, key: Date.now() });
    setOpen(true);
  };
  const close = () => setOpen(false);
  const pickFile = () => chooser.current?.click();
  /** A backup file to restore from, checked here before anything is sent. */
  const choose = async (file: File | undefined) => {
    if (chooser.current) chooser.current.value = "";
    if (!file) return;
    setFailure(undefined);
    try {
      const { time } = await readBackupFile(file);
      setPicked({ file, time, key: Date.now() });
      setFileOpen(true);
    } catch (error) {
      setFileOpen(false);
      setFailure(messageOf(error));
    }
  };

  return (
    <Section title="Backup" icon={<ArchiveIcon size={16} />}>
      <div className={styles.switchRow}>
        <Switch
          aria-label="Nightly backups"
          checked={enabled}
          disabled={switching !== undefined}
          onCheckedChange={(next) => void toggle(next)}
        />
        <span
          className={styles.switchIcon}
          data-tone={enabled ? "success" : "danger"}
        >
          {enabled ? (
            <CheckCircleIcon size={18} aria-hidden="true" />
          ) : (
            <XCircleIcon size={18} aria-hidden="true" />
          )}
        </span>
        <span className={styles.switchCopy}>
          <span className="text-label">
            {enabled ? "Nightly backups are on" : "Nightly backups are off"}
          </span>
          <span className={`${styles.muted} text-caption`}>
            {enabled
              ? `Runs nightly at 03:30 UTC.${
                  ran !== null
                    ? ` Last run ${formatWhen(ran, at)}${
                        newest?.added != null
                          ? `, ${formatBytes(newest.added)} added`
                          : ""
                      }.`
                    : ""
                }`
              : `${
                  backups.offSince !== null
                    ? `Off since ${formatDate(backups.offSince)}.`
                    : "Off."
                } Nothing is being backed up.`}
          </span>
        </span>
      </div>
      {failure && (
        <p className={`${styles.danger} text-body-sm`} role="alert">
          {failure}
        </p>
      )}
      <Tiles>
        <Tile
          label="Last run"
          value={run.value}
          tone={run.tone}
          detail={run.detail}
        />
        <Tile
          label="Next run"
          value={
            !enabled
              ? "Off"
              : backups.nextRun !== null
                ? capitalized(formatWhen(backups.nextRun, at))
                : "Nightly at 03:30 UTC"
          }
        />
        <Tile label="Restore test" value={test.value} tone={test.tone} />
        <Tile
          label="Backup volume"
          value={
            backups.volume
              ? formatBytesOf(backups.volume[1], backups.volume[0])
              : "Unknown"
          }
        />
      </Tiles>
      {snapshots.length ? (
        <div className={styles.tableWrap}>
          <table className={`${styles.table} text-body-sm`}>
            <thead className="text-caption">
              <tr>
                <th>Snapshot</th>
                <th>Kept as</th>
                <th>Added</th>
                <th>Total</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((snapshot) => (
                <tr key={snapshot.id}>
                  <td>{formatDateTime(snapshot.time)}</td>
                  <td>{snapshot.keptAs || "—"}</td>
                  <td>
                    {snapshot.added === null
                      ? "—"
                      : formatBytes(snapshot.added)}
                  </td>
                  <td>
                    {snapshot.total === null
                      ? "—"
                      : formatBytes(snapshot.total)}
                  </td>
                  <td data-numeric>
                    <MenuRoot>
                      <MenuTrigger
                        render={
                          <IconButton
                            variant="outline"
                            size="sm"
                            aria-label={`Snapshot of ${formatDateTime(snapshot.time)}`}
                            icon={<DotsThreeIcon size={16} />}
                          />
                        }
                      />
                      <MenuPopup align="end" size="compact">
                        <MenuItem onClick={() => act("download", snapshot)}>
                          Download
                        </MenuItem>
                        <MenuItem
                          tone="danger"
                          onClick={() => act("restore", snapshot)}
                        >
                          Restore
                        </MenuItem>
                      </MenuPopup>
                    </MenuRoot>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={`${styles.muted} text-body-sm`}>No snapshots yet.</p>
      )}
      <div className={styles.listActions}>
        {snapshots.length > NEWEST && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowAll(!showAll)}
          >
            {showAll
              ? "Show only the newest"
              : `Show all ${snapshots.length} snapshots`}
          </Button>
        )}
        <span className={styles.listActionEnd}>
          <Button size="sm" variant="outline" onClick={pickFile}>
            <BoxArrowUpIcon size={16} aria-hidden="true" />
            Restore from file
          </Button>
        </span>
        <input
          ref={chooser}
          type="file"
          accept=".tar,application/x-tar"
          hidden
          onChange={(event) => void choose(event.currentTarget.files?.[0])}
        />
      </div>
      {picked && (
        <RestoreFileDialog
          key={picked.key}
          community={origin}
          communities={communities}
          file={picked.file}
          time={picked.time}
          open={fileOpen}
          onChange={pickFile}
          onClose={() => setFileOpen(false)}
        />
      )}
      {action?.kind === "download" && (
        <DownloadDialog
          key={action.key}
          community={origin}
          snapshot={action.snapshot}
          open={open}
          onClose={close}
        />
      )}
      {action?.kind === "restore" && (
        <RestoreDialog
          key={action.key}
          community={origin}
          communities={communities}
          snapshot={action.snapshot}
          open={open}
          onClose={close}
        />
      )}
    </Section>
  );
}
