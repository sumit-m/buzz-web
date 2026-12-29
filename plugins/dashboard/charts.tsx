// The Dashboard's charts, drawn as inline SVG and CSS in the app's chart
// colours. Each mark carries its numbers in a native hover title.
import { Hint } from "../shared/Hint";
import type { CSSProperties, ReactNode } from "react";
import { formatChange } from "./format";
import styles from "./Dashboard.module.css";

export type Part = Readonly<{
  label: string;
  value: number;
  /** A CSS colour, a token. */
  color: string;
  /** The value as text, for the legend and hover. */
  text: string;
}>;

export const SERIES = {
  one: "var(--chart-series-1)",
  two: "var(--chart-series-2)",
  three: "var(--chart-series-3)",
  four: "var(--chart-series-4)",
  free: "var(--surface-inset)",
  other: "var(--border-primary)",
} as const;

export function Legend({ parts }: { parts: readonly Part[] }) {
  return (
    <ul className={`${styles.legend} text-caption`}>
      {parts.map((part) => (
        <li key={part.label}>
          <span
            className={styles.swatch}
            style={{ background: part.color }}
            aria-hidden
          />
          {part.label}
          <span className={styles.muted}>{part.text}</span>
        </li>
      ))}
    </ul>
  );
}

const RADIUS = 40;
const STROKE = 12;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** A ring split into `parts`, with `center` in its hole. */
export function Donut({
  parts,
  center,
  label,
}: {
  parts: readonly Part[];
  center: ReactNode;
  label: string;
}) {
  const total = parts.reduce((sum, part) => sum + Math.max(0, part.value), 0);
  let offset = 0;
  return (
    <div className={styles.donut}>
      <svg
        viewBox="0 0 100 100"
        role="img"
        aria-label={`${label}: ${parts.map((part) => `${part.label} ${part.text}`).join(", ")}`}
      >
        <circle
          cx={50}
          cy={50}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          style={{ stroke: SERIES.free }}
        />
        {total > 0 &&
          parts.map((part) => {
            const length = (Math.max(0, part.value) / total) * CIRCUMFERENCE;
            const start = offset;
            offset += length;
            if (length <= 0) return null;
            return (
              <circle
                key={part.label}
                cx={50}
                cy={50}
                r={RADIUS}
                fill="none"
                strokeWidth={STROKE}
                strokeDasharray={`${Math.max(length - 1, 0.5)} ${CIRCUMFERENCE}`}
                strokeDashoffset={-start}
                transform="rotate(-90 50 50)"
                style={{ stroke: part.color }}
              >
                <title>{`${part.label}: ${part.text}`}</title>
              </circle>
            );
          })}
      </svg>
      <div className={styles.donutCenter}>{center}</div>
    </div>
  );
}

const SPARK_BAR = 3;
const SPARK_GAP = 1;
const SPARK_HEIGHT = 24;

/** A bar a day, oldest first; a missing day draws nothing. */
export function Sparkline({
  values,
  label,
}: {
  values: readonly (number | null)[];
  label: string;
}) {
  const top = Math.max(0, ...values.map((value) => value ?? 0));
  return (
    <svg
      className={styles.sparkline}
      role="img"
      aria-label={label}
      width={values.length * (SPARK_BAR + SPARK_GAP) - SPARK_GAP}
      height={SPARK_HEIGHT}
    >
      {values.map((value, index) => {
        if (value === null) return null;
        const height =
          value > 0 && top > 0 ? Math.max(2, (value / top) * SPARK_HEIGHT) : 1;
        return (
          <rect
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed day slot
            key={index}
            x={index * (SPARK_BAR + SPARK_GAP)}
            y={SPARK_HEIGHT - height}
            width={SPARK_BAR}
            height={height}
            rx={1}
            style={{ fill: value > 0 ? SERIES.one : SERIES.other }}
          />
        );
      })}
    </svg>
  );
}

const COLUMN = 16;
const COLUMN_GAP = 4;
const COLUMNS_HEIGHT = 120;

export type Column = Readonly<{
  label: string;
  values: readonly number[];
}>;

