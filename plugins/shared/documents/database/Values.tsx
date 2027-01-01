/** How one value of a database shows, in the grid and in an open row. */
import type { Cell } from "../../../../server/files/sqlite-types";
import { formatSize } from "../../file-server/paths";
import styles from "./Database.module.css";

export const isNumber = (cell: Cell) =>
  typeof cell === "number" ||
  (typeof cell === "object" && cell !== null && "n" in cell);

/** The value as one would type it into a filter. */
export function typed(cell: Cell): string | null {
  if (typeof cell === "string") return cell;
  if (typeof cell === "number") return String(cell);
  return cell && "n" in cell ? cell.n : null;
}

export function Value({ cell }: { cell: Cell }) {
  if (cell === null) return <span className={styles.null}>NULL</span>;
  if (typeof cell !== "object") return cell;
  if ("n" in cell) return cell.n;
  if ("start" in cell) return `${cell.start}…`;
  return <span className={styles.binary}>Binary, {formatSize(cell.size)}</span>;
}
