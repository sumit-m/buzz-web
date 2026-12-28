/** Pieces 0.X's repository view repeats on every tab. */
import type { ReactNode, Ref } from "react";
import type { GitCommit } from "../../src/features/repos/git";
import { ArrowLeftIcon } from "../../src/shared/design-system/icons/index";
import { relativeTimestamp } from "../../src/shared/relative-timestamp";
import { Avatar } from "../../src/shared/design-system/ui/Avatar";
import styles from "./Files.module.css";

/** 0.X's rounded title row above a tab's list (ProjectSectionHeader). */
export function SectionHeader({
  icon,
  title,
  children,
  plain,
  trailing,
  trailingRef,
}: {
  icon?: ReactNode;
  title?: string;
  children?: ReactNode;
  /** No fill: a path row whose toolbar sits on its right. */
  plain?: boolean;
  trailing?: ReactNode;
  /** The right-hand end, for content rendered into it from below. */
  trailingRef?: Ref<HTMLSpanElement>;
}) {
  return (
    <header className={styles.section} data-plain={plain || undefined}>
      {icon ? <span className={styles.sectionIcon}>{icon}</span> : null}
      {title ? <h2 className={styles.sectionTitle}>{title}</h2> : children}
      {trailing || trailingRef ? (
        <span className={styles.sectionTrailing} ref={trailingRef}>
          {trailing}
        </span>
      ) : null}
    </header>
  );
}

export const DialogTitle = ({
  children,
  icon,
}: {
  children: ReactNode;
  icon: ReactNode;
}) => (
  <span className={styles.dialogTitle}>
    {icon}
    <span>{children}</span>
  </span>
);

/** Back to a section's list, above one of its pages. */
export function BackLink({
  label,
  onClick,
}: {
  label: string;
  onClick(): void;
}) {
  return (
    <button className={styles.backLink} onClick={onClick} type="button">
      <ArrowLeftIcon size={16} aria-hidden="true" />
      {label}
    </button>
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

const DAY = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** The day of a commit, as its list is headed. */
export const dayOf = (unixSeconds: number) => DAY.format(unixSeconds * 1000);

/** The commits under the day each was made, newest day first as listed. */
export function byDay<T extends GitCommit>(commits: readonly T[]) {
  const days: { day: string; commits: T[] }[] = [];
  for (const commit of commits) {
    const day = dayOf(commit.date);
    const last = days.at(-1);
    if (last?.day === day) last.commits.push(commit);
    else days.push({ day, commits: [commit] });
  }
  return days;
}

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
