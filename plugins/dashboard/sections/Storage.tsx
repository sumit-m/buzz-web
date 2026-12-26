import { FilesIcon } from "../../../src/shared/design-system/icons";
import { BarList, type BarRow, type Part, SERIES, StackedBar } from "../charts";
import type { Dashboard } from "../client";
import { formatBytes, formatBytesOf } from "../format";
import styles from "../Dashboard.module.css";
import { Section, Tile, Tiles } from "./parts";

const TOP = 5;
const MONTH = 30 * 86_400;

/** The parts of the disk, in the bar's order. Past the four chart colours,
 * a part takes a lighter step of one, and the legend names each. */
const PARTS = [
  ["database", "Database", SERIES.one],
  ["media", "Media", SERIES.two],
  ["git", "Git", SERIES.three],
  ["folders", "Folders", SERIES.four],
  [
    "workspaces",
    "Agent workspaces",
    `color-mix(in oklab, ${SERIES.one} 50%, ${SERIES.free})`,
  ],
  [
    "backups",
    "Backups",
    `color-mix(in oklab, ${SERIES.two} 50%, ${SERIES.free})`,
  ],
] as const;

/** Growth over the last 30 days of `history` ([Unix s, used] a day). */
function growth(history: Dashboard["storage"]["history"]) {
  const last = history.at(-1);
  if (!last) return null;
  const from = history.find((entry) => entry[0] >= last[0] - MONTH);
  if (!from || from === last) return null;
  return {
    bytes: last[1] - from[1],
    days: Math.round((last[0] - from[0]) / 86_400),
  };
}

const top = (
  rows: readonly (readonly [string, number])[],
  label = (name: string) => name,
): BarRow[] =>
  [...rows]
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP)
    .map(([name, bytes]) => ({
      key: name,
      label: label(name),
      value: bytes,
      text: formatBytes(bytes),
    }));

export function StorageSection({ dashboard }: { dashboard: Dashboard }) {
  const { storage, community } = dashboard;
  const [total, used] = storage.disk;
  const known = PARTS.reduce(
    (sum, [key]) => sum + (storage.parts[key] ?? 0),
    0,
  );
  const other = Math.max(0, used - known);
  const free = Math.max(0, total - used);
  const parts: Part[] = [
    ...PARTS.map(([key, label, color]) => {
      const value = storage.parts[key] ?? 0;
      return { label, value, color, text: formatBytes(value) };
    }),
    {
      label: "Other",
      value: other,
      color: SERIES.other,
      text: formatBytes(other),
    },
    { label: "Free", value: free, color: SERIES.free, text: formatBytes(free) },
  ];
  const grew = growth(storage.history);
  const channels = community.figures?.channels;
  return (
    <Section title="Storage" icon={<FilesIcon size={16} />}>
      <StackedBar parts={parts} label="Disk" />
      <Tiles>
        <Tile label="Disk" value={`${formatBytesOf(used, total)} used`} />
        <Tile
          label={
            grew && grew.days < 30
              ? `Growth in ${grew.days} days`
              : "Growth in 30 days"
          }
          value={
            grew
              ? `${grew.bytes < 0 ? "−" : "+"}${formatBytes(Math.abs(grew.bytes))}`
              : "Not enough history yet"
          }
        />
        <Tile
          label="Days until the disk is full"
          value={
            storage.daysLeft === null
              ? grew
                ? "Not filling up"
                : "Not enough history yet"
              : `${Math.floor(storage.daysLeft)} days`
          }
          tone={
            storage.daysLeft !== null && storage.daysLeft < 30
              ? "warning"
              : undefined
          }
        />
      </Tiles>
      <div className={styles.columnsOf3}>
        <div className={styles.group}>
          <h4 className="text-label-sm">Largest repositories</h4>
          <BarList
            rows={top(community.repositories)}
            empty="No repositories yet."
          />
        </div>
        <div className={styles.group}>
          <h4 className="text-label-sm">Largest Folders</h4>
          <BarList
            rows={top(
              community.folders.map(([name, channelId, bytes]) => [
                `#${channels?.[channelId] ?? channelId.slice(0, 8)} · ${name}`,
                bytes,
              ]),
            )}
            empty="No Folders yet."
          />
        </div>
        <div className={styles.group}>
          <h4 className="text-label-sm">Channels by media</h4>
          <BarList
            rows={top(
              (community.figures?.mediaByChannel ?? []).map(
                ([, name, bytes]) => [name, bytes],
              ),
              (name) => `#${name}`,
            )}
            empty="No media yet."
          />
        </div>
      </div>
    </Section>
  );
}
