/** One's own SELECT: where it is typed, in colour and with names offered, and
 * below it what it finds. */
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { PAGE, type Table } from "../../../server/files/sqlite-types";
import {
  Columns3Icon,
  DownloadIcon,
  EyeIcon,
  PlayIcon,
  StopIcon,
  TableIcon,
} from "../../../src/shared/design-system/icons/index";
import { Button } from "../../../src/shared/design-system/ui/Button";
import { KeyboardShortcut } from "../../../src/shared/design-system/ui/KeyboardShortcut";
import { LoadingSpinner } from "../../shared/LoadingSpinner";
import { downloadThroughFrame } from "../../shared/save-file";
import { downloadAddress } from "./client";
import { Sql } from "./Code";
import { Grid, type GridColumn } from "./Grid";
import { Notice, type NoticeText } from "./Notice";
import { OpenRow } from "./OpenRow";
import { Pages } from "./Pages";
import { type Failure, useRows } from "./rows";
import { suggest, type Suggestion } from "./suggest";
import styles from "./Database.module.css";

const isMac = /Mac|iP(hone|ad)/.test(navigator.platform);

/** What was typed and run; gone when the database is closed. */
export type QueryState = Readonly<{
  text: string;
  height: number;
  /** The query whose rows show, and how many were run before it. */
  ran?: { sql: string; run: number } | undefined;
  page: number;
  open?: number | undefined;
  widths: Readonly<Record<number, number>>;
  stopped?: boolean | undefined;
}>;

export const FIRST_QUERY: QueryState = {
  text: "",
  height: 232,
  page: 0,
  widths: {},
};

const LOWEST = 96;
const STEP = 24;
const seconds = (ms: number) =>
  ms < 10 ? "under 0.01 s" : `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 0)} s`;

export function QueryBox({
  database,
  names,
  onState,
  state,
  tables,
}: {
  database: string;
  names: ReadonlySet<string>;
  onState(change: Partial<QueryState>): void;
  state: QueryState;
  tables: readonly Table[];
}) {
  const { text, ran, page, open, stopped } = state;
  const [failed, setFailed] = useState<Failure>();
  const source = ran && !stopped ? { sql: ran.sql } : undefined;
  const { rows, error, loading } = useRows(database, source, page, ran?.run);
  const running = loading && !!source;
  const run = () => {
    if (!text.trim()) return;
    setFailed(undefined);
    onState({
      ran: { sql: text, run: (ran?.run ?? 0) + 1 },
      page: 0,
      open: undefined,
      stopped: false,
      ...(ran?.sql === text ? {} : { widths: {} }),
    });
  };
  const columns: GridColumn[] = rows?.columns ?? [];
  const title = (column: GridColumn) => (
    <span className={styles.columnName}>
      <span>
        <strong>{column.name}</strong>
      </span>
    </span>
  );
  return (
    <>
      <div className={styles.bar}>
        <h3 className={styles.title}>Query</h3>
        <span className={styles.space} />
        {running ? (
          <Button
            onClick={() => onState({ stopped: true })}
            size="sm"
            variant="outline-subtle"
          >
            <StopIcon size={14} aria-hidden="true" />
            Stop
          </Button>
        ) : (
          <>
            <span className={styles.label}>
              <KeyboardShortcut
                label={isMac ? "Command Enter" : "Control Enter"}
                text={isMac ? "⌘↵" : "Ctrl+Enter"}
              />
            </span>
            <Button
              disabled={!text.trim()}
              onClick={run}
              size="sm"
              variant="prominent"
            >
              <PlayIcon size={14} aria-hidden="true" />
              Run
            </Button>
          </>
        )}
      </div>
      <Editor
        height={state.height}
        names={names}
        onHeight={(height) => onState({ height })}
        onRun={run}
        onText={(next) => onState({ text: next })}
        tables={tables}
        text={text}
      />
      {failed ? (
        <Notice title="Unable to download the rows." text={failed.message} />
      ) : null}
      {error ? (
        <Notice {...explained(error)} />
      ) : rows && source ? (
        <>
          <div className={styles.result}>
            <span role="status">
              {running ? (
                <Running />
              ) : rows.total === null ? (
                `First rows loaded in ${seconds(rows.ms)}`
              ) : (
                `${rows.total.toLocaleString()} ${rows.total === 1 ? "row" : "rows"} in ${seconds(rows.ms)}`
              )}
            </span>
            <span className={styles.space} />
            <Button
              aria-label="Download CSV"
              disabled={!rows.rows.length}
              onClick={() => {
                setFailed(undefined);
                downloadThroughFrame(
                  downloadAddress(
                    database,
                    { op: "csv", ...source },
                    "query.csv",
                  ),
                  (message) => setFailed({ message, status: 0 }),
                );
              }}
              size="sm"
              title="Download all rows of this result as CSV"
              variant="outline-subtle"
            >
              <DownloadIcon size={16} aria-hidden="true" />
              <span className={styles.label}>Download CSV</span>
            </Button>
          </div>
          <div className={styles.middle}>
            <Grid
              columns={columns}
              dim={running}
              first={page * PAGE}
              header={title}
              label="Result"
              onOpen={(at) => onState({ open: at })}
              onWidths={(widths) => onState({ widths })}
              open={open}
              rows={rows.rows}
              widths={state.widths}
            />
            {open !== undefined ? (
              <OpenRow
                at={open}
                columns={columns}
                database={database}
                last={open === page * PAGE + rows.rows.length - 1 && !rows.more}
                name={`Row ${(open + 1).toLocaleString()}`}
                onClose={() => onState({ open: undefined })}
                onMove={(at) =>
                  onState({ open: at, page: Math.floor(at / PAGE) })
                }
                source={source}
              />
            ) : null}
          </div>
          <Pages
            matching={false}
            of="result"
            onPage={(next) => onState({ page: next, open: undefined })}
            page={page}
            rows={rows}
          />
        </>
      ) : (
        <p className={styles.empty} role="status">
          {running ? (
            <>
              <LoadingSpinner />
              <Running />
            </>
          ) : stopped ? (
            "Stopped"
          ) : (
            "Write a SELECT query, then press Run."
          )}
        </p>
      )}
    </>
  );
}

