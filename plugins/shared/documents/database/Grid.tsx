/** Rows and columns: the header and the first column stay in place, widths can
 * be dragged, and a row opens. */
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Cell } from "../../../../server/files/sqlite-types";
import { kindOf } from "./sql";
import { isNumber, typed, Value } from "./Values";
import styles from "./Database.module.css";

export type GridColumn = {
  name: string;
  type: string;
  /** Opens the row its values name. */
  onFollow?: ((value: string) => void) | undefined;
};

const NARROWEST = 56;
const WIDEST = 280;
const LETTER = 7.6;
const DIGIT = 8.5;
const PADDING = 26;

/** Wide enough for what the first rows hold, within reason. */
function fitting(column: GridColumn, at: number, rows: readonly Cell[][]) {
  const longest = rows.reduce((most, row) => {
    const cell = row[at] ?? null;
    const length = isNumber(cell)
      ? ((typed(cell)?.length ?? 0) * DIGIT) / LETTER
      : (typed(cell)?.length ??
        (cell === null ? 4 : "size" in Object(cell) ? 15 : 40));
    return Math.max(most, length);
  }, 0);
  // Room for the header's key and arrow.
  const title = column.name.length + 3;
  return Math.round(
    Math.min(
      WIDEST,
      Math.max(NARROWEST, Math.max(longest, title) * LETTER + PADDING),
    ),
  );
}

export function Grid({
  columns,
  dim,
  first,
  header,
  label,
  onOpen,
  onWidths,
  open,
  rows,
  widths,
}: {
  columns: readonly GridColumn[];
  /** Newer rows are on their way. */
  dim: boolean;
  /** The number of the first row, counted from 0. */
  first: number;
  header(column: GridColumn, numbers: boolean): ReactNode;
  label: string;
  onOpen(row: number): void;
  onWidths(widths: Readonly<Record<number, number>>): void;
  open: number | undefined;
  rows: readonly Cell[][];
  widths: Readonly<Record<number, number>>;
}) {
  const body = useRef<HTMLTableSectionElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [dragged, setDragged] = useState<{ at: number; width: number }>();
  // Turning pages only ever widens a column.
  const [fits, setFits] = useState<{ of: string; widths: number[] }>();
  const of = columns.map(({ name }) => name).join("\0");
  const before = fits?.of === of ? fits.widths : [];
  const now = columns.map((column, at) =>
    Math.max(before[at] ?? 0, fitting(column, at, rows)),
  );
  if (rows.length && now.some((one, at) => one !== before[at]))
    setFits({ of, widths: now });
  const width = (at: number) =>
    dragged?.at === at ? dragged.width : (widths[at] ?? now[at] ?? NARROWEST);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Another page starts at its top.
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [first]);
  useEffect(() => {
    if (open === undefined) return;
    body.current
      ?.querySelector(`[data-row="${open}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [open]);

  const drag = (at: number) => (event: PointerEvent<HTMLSpanElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const from = event.clientX - width(at);
    let latest = width(at);
    const move = (moved: globalThis.PointerEvent) => {
      latest = Math.max(NARROWEST, Math.round(moved.clientX - from));
      setDragged({ at, width: latest });
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      setDragged(undefined);
      onWidths({ ...widths, [at]: latest });
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", end, { once: true });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
    const row = event.currentTarget;
    if (event.target !== row) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen(Number(row.dataset.row));
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const next =
        event.key === "ArrowDown"
          ? row.nextElementSibling
          : row.previousElementSibling;
      if (!(next instanceof HTMLElement)) return;
      event.preventDefault();
      next.focus();
      if (open !== undefined) onOpen(Number(next.dataset.row));
    }
  };

  const numbers = columns.map(
    ({ type }, at) =>
      rows.some((row) => isNumber(row[at] ?? null)) &&
      rows.every((row) => row[at] === null || isNumber(row[at] ?? null)) &&
      kindOf(type) !== "text",
  );
  return (
    <div className={styles.grid} data-dim={dim || undefined} ref={scroller}>
      <table
        aria-label={label}
        style={{ width: columns.reduce((sum, _, at) => sum + width(at), 0) }}
      >
        <colgroup>
          {columns.map((_, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: Columns can share a name.
            <col key={at} style={{ width: width(at) }} />
          ))}
          <col />
        </colgroup>
        <thead>
          <tr>
            {columns.map((column, at) => (
              <th
                data-number={numbers[at] || undefined}
                // biome-ignore lint/suspicious/noArrayIndexKey: Columns can share a name.
                key={at}
                scope="col"
              >
                {header(column, numbers[at] ?? false)}
                <span
                  aria-hidden="true"
                  className={styles.edge}
                  onDoubleClick={() => {
                    const { [at]: _, ...rest } = widths;
                    onWidths(rest);
                  }}
                  onPointerDown={drag(at)}
                />
              </th>
            ))}
            <td aria-hidden="true" />
          </tr>
        </thead>
        <tbody ref={body}>
          {rows.map((row, index) => {
            const at = first + index;
            return (
              <tr
                data-open={at === open || undefined}
                data-row={at}
                key={at}
                onClick={() => {
                  // A drag across the text selects it to copy.
                  if (getSelection()?.isCollapsed ?? true) onOpen(at);
                }}
                onKeyDown={onKeyDown}
                tabIndex={at === (open ?? first) ? 0 : -1}
              >
                {row.map((cell, column) => {
                  const follow = columns[column]?.onFollow;
                  const value = typed(cell);
                  return (
                    <td
                      data-number={numbers[column] || undefined}
                      // biome-ignore lint/suspicious/noArrayIndexKey: Columns can share a name.
                      key={column}
                    >
                      {follow && value !== null ? (
                        <button
                          className={styles.link}
                          onClick={(event) => {
                            event.stopPropagation();
                            follow(value);
                          }}
                          tabIndex={-1}
                          type="button"
                        >
                          <Value cell={cell} />
                        </button>
                      ) : (
                        <Value cell={cell} />
                      )}
                    </td>
                  );
                })}
                <td aria-hidden="true" />
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
