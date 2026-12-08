// The pieces every Dashboard section is made of: a titled card, figure
// tiles, and a change against the 30 days before.
import { type ReactNode, useId } from "react";
import { InlineHeader } from "../../../src/shared/design-system/ui/Header";
import { formatChange } from "../format";
import styles from "../Dashboard.module.css";

export function Section({
  title,
  icon,
  actions,
  children,
}: {
  title: string;
  icon: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className={styles.section} aria-labelledby={id}>
      <InlineHeader id={id} title={title} icon={icon} actions={actions} />
      {children}
    </section>
  );
}

export type Tone = "danger" | "warning" | "success" | undefined;

export function Tile({
  label,
  value,
  detail,
  tone,
  large,
  children,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  tone?: Tone;
  /** A count to read first: bigger and bold. */
  large?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={styles.stat}>
      <span className={`${styles.muted} text-caption`}>{label}</span>
      <span className={large ? styles.value : "text-body-sm"} data-tone={tone}>
        {value}
      </span>
      {detail != null && (
        <span className={`${styles.muted} text-caption`}>{detail}</span>
      )}
      {children}
    </div>
  );
}

export function Tiles({ children }: { children: ReactNode }) {
  return <div className={styles.stats}>{children}</div>;
}

/** "+12% vs the 30 days before", green when it went the good way. */
export function Change({
  percent,
  lowerIsBetter = false,
  neutral = false,
}: {
  percent: number | null;
  lowerIsBetter?: boolean;
  /** Neither way is better, such as spending. */
  neutral?: boolean;
}) {
  if (percent === null)
    return <span className={styles.muted}>No earlier metrics</span>;
  const rounded = Math.round(percent);
  const better = lowerIsBetter ? rounded < 0 : rounded > 0;
  return (
    <span
      data-tone={
        rounded === 0 || neutral ? undefined : better ? "success" : "danger"
      }
    >
      {formatChange(percent)}
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className={`${styles.muted} text-body-sm`}>{children}</p>;
}
