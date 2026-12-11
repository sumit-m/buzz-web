// The Dashboard's metrics as text: sizes, UTC dates, durations and changes.

const UNITS = ["KB", "MB", "GB", "TB"] as const;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
const DAY = 86_400;

function scaled(bytes: number, unit: number) {
  const value = bytes / 1024 ** (unit + 1);
  return value < 10 ? value.toFixed(1) : String(Math.round(value));
}

function unitOf(bytes: number) {
  let unit = 0;
  while (unit < UNITS.length - 1 && bytes >= 1024 ** (unit + 2)) unit++;
  return unit;
}

/** "512 B", "4.2 KB", "42 MB", "1.2 GB": one decimal below 10. */
export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  const unit = unitOf(bytes);
  return `${scaled(bytes, unit)} ${UNITS[unit]}`;
}

/** "1.4 of 100 GB", or "35 GB of 1.0 TB" when the units differ. */
export function formatBytesOf(used: number, total: number) {
  if (total < 1024 || used < 1024 || unitOf(used) !== unitOf(total))
    return `${formatBytes(used)} of ${formatBytes(total)}`;
  const unit = unitOf(total);
  return `${scaled(used, unit)} of ${scaled(total, unit)} ${UNITS[unit]}`;
}

const pad = (value: number) => String(value).padStart(2, "0");

/** "30 Nov 2026", in UTC. */
export function formatDate(unix: number) {
  const at = new Date(unix * 1000);
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;
}

/** "03:30 UTC". */
export function formatTime(unix: number) {
  const at = new Date(unix * 1000);
  return `${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())} UTC`;
}

/** "30 Nov 2026, 03:30 UTC". */
export function formatDateTime(unix: number) {
  return `${formatDate(unix)}, ${formatTime(unix)}`;
}

/** "today at 03:34 UTC", "tomorrow at …", "yesterday at …", else the date. */
export function formatWhen(unix: number, now: number) {
  const days = Math.floor(unix / DAY) - Math.floor(now / DAY);
  const word =
    days === 0
      ? "today"
      : days === 1
        ? "tomorrow"
        : days === -1
          ? "yesterday"
          : undefined;
  return word ? `${word} at ${formatTime(unix)}` : formatDateTime(unix);
}

/** "just now", "40 seconds ago", "3 minutes ago", "2 hours ago": how old
 * figures are. */
export function formatAge(seconds: number) {
  const secs = Math.max(0, Math.floor(seconds));
  const ago = (count: number, unit: string) =>
    `${count} ${unit}${count === 1 ? "" : "s"} ago`;
  if (secs < 10) return "just now";
  if (secs < 60) return ago(Math.floor(secs / 10) * 10, "second");
  if (secs < 3600) return ago(Math.floor(secs / 60), "minute");
  if (secs < DAY) return ago(Math.floor(secs / 3600), "hour");
  return ago(Math.floor(secs / DAY), "day");
}

/** "42 s", "2 min 10 s", "20 h 30 min", "3 days 4 h": the two largest units. */
export function formatDuration(seconds: number) {
  const secs = Math.max(0, Math.round(seconds));
  const pair = (big: string, small: number, unit: string) =>
    small ? `${big} ${small} ${unit}` : big;
  if (secs < 60) return `${secs} s`;
  if (secs < 3600) return pair(`${Math.floor(secs / 60)} min`, secs % 60, "s");
  if (secs < DAY)
    return pair(
      `${Math.floor(secs / 3600)} h`,
      Math.floor((secs % 3600) / 60),
      "min",
    );
  const days = Math.floor(secs / DAY);
  return pair(
    `${days} ${days === 1 ? "day" : "days"}`,
    Math.floor((secs % DAY) / 3600),
    "h",
  );
}

/** The change from `before` to `now` in percent; null without a base. */
export function changePercent(now: number | null, before: number | null) {
  if (now === null || before === null || before === 0) return null;
  return ((now - before) / before) * 100;
}

/** "+12%", "−8%", "0%". */
export function formatChange(percent: number) {
  const rounded = Math.round(percent);
  if (rounded === 0) return "0%";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded)}%`;
}

/** "1,234". */
export function formatCount(value: number) {
  return Math.round(value).toLocaleString("en-US");
}

/** "354", "44k", "1.4M". */
export function formatTokens(value: number) {
  const scaled = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
  if (value < 1000) return String(Math.round(value));
  if (value < 1_000_000) return `${scaled(value / 1000)}k`;
  return `${scaled(value / 1_000_000)}M`;
}

/** "$31.60", "<$0.01", "$0". */
export function formatUsd(value: number) {
  if (value <= 0) return "$0.00";
  if (value < 0.01) return "<$0.01";
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
