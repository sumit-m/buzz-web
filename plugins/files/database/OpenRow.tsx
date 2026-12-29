/** One row, a value under each other and none cut short. */
import { CutHint } from "../../shared/Hint";
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Cell, Rows, Source } from "../../../server/files/sqlite-types";
import {
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  DownloadIcon,
  XIcon,
} from "../../../src/shared/design-system/icons/index";
import { IconButton } from "../../../src/shared/design-system/ui/IconButton";
import { downloadThroughFrame } from "../../shared/save-file";
import { jsonTokens } from "../../viewer/document";
import { formatSize } from "../paths";
import { ask, downloadAddress } from "./client";
import type { GridColumn } from "./Grid";
import { Notice } from "./Notice";
import { type Failure, failureOf } from "./rows";
import { kindOf } from "./sql";
import { typed, Value } from "./Values";
import styles from "./Database.module.css";

const JSON_COLOUR = {
  key: "command",
  string: "text",
  number: "number",
  literal: "rule",
  plain: undefined,
} as const;

function LongText({ text }: { text: string }) {
  const tokens = useMemo(
    () => (/^\s*[[{]/.test(text) ? jsonTokens(text) : null),
    [text],
  );
  if (!tokens) return <span className={styles.text}>{text}</span>;
  return (
    <pre className={styles.json}>
      {tokens.map(({ text: piece, kind }, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: The tokens are the text, in order.
        <span data-sql={JSON_COLOUR[kind]} key={at}>
          {piece}
        </span>
      ))}
    </pre>
  );
}

const WIDTH_KEY = "buzz-web.files.database.row-width";
const WIDTH = 320;
const NARROWEST = 240;
/** What stays of the grid beside it, as in the styles. */
const GRID = 192;
const STEP = 24;

const readWidth = () => {
  try {
    return Number(localStorage.getItem(WIDTH_KEY)) || WIDTH;
  } catch {
    return WIDTH;
  }
};
const keepWidth = (width: number) => {
  try {
    localStorage.setItem(WIDTH_KEY, String(width));
  } catch {
    // It stays as wide until the row closes.
  }
};

export function OpenRow({
  at,
  columns,
  database,
  last,
  name,
  onClose,
  onMove,
  source,
}: {
  /** The row's number, counted from 0. */
  at: number;
  /** As the grid has them: their type and where their links lead. */
  columns: readonly (GridColumn & { leads?: string | undefined })[];
  database: string;
  /** No row comes after it. */
  last: boolean;
  /** What tells the row from others. */
  name: string;
  onClose(): void;
  onMove(row: number): void;
  source: Source;
}) {
  const [row, setRow] = useState<{ at: number; cells: Cell[] }>();
  const [error, setError] = useState<Failure>();
  const panel = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(readWidth);
  const resize = (wanted: number) => {
    const room = (panel.current?.parentElement?.clientWidth ?? 0) - GRID;
    const next = Math.round(Math.max(NARROWEST, Math.min(wanted, room)));
    setWidth(next);
    return next;
  };
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    // From how wide it is, which can be less than was asked for.
    const from = event.clientX + (panel.current?.offsetWidth ?? width);
    let latest = width;
    const move = (moved: globalThis.PointerEvent) => {
      latest = resize(from - moved.clientX);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener(
      "lostpointercapture",
      () => {
        handle.removeEventListener("pointermove", move);
        keepWidth(latest);
      },
      { once: true },
    );
  };
  const asked = JSON.stringify(source);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `asked` is `source`.
  useEffect(() => {
    const controller = new AbortController();
    setError(undefined);
    ask<Pick<Rows, "rows">>(
      database,
      { op: "row", at, ...source },
      controller.signal,
    ).then(
      ({ rows: [cells] }) =>
        !controller.signal.aborted && cells && setRow({ at, cells }),
      (reason) => !controller.signal.aborted && setError(failureOf(reason)),
    );
    return () => controller.abort();
  }, [database, asked, at]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
    } else if (event.target !== panel.current) return;
    else if (event.key === "ArrowDown" && !last) onMove(at + 1);
    else if (event.key === "ArrowUp" && at) onMove(at - 1);
    else return;
    event.preventDefault();
  };
  return (
    <aside
      aria-label={name}
      className={styles.row}
      onKeyDown={onKeyDown}
      ref={panel}
      style={{ "--row-width": `${width}px` } as CSSProperties}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: The arrow keys step through the rows here.
      tabIndex={0}
    >
      {/* biome-ignore lint/a11y/useSemanticElements: It resizes, unlike a rule. */}
      <div
        aria-label="Resize the row"
        aria-orientation="vertical"
        aria-valuemin={NARROWEST}
        aria-valuenow={width}
        className={styles.side}
        onDoubleClick={() => keepWidth(resize(WIDTH))}
        onKeyDown={(event) => {
          const step = { ArrowLeft: STEP, ArrowRight: -STEP }[event.key];
          if (!step) return;
          event.preventDefault();
          keepWidth(resize((panel.current?.offsetWidth ?? width) + step));
        }}
        onPointerDown={drag}
        role="separator"
        tabIndex={0}
      />
      <header>
        <CutHint text={name}>
          <h4>{name}</h4>
        </CutHint>
        <span className={styles.space} />
        <IconButton
          aria-label="Previous row"
          disabled={!at}
          icon={<ArrowUpIcon size={16} aria-hidden="true" />}
          onClick={() => onMove(at - 1)}
          size="sm"
          title="Previous row"
          variant="ghost"
        />
        <IconButton
          aria-label="Next row"
          disabled={last}
          icon={<ArrowDownIcon size={16} aria-hidden="true" />}
          onClick={() => onMove(at + 1)}
          size="sm"
          title="Next row"
          variant="ghost"
        />
        <IconButton
          aria-label="Close"
          icon={<XIcon size={16} aria-hidden="true" />}
          onClick={onClose}
          size="sm"
          title="Close"
          variant="ghost"
        />
      </header>
      {error ? (
        <Notice title="Unable to load the row." text={error.message} />
      ) : null}
      {row && !error ? (
        <dl data-dim={row.at !== at || undefined}>
          {columns.map(({ name: column, type, onFollow, leads }, index) => {
            const cell = row.cells[index] ?? null;
            const value = typed(cell);
            const whole =
              cell !== null &&
              typeof cell === "object" &&
              ("size" in cell || "start" in cell);
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: Columns can share a name.
              <div key={index}>
                <dt>
                  {column}
                  {type ? (
                    <small data-sql={kindOf(type) || undefined}>{type}</small>
                  ) : null}
                </dt>
                <dd>
                  {onFollow && value !== null ? (
                    <button
                      className={styles.link}
                      onClick={() => onFollow(value)}
                      type="button"
                    >
                      {value}
                      <ArrowRightIcon size={14} aria-label="in" />
                      {leads}
                    </button>
                  ) : cell === "" ? (
                    <span className={styles.binary}>Empty text</span>
                  ) : typeof cell === "string" ? (
                    <LongText text={cell} />
                  ) : whole && "start" in cell ? (
                    <span className={styles.text}>
                      {cell.start}
                      <small className={styles.binary}>
                        {" "}
                        Only the beginning is shown.
                      </small>
                    </span>
                  ) : (
                    <Value cell={cell} />
                  )}
                  {whole ? (
                    <IconButton
                      aria-label={`Download ${column}`}
                      icon={<DownloadIcon size={16} aria-hidden="true" />}
                      onClick={() =>
                        downloadThroughFrame(
                          downloadAddress(
                            database,
                            { op: "value", at, column: index, ...source },
                            column,
                          ),
                          (message) => setError({ message, status: 0 }),
                        )
                      }
                      size="sm"
                      title={
                        "start" in cell
                          ? `Download “${column}” (larger than ${formatSize(1_000_000)})`
                          : `Download “${column}”`
                      }
                      variant="ghost"
                    />
                  ) : null}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : null}
    </aside>
  );
}