function explained({ message, status }: Failure): NoticeText {
  if (status === 504)
    return {
      title: message,
      text: "Add a WHERE to read fewer rows, or check that every joined table has an ON.",
    };
  if (status === 413)
    return { title: message, text: "Narrow the query and try again." };
  if (/^Only SELECT/.test(message))
    return {
      title: message,
      text: "The database can't be changed from here.",
    };
  if (/^Only one query/.test(message))
    return {
      title: message,
      text: "Remove any text after the first semicolon.",
    };
  return { title: "Unable to run the query.", text: message };
}

function Running() {
  const [passed, setPassed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(
      () => setPassed(Math.floor((Date.now() - started) / 1000)),
      500,
    );
    return () => clearInterval(timer);
  }, []);
  return passed ? `Running for ${passed} s` : "Running";
}

const ICONS = {
  table: TableIcon,
  view: EyeIcon,
  column: Columns3Icon,
  word: undefined,
} as const;

function Editor({
  height,
  names,
  onHeight,
  onRun,
  onText,
  tables,
  text,
}: {
  height: number;
  names: ReadonlySet<string>;
  onHeight(height: number): void;
  onRun(): void;
  onText(text: string): void;
  tables: readonly Table[];
  text: string;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [card, setCard] = useState<{
    start: number;
    items: Suggestion[];
    chosen: number;
    /** The arrow keys were in it, so that Enter takes one of them; until then
     * it starts a new line. */
    entered: boolean;
    left: number;
    top: number;
  }>();
  const id = useId();
  const lines = useMemo(() => text.split("\n"), [text]);
  const longest = lines.reduce((most, line) => Math.max(most, line.length), 0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Only as it opens.
  useEffect(() => {
    const at = field.current;
    at?.focus({ preventScroll: true });
    at?.setSelectionRange(text.length, text.length);
  }, []);

  /** Offers what fits the word that ends at the caret. */
  const offer = () => {
    const at = field.current;
    const box = frame.current;
    if (!at || !box || at.selectionStart !== at.selectionEnd)
      return setCard(undefined);
    const { start, items } = suggest(at.value, at.selectionStart, tables);
    if (!items.length) return setCard(undefined);
    // The word's own place, from the text before it in the same letters.
    const style = getComputedStyle(at);
    const letters = document.createElement("canvas").getContext("2d");
    if (!letters) return;
    letters.font = `${style.fontSize} ${style.fontFamily}`;
    const before = at.value.slice(0, start).split("\n");
    const line = Number.parseFloat(style.lineHeight);
    const left =
      Number.parseFloat(style.paddingLeft) +
      letters.measureText(before.at(-1) ?? "").width -
      box.scrollLeft;
    setCard({
      start,
      items,
      chosen: 0,
      entered: false,
      left: Math.max(8, Math.min(left - 34, box.clientWidth - 288)),
      top:
        Number.parseFloat(style.paddingTop) +
        before.length * line -
        box.scrollTop +
        4,
    });
  };
  const insert = ({ insert: value }: Suggestion) => {
    const at = field.current;
    if (!at || !card) return;
    at.focus();
    at.setSelectionRange(card.start, at.selectionEnd);
    // Typed as the keyboard would, so that undo takes it back.
    if (!document.execCommand("insertText", false, value))
      onText(text.slice(0, card.start) + value + text.slice(at.selectionEnd));
    setCard(undefined);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      setCard(undefined);
      onRun();
      return;
    }
    if (!card || event.ctrlKey || event.metaKey || event.altKey) return;
    const size = card.items.length;
    const chosen = card.items[card.chosen];
    if (event.key === "Escape") setCard(undefined);
    else if (event.key === "ArrowDown" || event.key === "ArrowUp")
      setCard({
        ...card,
        entered: true,
        chosen:
          (card.chosen + (event.key === "ArrowDown" ? 1 : -1) + size) % size,
      });
    else if (
      (event.key === "Tab" || (event.key === "Enter" && card.entered)) &&
      !event.shiftKey &&
      chosen
    )
      insert(chosen);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const from = event.clientY - height;
    const move = (moved: globalThis.PointerEvent) =>
      onHeight(Math.max(LOWEST, Math.round(moved.clientY - from)));
    handle.addEventListener("pointermove", move);
    handle.addEventListener(
      "lostpointercapture",
      () => handle.removeEventListener("pointermove", move),
      { once: true },
    );
  };
  return (
    <>
      <div className={styles.editorBox} style={{ height }}>
        <div
          className={styles.editor}
          onScroll={() => setCard(undefined)}
          ref={frame}
        >
          <ol aria-hidden="true">
            {lines.map((_, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: Line numbers.
              <li key={at}>{at + 1}</li>
            ))}
          </ol>
          <div
            className={styles.typing}
            style={{ minWidth: `calc(${longest + 2}ch + 1rem)` }}
          >
            <pre aria-hidden="true">
              <Sql names={names} text={text} />
              {"\n"}
            </pre>
            <textarea
              aria-activedescendant={card ? `${id}-${card.chosen}` : undefined}
              aria-autocomplete="list"
              aria-controls={`${id}-list`}
              aria-expanded={!!card}
              aria-label="Query"
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect="off"
              onBlur={() => setCard(undefined)}
              onChange={(event) => {
                onText(event.target.value);
                offer();
              }}
              onKeyDown={onKeyDown}
              onPointerDown={() => setCard(undefined)}
              ref={field}
              role="combobox"
              spellCheck={false}
              value={text}
              wrap="off"
            />
          </div>
        </div>
        {card ? (
          <div
            className={styles.offered}
            id={`${id}-list`}
            role="listbox"
            style={{ left: card.left, top: card.top }}
          >
            {card.items.map((item, at) => {
              const Icon = ICONS[item.kind];
              return (
                <div
                  aria-selected={at === card.chosen}
                  id={`${id}-${at}`}
                  key={`${item.kind} ${item.of} ${item.name}`}
                  // The text keeps the keyboard.
                  onPointerDown={(event) => {
                    event.preventDefault();
                    insert(item);
                  }}
                  role="option"
                  tabIndex={-1}
                >
                  <span data-kind={item.kind}>
                    {Icon ? <Icon size={14} aria-hidden="true" /> : null}
                  </span>
                  {item.name}
                  <small>
                    {item.of ?? (item.kind === "word" ? "" : item.kind)}
                  </small>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: It resizes, unlike a rule. */}
      <div
        aria-label="Resize the query"
        aria-orientation="horizontal"
        aria-valuemin={LOWEST}
        aria-valuenow={height}
        className={styles.handle}
        onKeyDown={(event) => {
          const step = { ArrowUp: -STEP, ArrowDown: STEP }[event.key];
          if (!step) return;
          event.preventDefault();
          onHeight(Math.max(LOWEST, height + step));
        }}
        onPointerDown={drag}
        role="separator"
        tabIndex={0}
      />
    </>
  );
}
