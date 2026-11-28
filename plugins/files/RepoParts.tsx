/** Pieces 0.X's repository view repeats on every tab. */
import type { ReactNode } from "react";
import { relativeTimestamp } from "../../src/shared/relative-timestamp";
import { Avatar } from "../../src/shared/design-system/ui/Avatar";
import styles from "./Files.module.css";

/** 0.X's rounded title row above a tab's list (ProjectSectionHeader). */
export function SectionHeader({
  icon,
  title,
  children,
  trailing,
}: {
  icon: ReactNode;
  title?: string;
  children?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <header className={styles.section}>
      <span className={styles.sectionIcon}>{icon}</span>
      {title ? <h2 className={styles.sectionTitle}>{title}</h2> : children}
      {trailing ? (
        <span className={styles.sectionTrailing}>{trailing}</span>
      ) : null}
    </header>
  );
}

export function AuthorAvatar({
  name,
  picture,
}: {
  name: string;
  picture?: string | undefined;
}) {
  return (
    <span className={styles.authorAvatar}>
      <Avatar src={picture} alt="" fallback={name} size="tiny" />
    </span>
  );
}

/** "4 days ago", and the date alone past a week, as 0.X's lists. */
export const timeAgo = (unixSeconds: number) =>
  relativeTimestamp(unixSeconds).replace(/^on /, "");

/** 0.X's empty state: a dashed circle, a title and a line. */
export function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className={styles.empty} role="status">
      <span className={styles.emptyIcon} aria-hidden="true" />
      <p className={styles.emptyTitle}>{title}</p>
      <p className={styles.emptyText}>{text}</p>
    </div>
  );
}
