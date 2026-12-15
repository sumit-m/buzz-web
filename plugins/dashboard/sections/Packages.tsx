import { useState } from "react";
import {
  ArrowClockwiseIcon,
  ArrowUpIcon,
  CheckIcon,
  DownloadIcon,
  PackageIcon,
} from "../../../src/shared/design-system/icons";
import { Button } from "../../../src/shared/design-system/ui/Button";
import {
  checkPackages,
  type Packages,
  readDashboard,
  updatePackages,
} from "../client";
import { messageOf } from "../../shared/server-call";
import { currentJob, UpdateDialog } from "../dialogs";
import { formatAge } from "../format";
import { outdated, updates } from "../packages";
import styles from "../Dashboard.module.css";
import { Section } from "./parts";

export const PACKAGES_ID = "dashboard-packages";
const CHECK_POLL_MS = 1500;
const CHECK_WAIT_MS = 30_000;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Our released packages as installed and on GitHub, and one Update that
 * takes every newer release (buzz-server update), at once. */
export function PackagesSection({
  packages,
  origin,
  at,
  onChanged,
}: {
  packages: Packages;
  origin: string;
  at: number;
  onChanged(): void;
}) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [watch, setWatch] = useState<{
    skip: number | undefined;
    reload: boolean;
  }>();
  const [checking, setChecking] = useState(false);
  /** Refresh: asks the server to check GitHub, then waits for its newer
   * figures. */
  const checkNow = async () => {
    setChecking(true);
    setFailure(undefined);
    try {
      await checkPackages(origin);
      const before = packages.checked ?? 0;
      for (let waited = 0; waited < CHECK_WAIT_MS; waited += CHECK_POLL_MS) {
        await pause(CHECK_POLL_MS);
        const next = await readDashboard(origin).catch(() => undefined);
        if ((next?.packages?.checked ?? 0) > before) break;
      }
      onChanged();
    } catch (error) {
      setFailure(messageOf(error));
    } finally {
      setChecking(false);
    }
  };
  const newer = updates(packages);
  const reload = newer.some((row) => row.name === "web");
  const update = async () => {
    setPending(true);
    setFailure(undefined);
    try {
      const before = await currentJob(origin);
      await updatePackages(origin);
      setWatch({ skip: before?.started, reload });
    } catch (error) {
      setFailure(messageOf(error));
    } finally {
      setPending(false);
    }
  };
  return (
    <div id={PACKAGES_ID} className={styles.packagesSection}>
      <Section
        title="Packages"
        icon={<PackageIcon size={16} />}
        actions={
          <span className={styles.packagesActions}>
            {newer.length > 0 && (
              <span className={`${styles.updatesBadge} text-caption`}>
                {newer.length === 1 ? "1 update" : `${newer.length} updates`}
              </span>
            )}
            {packages.checked !== null && (
              <span className={`${styles.muted} text-caption`}>
                Checked {formatAge(at - packages.checked)}
              </span>
            )}
            <Button
              variant="ghost"
              size="sm"
              loading={checking}
              onClick={() => void checkNow()}
            >
              <ArrowClockwiseIcon size={14} aria-hidden="true" />
              Refresh
            </Button>
            <Button
              variant="subtle"
              size="sm"
              loading={pending}
              onClick={() => void update()}
            >
              <DownloadIcon size={14} aria-hidden="true" />
              Update
            </Button>
          </span>
        }
      >
        <table className={`${styles.packages} text-body-sm`}>
          <colgroup>
            <col className={styles.nameColumn} />
            <col />
            <col className={styles.latestColumn} />
            <col className={styles.statusColumn} />
          </colgroup>
          <thead className="text-caption">
            <tr>
              <th scope="col">Package</th>
              <th scope="col">Installed</th>
              <th scope="col" className={styles.latestColumn}>
                Latest
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {packages.rows.map((row) => {
              const behind = outdated(row);
              return (
                <tr
                  key={row.name}
                  data-installed={row.installed !== null || undefined}
                >
                  <th scope="row" className={styles.packageName}>
                    {row.name}
                  </th>
                  <td className={row.installed ? styles.tag : undefined}>
                    {row.installed ?? "Not installed"}
                  </td>
                  <td
                    className={`${styles.tag} ${styles.latestColumn}`}
                    data-tone={behind ? "warning" : undefined}
                  >
                    {row.latest ?? "—"}
                  </td>
                  <td>
                    {row.installed === null || row.latest === null ? (
                      "—"
                    ) : behind ? (
                      <span
                        className={styles.packageStatus}
                        data-tone="warning"
                      >
                        <ArrowUpIcon size={14} aria-hidden="true" />
                        Update available
                      </span>
                    ) : (
                      <span
                        className={styles.packageStatus}
                        data-tone="success"
                      >
                        <CheckIcon size={14} aria-hidden="true" />
                        Up to date
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {failure && (
          <p className={`${styles.danger} text-body-sm`} role="alert">
            {failure}
          </p>
        )}
      </Section>
      {watch && (
        <UpdateDialog
          community={origin}
          skip={watch.skip}
          reload={watch.reload}
          onClose={() => setWatch(undefined)}
          onUpdated={onChanged}
        />
      )}
    </div>
  );
}

/** Whether to show the section: buzz-server installed at least one. */
export const shown = (packages: Packages | null | undefined) =>
  packages?.rows.some((row) => row.installed !== null) ?? false;
