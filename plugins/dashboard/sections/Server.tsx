import type { Dashboard, Split } from "../client";
import { Donut, Legend, type Part, SERIES } from "../charts";
import { formatBytes, formatBytesOf, formatDuration } from "../format";
import { ServerIcon } from "../../../src/shared/design-system/icons";
import styles from "../Dashboard.module.css";
import { Section, Tile, Tiles } from "./parts";

const CERT_WARN_DAYS = 14;

const cores = (thousandths: number) => {
  const value = thousandths / 1000;
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} cores`;
};

function parts(split: Split, text: (value: number) => string): Part[] {
  const free = Math.max(0, split.total - split.buzz - split.other);
  return [
    {
      label: "Buzz",
      value: split.buzz,
      color: SERIES.one,
      text: text(split.buzz),
    },
    {
      label: "Other",
      value: split.other,
      color: SERIES.two,
      text: text(split.other),
    },
    { label: "Free", value: free, color: SERIES.free, text: text(free) },
  ];
}

function Gauge({
  name,
  split,
  text,
  usedOf,
}: {
  name: string;
  split: Split;
  text: (value: number) => string;
  usedOf: string;
}) {
  const used =
    split.total > 0 ? ((split.buzz + split.other) / split.total) * 100 : 0;
  return (
    <figure className={styles.gauge}>
      <Donut
        label={name}
        parts={parts(split, text)}
        center={<span className={styles.value}>{Math.round(used)}%</span>}
      />
      <figcaption className="text-caption">
        <span className="text-label-sm">{name}</span>
        <span className={styles.muted}>{usedOf}</span>
      </figcaption>
    </figure>
  );
}

function certificate(expiry: number | null, at: number) {
  if (expiry === null)
    return { value: "Renews automatically", tone: undefined };
  const days = Math.floor((expiry - at) / 86_400);
  if (days < 0) return { value: "Expired", tone: "danger" as const };
  return {
    value: `Expires in ${days} ${days === 1 ? "day" : "days"}`,
    tone: days <= CERT_WARN_DAYS ? ("warning" as const) : undefined,
  };
}

export function ServerSection({ dashboard }: { dashboard: Dashboard }) {
  const { server, at } = dashboard;
  const used = (split: Split) => split.buzz + split.other;
  const cert = certificate(dashboard.community.certExpiry, at);
  return (
    <Section title="Server" icon={<ServerIcon size={16} />}>
      <div className={styles.gauges}>
        <Gauge
          name="Memory"
          split={server.memory}
          text={formatBytes}
          usedOf={`${formatBytesOf(used(server.memory), server.memory.total)} used`}
        />
        <Gauge
          name="CPU, 5-minute average"
          split={server.cpu}
          text={cores}
          usedOf={`${(used(server.cpu) / 1000).toFixed(1)} of ${cores(server.cpu.total)}`}
        />
        <Gauge
          name="Disk"
          split={server.disk}
          text={formatBytes}
          usedOf={`${formatBytesOf(used(server.disk), server.disk.total)} used`}
        />
      </div>
      <Legend
        parts={[
          { label: "Buzz", value: 0, color: SERIES.one, text: "" },
          { label: "Other", value: 0, color: SERIES.two, text: "" },
          { label: "Free", value: 0, color: SERIES.free, text: "" },
        ]}
      />
      <Tiles>
        <Tile label="Uptime" value={formatDuration(server.uptimeSecs)} />
        <Tile
          label="OS updates"
          value={
            server.updates === null
              ? "Unknown"
              : server.updates === 0
                ? "Up to date"
                : `${server.updates} pending`
          }
          detail={
            server.updates && server.securityUpdates !== null
              ? `${server.securityUpdates} security`
              : undefined
          }
          tone={server.securityUpdates ? "warning" : undefined}
        />
        <Tile
          label="Reboot"
          value={server.rebootRequired ? "Needed" : "Not needed"}
          tone={server.rebootRequired ? "warning" : undefined}
        />
        <Tile label="HTTPS certificate" value={cert.value} tone={cert.tone} />
      </Tiles>
    </Section>
  );
}
