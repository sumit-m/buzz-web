import type { ReactNode } from "react";
import { ChartBarIcon } from "../../../src/shared/design-system/icons";
import {
  type BarRow,
  BarList,
  Heatmap,
  Legend,
  SERIES,
  Sparkline,
  StackedColumns,
} from "../charts";
import type { Figures } from "../client";
import {
  changePercent,
  formatCount,
  formatDate,
  formatDuration,
} from "../format";
import styles from "../Dashboard.module.css";
import { Change, Empty, Section } from "./parts";

const WINDOW = 30;
const TOP = 5;

type Day = Figures["days"][number];

const sum = (days: readonly Day[], pick: (day: Day) => number) =>
  days.reduce((total, day) => total + pick(day), 0);
const messages = (day: Day) => day[1] + day[2];
const failedRate = (days: readonly Day[]) => {
  const turns = sum(days, (day) => day[4]);
  return turns ? (sum(days, (day) => day[5]) / turns) * 100 : null;
};

function Trend({
  label,
  value,
  change,
  values,
}: {
  label: string;
  value: string;
  change: ReactNode;
  values: readonly (number | null)[];
}) {
  return (
    <div className={styles.stat}>
      <span className={`${styles.muted} text-caption`}>{label}</span>
      <span className={styles.value}>{value}</span>
      <span className="text-caption">{change}</span>
      <Sparkline values={values} label={`${label} a day, last 30 days`} />
    </div>
  );
}

/** The failed share's change, in percentage points. */
function Points({
  now,
  before,
}: {
  now: number | null;
  before: number | null;
}) {
  if (now === null || before === null)
    return <span className={styles.muted}>No earlier metrics</span>;
  const diff = Math.round((now - before) * 10) / 10;
  if (diff === 0) return <span>0 pts</span>;
  return (
    <span data-tone={diff < 0 ? "success" : "danger"}>
      {`${diff > 0 ? "+" : "−"}${Math.abs(diff).toFixed(1)} pts`}
    </span>
  );
}

function ranked(
  rows: readonly (readonly [string, string, number, number])[] | null,
  label: (name: string) => string,
): BarRow[] {
  return (rows ?? [])
    .filter((row) => row[2] > 0)
    .slice(0, TOP)
    .map(([key, name, now, before]) => ({
      key,
      label: label(name),
      value: now,
      text: formatCount(now),
      change: changePercent(now, before),
    }));
}

export function ActivitySection({ figures }: { figures: Figures | null }) {
  if (!figures)
    return (
      <Section title="Activity, last 30 days" icon={<ChartBarIcon size={16} />}>
        <Empty>The community's metrics are not available right now.</Empty>
      </Section>
    );
  const days = figures.days ?? [];
  const now = days.slice(-WINDOW);
  const before = days.slice(-2 * WINDOW, -WINDOW);
  const hasBefore = before.length > 0;
  const total = sum(now, messages);
  const turns = sum(now, (day) => day[4]);
  const [active, activeBefore] = figures.active;
  const [reply, replyBefore] = figures.firstReply;
  const failed = failedRate(now);
  const agentRows: BarRow[] = [...(figures.agentTurns ?? [])]
    .filter((row) => row[2] > 0)
    .sort((a, b) => b[2] - a[2])
    .slice(0, TOP)
    .map(([key, name, turnsNow, turnsBefore]) => ({
      key,
      label: name,
      value: turnsNow,
      text: `${formatCount(turnsNow)} turns`,
      change: changePercent(turnsNow, turnsBefore),
    }));
  const heatmap = figures.heatmap ?? [];
  return (
    <Section title="Activity, last 30 days" icon={<ChartBarIcon size={16} />}>
      <div className={styles.trends}>
        <Trend
          label="Messages"
          value={formatCount(total)}
          change={
            <Change
              percent={
                hasBefore ? changePercent(total, sum(before, messages)) : null
              }
            />
          }
          values={now.map(messages)}
        />
        <Trend
          label="Active members"
          value={active === null ? "—" : formatCount(active)}
          change={<Change percent={changePercent(active, activeBefore)} />}
          values={now.map((day) => day[3])}
        />
        <Trend
          label="Agent turns"
          value={formatCount(turns)}
          change={
            <Change
              percent={
                hasBefore
                  ? changePercent(
                      turns,
                      sum(before, (day) => day[4]),
                    )
                  : null
              }
            />
          }
          values={now.map((day) => day[4])}
        />
        <Trend
          label="Agent first reply"
          value={reply === null ? "—" : formatDuration(reply)}
          change={
            <Change percent={changePercent(reply, replyBefore)} lowerIsBetter />
          }
          values={now.map((day) => day[6])}
        />
        <Trend
          label="Failed turns"
          value={failed === null ? "—" : `${failed.toFixed(1)}%`}
          change={<Points now={failed} before={failedRate(before)} />}
          values={now.map((day) => (day[4] ? (day[5] / day[4]) * 100 : null))}
        />
      </div>

      <div className={styles.group}>
        <h4 className="text-label-sm">Messages per day</h4>
        {total ? (
          <>
            <StackedColumns
              label="Messages per day, people and agents, last 30 days"
              series={[
                { label: "People", color: SERIES.one },
                { label: "Agents", color: SERIES.two },
              ]}
              columns={now.map((day) => ({
                label: formatDate(day[0]),
                values: [day[1], day[2]],
              }))}
            />
            <div className={`${styles.axis} text-caption`}>
              <span>{now[0] && formatDate(now[0][0])}</span>
              <span>{now.at(-1) && formatDate(now.at(-1)?.[0] ?? 0)}</span>
            </div>
            <Legend
              parts={[
                {
                  label: "People",
                  value: 0,
                  color: SERIES.one,
                  text: formatCount(sum(now, (day) => day[1])),
                },
                {
                  label: "Agents",
                  value: 0,
                  color: SERIES.two,
                  text: formatCount(sum(now, (day) => day[2])),
                },
              ]}
            />
          </>
        ) : (
          <Empty>No messages in the last 30 days.</Empty>
        )}
      </div>

      {heatmap.length > 0 && (
        <div className={styles.group}>
          <h4 className="text-label-sm">When the community is active (UTC)</h4>
          <Heatmap cells={heatmap} />
        </div>
      )}

      <div className={styles.columnsOf3}>
        <div className={styles.group}>
          <h4 className="text-label-sm">Top members</h4>
          <BarList
            rows={ranked(figures.topMembers, (name) => name)}
            empty="No messages yet."
          />
        </div>
        <div className={styles.group}>
          <h4 className="text-label-sm">Top channels</h4>
          <BarList
            rows={ranked(figures.topChannels, (name) => `#${name}`)}
            empty="No messages yet."
          />
        </div>
        <div className={styles.group}>
          <h4 className="text-label-sm">Top agents</h4>
          <BarList rows={agentRows} empty="No agent turns yet." />
        </div>
      </div>
    </Section>
  );
}
