import { Hint } from "../shared/Hint";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { agentTarget } from "../../src/bundled/agents/routes";
import type { OpenTarget } from "../../src/features/navigation/targets";
import { WarningCircleIcon } from "../../src/shared/design-system/icons";
import { Button } from "../../src/shared/design-system/ui/Button";
import { EmptyState } from "../../src/shared/design-system/ui/EmptyState";
import { Header } from "../../src/shared/design-system/ui/Header";
import { LoadingRegion } from "../../src/shared/design-system/ui/LoadingRegion";
import { useAgentTabMemory } from "../../web/app/agent-tab-memory";
import type { CommunityReader } from "../../src/features/communities/service";
import { communityOrigin } from "../../web/app/community";
import { type Dashboard, type JobStatus, readDashboard } from "./client";
import { messageOf, ServerError } from "../shared/server-call";
import { RunningJobDialog } from "./dialogs";
import { formatAge, formatDateTime } from "./format";
import { ServerIcon } from "../../src/shared/design-system/icons";
import { ActivitySection } from "./sections/Activity";
import { AgentsSection } from "./sections/Agents";
import { BackupSection } from "./sections/Backup";
import { PACKAGES_ID, PackagesSection, shown } from "./sections/Packages";
import { updates } from "./packages";
import { CommunitySection } from "./sections/Community";
import { ServerSection } from "./sections/Server";
import { StorageSection } from "./sections/Storage";
import styles from "./Dashboard.module.css";
import { LoadingSpinner } from "../shared/LoadingSpinner";

const REFRESH_MS = 60_000;
const AGE_TICK_MS = 5_000;
const RUNTIME_TAB = "agent:type:runtime";

/** A restore that was running when the page loaded. */
/** A restore or an update the server is running, to follow on load. */
function runningJob(job: JobStatus | null | undefined) {
  return job?.state === "running" && job.job ? job : undefined;
}

export function createDashboardPage(deps: {
  reader: Pick<CommunityReader, "subscribe" | "snapshot">;
  open: (target: OpenTarget) => void;
}) {
  return function DashboardPage() {
    const origin = useSyncExternalStore(deps.reader.subscribe, communityOrigin);
    const memory = useAgentTabMemory();
    const [dashboard, setDashboard] = useState<Dashboard>();
    const [error, setError] = useState<Error>();
    const [loading, setLoading] = useState(false);
    const [restore, setRestore] = useState<JobStatus>();
    const request = useRef(0);
    const seenJob = useRef(false);
    const current = useRef(origin);
    current.current = origin;

    const load = useCallback(async () => {
      // A callback from before a community switch must not load the old
      // community, or cancel the new one's load.
      if (origin !== current.current) return;
      const id = ++request.current;
      setLoading(true);
      try {
        const next = await readDashboard(origin);
        if (id !== request.current) return;
        setDashboard(next);
        setError(undefined);
        if (!seenJob.current) {
          seenJob.current = true;
          setRestore(
            next.job?.job?.kind === "download"
              ? undefined
              : runningJob(next.job),
          );
        }
      } catch (failure) {
        if (id !== request.current) return;
        setError(
          failure instanceof Error ? failure : new Error(messageOf(failure)),
        );
      } finally {
        if (id === request.current) setLoading(false);
      }
    }, [origin]);

    useEffect(() => {
      setDashboard(undefined);
      setError(undefined);
      seenJob.current = false;
      void load();
      const timer = setInterval(() => void load(), REFRESH_MS);
      return () => {
        clearInterval(timer);
        request.current++;
      };
    }, [load]);

    const openAgent = (pubkey: string) => {
      if (memory) memory.current = RUNTIME_TAB;
      deps.open(agentTarget(pubkey));
    };

    if (!dashboard)
      return (
        <div className={styles.page}>
          {error ? (
            <EmptyState
              icon={<WarningCircleIcon size={20} />}
              title={
                error instanceof ServerError && error.status === 403
                  ? "Only the community's owner can see the Dashboard"
                  : "Unable to load the Dashboard"
              }
              description={error.message}
              action={
                <Button
                  variant="subtle"
                  loading={loading}
                  onClick={() => void load()}
                >
                  Retry
                </Button>
              }
            />
          ) : (
            <LoadingRegion
              pending
              label={
                <>
                  <LoadingSpinner />
                  Loading Dashboard…
                </>
              }
            >
              <div className={styles.placeholder} />
            </LoadingRegion>
          )}
        </div>
      );

    const { backups, packages } = dashboard;
    const backupsOff = backups !== undefined && !backups.enabled;
    const packagesShown = dashboard.serverOwner && shown(packages);
    const newer = packagesShown ? updates(packages).length : 0;
    return (
      <div className={styles.page}>
        <Header
          level={1}
          icon={<ServerIcon size={20} />}
          title={
            <span className={styles.titleRow}>
              Dashboard
              {backupsOff && (
                <span className={`${styles.offBadge} text-caption`}>
                  Backups turned off
                </span>
              )}
              {newer > 0 && (
                <a
                  href={`#${PACKAGES_ID}`}
                  className={`${styles.updatesBadge} text-caption`}
                >
                  {newer === 1 ? "1 update" : `${newer} updates`}
                </a>
              )}
            </span>
          }
          subtitle={dashboard.host}
          actions={<Updated at={dashboard.at} />}
        />
        {error && (
          <p
            className={`${styles.danger} ${styles.notice} text-body-sm`}
            role="alert"
          >
            {error.message}
            <Button variant="ghost" size="sm" onClick={() => void load()}>
              Retry
            </Button>
          </p>
        )}
        {dashboard.community.errors.length > 0 && (
          <p className={`${styles.warning} ${styles.notice} text-body-sm`}>
            Unable to gather some metrics:{" "}
            {dashboard.community.errors.join("; ")}
          </p>
        )}
        <ServerSection dashboard={dashboard} />
        {packagesShown && packages && (
          <PackagesSection
            packages={packages}
            origin={origin}
            at={dashboard.at}
            onChanged={() => void load()}
          />
        )}
        <CommunitySection community={dashboard.community} />
        <ActivitySection figures={dashboard.community.figures} />
        <AgentsSection
          agents={dashboard.community.agents}
          at={dashboard.at}
          openAgent={openAgent}
        />
        <StorageSection dashboard={dashboard} />
        {dashboard.serverOwner && backups && (
          <BackupSection
            backups={backups}
            communities={dashboard.communities ?? [dashboard.host]}
            origin={origin}
            at={dashboard.at}
            onChanged={() => void load()}
          />
        )}
        {restore && (
          <RunningJobDialog
            community={origin}
            status={restore}
            snapshot={backups?.snapshots.find(
              (entry) => entry.id === restore.job?.snapshot,
            )}
            onUpdated={() => void load()}
          />
        )}
      </div>
    );
  };
}

/** How old the collector's figures are; the page reads new ones every
 * minute, as the collector gathers them. */
function Updated({ at }: { at: number }) {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() / 1000), AGE_TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return (
    <Hint text={formatDateTime(at)}>
      <span className={`${styles.updated} text-caption`}>
        Updated {formatAge(now - at)}
      </span>
    </Hint>
  );
}
