/** Below the grid: which rows these are, and the way to others. */
import { useEffect, useState } from "react";
import { PAGE, type Rows } from "../../../../server/files/sqlite-types";
import {
  CaretLeftIcon,
  CaretRightIcon,
} from "../../../../src/shared/design-system/icons";
import { IconButton } from "../../../../src/shared/design-system/ui/IconButton";
import styles from "./Database.module.css";

const count = (value: number) => value.toLocaleString();

export function Pages({
  matching,
  of,
  onPage,
  page,
  rows,
}: {
  /** The rows are those that match some filters. */
  matching: boolean;
  /** What the rows are of. */
  of: "table" | "view" | "result";
  onPage(page: number): void;
  page: number;
  rows: Rows;
}) {
  const [typed, setTyped] = useState(String(page + 1));
  useEffect(() => setTyped(String(page + 1)), [page]);
  const pages =
    rows.total === null ? undefined : Math.max(1, Math.ceil(rows.total / PAGE));
  const turn = () => {
    const asked = Math.floor(Number(typed));
    if (!(asked >= 1)) return setTyped(String(page + 1));
    const next = Math.min(asked, pages ?? asked);
    setTyped(String(next));
    if (next !== page + 1) onPage(next - 1);
  };
  const range = `${count(page * PAGE + 1)}–${count(page * PAGE + rows.rows.length)}`;
  const kind = matching ? "matching rows" : "rows";
  return (
    <div className={styles.pages}>
      <span role="status">
        {!rows.rows.length
          ? page
            ? "No rows on this page"
            : `No ${kind}`
          : rows.total === null
            ? `Rows ${range} (total unavailable: ${of} too large to count)`
            : rows.total === 1
              ? `1 ${kind.slice(0, -1)}`
              : `${range} of ${count(rows.total)} ${kind}`}
      </span>
      <span className={styles.space} />
      <IconButton
        aria-label="Previous page"
        disabled={!page}
        icon={<CaretLeftIcon size={16} aria-hidden="true" />}
        onClick={() => onPage(page - 1)}
        size="sm"
        title="Previous page"
        variant="ghost"
      />
      <label className={styles.page}>
        <span>Page</span>
        <input
          inputMode="numeric"
          onBlur={turn}
          onChange={(event) => setTyped(event.target.value.replace(/\D/g, ""))}
          onKeyDown={(event) => event.key === "Enter" && turn()}
          size={Math.max(1, typed.length)}
          value={typed}
        />
      </label>
      {pages ? <span className={styles.of}>of {count(pages)}</span> : null}
      <IconButton
        aria-label="Next page"
        disabled={!rows.more}
        icon={<CaretRightIcon size={16} aria-hidden="true" />}
        onClick={() => onPage(page + 1)}
        size="sm"
        title="Next page"
        variant="ghost"
      />
    </div>
  );
}