/** A column a day, its `series` stacked from the baseline with a 2px gap. */
export function StackedColumns({
  columns,
  series,
  label,
}: {
  columns: readonly Column[];
  series: readonly { label: string; color: string }[];
  label: string;
}) {
  const top = Math.max(
    1,
    ...columns.map((column) => column.values.reduce((a, b) => a + b, 0)),
  );
  const width = columns.length * (COLUMN + COLUMN_GAP) - COLUMN_GAP;
  return (
    <svg
      className={styles.columns}
      viewBox={`0 0 ${Math.max(width, 1)} ${COLUMNS_HEIGHT}`}
      role="img"
      aria-label={label}
    >
      {columns.map((column, index) => {
        let y = COLUMNS_HEIGHT;
        const x = index * (COLUMN + COLUMN_GAP);
        const total = column.values.reduce((a, b) => a + b, 0);
        return (
          <g key={column.label}>
            <title>
              {`${column.label}: ${series
                .map((entry, at) => `${entry.label} ${column.values[at] ?? 0}`)
                .join(", ")}`}
            </title>
            <rect
              x={x}
              y={0}
              width={COLUMN}
              height={COLUMNS_HEIGHT}
              fill="transparent"
            />
            {total === 0 ? (
              <rect
                x={x}
                y={COLUMNS_HEIGHT - 1}
                width={COLUMN}
                height={1}
                style={{ fill: SERIES.other }}
              />
            ) : (
              column.values.map((value, at) => {
                if (value <= 0) return null;
                const height = Math.max(1, (value / top) * COLUMNS_HEIGHT);
                const above = y < COLUMNS_HEIGHT;
                y -= height;
                return (
                  <rect
                    key={series[at]?.label ?? at}
                    x={x}
                    y={y}
                    width={COLUMN}
                    height={Math.max(height - (above ? 2 : 0), 1)}
                    rx={2}
                    style={{ fill: series[at]?.color }}
                  />
                );
              })
            )}
          </g>
        );
      })}
    </svg>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** Messages by ISO weekday and two-hour slot (UTC), darker for more. */
export function Heatmap({
  cells,
}: {
  cells: readonly (readonly [number, number, number])[];
}) {
  const grid = new Map<string, number>();
  for (const [day, slot, count] of cells) grid.set(`${day}:${slot}`, count);
  const top = Math.max(1, ...cells.map((cell) => cell[2]));
  return (
    <div
      className={`${styles.heatmap} text-caption`}
      role="img"
      aria-label="Messages by weekday and time of day, UTC"
    >
      <span />
      {Array.from({ length: 12 }, (_, slot) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed time slot
        <span key={slot} className={styles.muted}>
          {slot % 3 === 0 ? String(slot * 2).padStart(2, "0") : ""}
        </span>
      ))}
      {WEEKDAYS.map((name, row) => (
        <HeatmapRow
          key={name}
          name={name}
          counts={Array.from(
            { length: 12 },
            (_, slot) => grid.get(`${row + 1}:${slot}`) ?? 0,
          )}
          top={top}
        />
      ))}
    </div>
  );
}

function HeatmapRow({
  name,
  counts,
  top,
}: {
  name: string;
  counts: readonly number[];
  top: number;
}) {
  return (
    <>
      <span className={styles.muted}>{name}</span>
      {counts.map((count, slot) => {
        const share = count > 0 ? Math.round(15 + (count / top) * 85) : 0;
        const style: CSSProperties = {
          background: share
            ? `color-mix(in oklab, ${SERIES.one} ${share}%, ${SERIES.free})`
            : SERIES.free,
        };
        const from = String(slot * 2).padStart(2, "0");
        const to = String(slot * 2 + 2).padStart(2, "0");
        return (
          <Hint
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed time slot
            key={slot}
            text={`${name} ${from}:00–${to}:00 UTC: ${count} messages`}
          >
            <span className={styles.heatCell} style={style} />
          </Hint>
        );
      })}
    </>
  );
}

export type BarRow = Readonly<{
  key: string;
  label: string;
  value: number;
  text: string;
  /** The change in percent, when there is a base. */
  change?: number | null;
}>;

/** A ranked list, each row a bar against the largest. */
export function BarList({
  rows,
  empty,
}: {
  rows: readonly BarRow[];
  empty: string;
}) {
  if (!rows.length)
    return <p className={`${styles.muted} text-body-sm`}>{empty}</p>;
  const top = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ol className={`${styles.barList} text-body-sm`}>
      {rows.map((row) => (
        <li key={row.key}>
          <span className={styles.barLabel}>
            <span className={styles.ellipsis}>{row.label}</span>
            <span className={styles.muted}>
              {row.text}
              {row.change != null && ` · ${formatChange(row.change)}`}
            </span>
          </span>
          <span className={styles.barTrack} aria-hidden>
            <span
              className={styles.barFill}
              style={{ width: `${Math.max(1, (row.value / top) * 100)}%` }}
            />
          </span>
        </li>
      ))}
    </ol>
  );
}

/** One horizontal bar split into `parts`, with a legend. */
export function StackedBar({
  parts,
  label,
}: {
  parts: readonly Part[];
  label: string;
}) {
  const total = parts.reduce((sum, part) => sum + Math.max(0, part.value), 0);
  return (
    <div className={styles.stack}>
      <div
        className={styles.stackBar}
        role="img"
        aria-label={`${label}: ${parts.map((part) => `${part.label} ${part.text}`).join(", ")}`}
      >
        {total > 0 &&
          parts.map((part) =>
            part.value > 0 ? (
              <Hint key={part.label} text={`${part.label}: ${part.text}`}>
                <span
                  style={{
                    flexGrow: part.value / total,
                    background: part.color,
                  }}
                />
              </Hint>
            ) : null,
          )}
      </div>
      <Legend parts={parts} />
    </div>
  );
}
