/** A table or view: its rows, its columns and its SQL. */
import { Hint } from "../../Hint";
import { type ReactNode, useState } from "react";
import type {
  Filter,
  Sort,
  Table,
} from "../../../../server/files/sqlite-types";
import { PAGE } from "../../../../server/files/sqlite-types";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  DownloadIcon,
  KeyIcon,
  ListSearchIcon,
  PlusIcon,
} from "../../../../src/shared/design-system/icons";
import { Button } from "../../../../src/shared/design-system/ui/Button";
import {
  PopoverPopup,
  PopoverRoot,
  PopoverTrigger,
} from "../../../../src/shared/design-system/ui/Popover";
import { downloadThroughFrame } from "../../save-file";
import { downloadAddress } from "./client";
import { CopySql, Sql, type SqlPart, SqlParts } from "./Code";
import { FilterChip, FilterForm } from "./Filters";
import { Grid, type GridColumn } from "./Grid";
import { Notice, type NoticeText } from "./Notice";
import { OpenRow } from "./OpenRow";
import { Pages } from "./Pages";
import { type Failure, useRows } from "./rows";
import { kindOf } from "./sql";
import { typed } from "./Values";
import styles from "./Database.module.css";

export type Tab = "data" | "columns" | "sql";

/** What one sees of a table; kept while another is open. */
export type View = Readonly<{
  tab: Tab;
  filters: readonly Filter[];
  sort?: Sort | undefined;
  page: number;
  /** The row shown whole, counted from 0. */
  open?: number | undefined;
  widths: Readonly<Record<number, number>>;
}>;

export const FIRST_VIEW: View = {
  tab: "data",
  filters: [],
  page: 0,
  widths: {},
};

const TABS: Readonly<Record<Tab, string>> = {
  data: "Data",
  columns: "Columns",
  sql: "SQL",
};

export const sqlParts = (table: Table): SqlPart[] => [
  {
    title: table.type === "view" ? "View" : "Table",
    statements: table.sql ? [table.sql] : [],
  },
  { title: "Indexes", statements: table.indexes },
  { title: "Triggers", statements: table.triggers },
];

export function TableView({
  database,
  names,
  onFollow,
  onQuery,
  onView,
  picker,
  table,
  view,
}: {
  database: string;
  /** Every table and view, for the colours of the SQL. */
  names: ReadonlySet<string>;
  /** Opens the row of `table` whose `column` is `value`; undefined for a
   * table that isn't there. */
  onFollow(
    table: string,
    column: string,
  ): ((value: string) => void) | undefined;
  onQuery(filters: readonly Filter[], sort: Sort | undefined): void;
  onView(view: View): void;
  /** What chooses another table where there is no room for the list. */
  picker: ReactNode;
  table: Table;
  view: View;
}) {
  const { tab, filters, sort, page, open } = view;
  const [failed, setFailed] = useState<Failure>();
  const source = {
    table: table.name,
    ...(filters.length ? { filters: [...filters] } : {}),
    ...(sort ? { sort } : {}),
  };
  const { rows, matching, error, loading } = useRows(
    database,
    tab === "data" ? source : undefined,
    page,
  );
  const change = (next: Partial<View>) => onView({ ...view, ...next });
  /** Other rows: from their first page, with none open. */
  const reread = (next: Partial<View>) =>
    change({ page: 0, open: undefined, ...next });
  const add = (filter: Filter) => reread({ filters: [...filters, filter] });
  const parts = sqlParts(table);

  const columns = (rows?.columns ?? []).map(({ name }) => {
    const known = table.columns.find((column) => column.name === name);
    return {
      name,
      type: known?.type ?? "",
      leads: known?.links?.table,
      onFollow: known?.links && onFollow(known.links.table, known.links.column),
    };
  });
  const keys = table.columns.filter(({ key }) => key);
  const nameOf = (at: number) => {
    const key = keys.length === 1 ? keys[0]?.name : undefined;
    const row = rows?.rows[at - page * PAGE];
    const cell = row?.[columns.findIndex(({ name }) => name === key)];
    const value = cell === undefined ? null : typed(cell);
    return key && value !== null
      ? `${key} ${value}`
      : `Row ${(at + 1).toLocaleString()}`;
  };
  const move = (at: number) =>
    change({ open: at, page: Math.floor(at / PAGE) });

  const header = (column: GridColumn, numbers: boolean) => (
    <ColumnHeader
      column={column}
      isKey={keys.some(({ name }) => name === column.name)}
      numbers={numbers}
      onAdd={add}
      onSort={(descending) =>
        reread({
          sort:
            sort?.column === column.name && sort.descending === descending
              ? undefined
              : { column: column.name, descending },
        })
      }
      sort={sort?.column === column.name ? sort : undefined}
    />
  );

  return (
    <>
      <div className={styles.bar}>
        {picker}
        <div aria-label={table.name} className={styles.tabs} role="tablist">
          {(Object.keys(TABS) as Tab[]).map((one) => (
            <button
              aria-selected={one === tab}
              key={one}
              onClick={() => change({ tab: one })}
              role="tab"
              type="button"
            >
              {TABS[one]}
              {one === "columns" ? <small>{table.columns.length}</small> : null}
            </button>
          ))}
        </div>
        <span className={styles.space} />
        {tab === "data" ? (
          <Button
            aria-label="Download CSV"
            disabled={!rows?.rows.length}
            onClick={() => {
              setFailed(undefined);
              downloadThroughFrame(
                downloadAddress(
                  database,
                  { op: "csv", ...source },
                  `${table.name}.csv`,
                ),
                (message) => setFailed({ message, status: 0 }),
              );
            }}
            size="sm"
            title={
              filters.length
                ? "Download all matching rows as CSV"
                : "Download all rows as CSV"
            }
            variant="outline-subtle"
          >
            <DownloadIcon size={16} aria-hidden="true" />
            <span className={styles.label}>Download CSV</span>
          </Button>
        ) : tab === "sql" ? (
          <CopySql parts={parts} />
        ) : null}
      </div>
      {tab === "columns" ? (
        <Columns names={names} onFollow={onFollow} table={table} />
      ) : tab === "sql" ? (
        <SqlParts names={names} parts={parts} />
      ) : (
        <>
          <div className={styles.filters}>
            {filters.map((filter, at) => (
              <FilterChip
                filter={filter}
                // biome-ignore lint/suspicious/noArrayIndexKey: Two can be alike.
                key={at}
                onRemove={() =>
                  reread({ filters: filters.filter((_, one) => one !== at) })
                }
              />
            ))}
            <AddFilter
              columns={table.columns.map(({ name }) => name)}
              onAdd={add}
            />
            <span className={styles.space} />
            <Hint text="Open these filters and this sort as a SELECT query">
              <button
                className={styles.quiet}
                onClick={() => onQuery(filters, sort)}
                type="button"
              >
                <ListSearchIcon size={15} aria-hidden="true" />
                Open as query
              </button>
            </Hint>
          </div>
          {failed ? (
            <Notice
              title="Unable to download the rows."
              text={failed.message}
            />
          ) : null}
          {error ? (
            <Notice {...explained(error, table.type === "view")} />
          ) : null}
          <div className={styles.middle}>
            {rows ? (
              <Grid
                columns={columns}
                dim={loading}
                first={page * PAGE}
                header={header}
                label={table.name}
                onOpen={(at) => change({ open: at })}
                onWidths={(widths) => change({ widths })}
                open={open}
                rows={rows.rows}
                widths={view.widths}
              />
            ) : loading ? (
              <p className={styles.empty} role="status">
                Loading rows…
              </p>
            ) : null}
            {rows?.rows.length && open !== undefined ? (
              <OpenRow
                at={open}
                columns={columns}
                database={database}
                last={open === page * PAGE + rows.rows.length - 1 && !rows.more}
                name={nameOf(open)}
                onClose={() => change({ open: undefined })}
                onMove={move}
                source={source}
              />
            ) : null}
          </div>
          {rows ? (
            <Pages
              matching={!!matching}
              of={table.type}
              onPage={(next) => change({ page: next, open: undefined })}
              page={page}
              rows={rows}
            />
          ) : null}
        </>
      )}
    </>
  );
}

function explained({ message, status }: Failure, view: boolean): NoticeText {
  if (status !== 504 && status !== 413)
    return { title: "Unable to load the rows.", text: message };
  if (view)
    return {
      title: status === 504 ? "This view is taking too long to load." : message,
      text: (
        <>
          Select <strong>Open as query</strong> and limit the results.
        </>
      ),
    };
  return {
    title: message,
    text: "This sort or filter requires a full table scan. Choose a different sort or filter.",
  };
}

function ColumnHeader({
  column: { name, type },
  isKey,
  numbers,
  onAdd,
  onSort,
  sort,
}: {
  column: GridColumn;
  isKey: boolean;
  numbers: boolean;
  onAdd(filter: Filter): void;
  onSort(descending: boolean): void;
  sort: Sort | undefined;
}) {
  const [open, setOpen] = useState(false);
  const sorts = [
    [false, "Sort ascending", ArrowUpIcon],
    [true, "Sort descending", ArrowDownIcon],
  ] as const;
  return (
    <PopoverRoot onOpenChange={setOpen} open={open}>
      <Hint text={`Sort or filter by ${name}`}>
        <PopoverTrigger className={styles.columnName}>
          <span>
            <strong>{name}</strong>
            {isKey ? (
              <KeyIcon
                aria-label="Primary key"
                className={styles.key}
                size={12}
              />
            ) : null}
            {sort ? (
              sort.descending ? (
                <ArrowDownIcon aria-label="Sorted descending" size={13} />
              ) : (
                <ArrowUpIcon aria-label="Sorted ascending" size={13} />
              )
            ) : null}
          </span>
          <small data-sql={kindOf(type) || undefined}>{type || "\u00a0"}</small>
        </PopoverTrigger>
      </Hint>
      <PopoverPopup padding="list" size="fit" sideOffset={2}>
        <div className={styles.columnMenu}>
          {sorts.map(([descending, label, Icon]) => {
            const on = sort?.descending === descending;
            return (
              <button
                aria-pressed={on}
                key={label}
                onClick={() => {
                  setOpen(false);
                  onSort(descending);
                }}
                type="button"
              >
                <Icon size={16} aria-hidden="true" />
                {label}
                {on ? <CheckIcon size={14} aria-hidden="true" /> : null}
              </button>
            );
          })}
          <hr />
          <FilterForm
            columns={[name]}
            numbers={numbers}
            onAdd={(filter) => {
              setOpen(false);
              onAdd(filter);
            }}
          />
        </div>
      </PopoverPopup>
    </PopoverRoot>
  );
}

function AddFilter({
  columns,
  onAdd,
}: {
  columns: readonly string[];
  onAdd(filter: Filter): void;
}) {
  const [open, setOpen] = useState(false);
  if (!columns.length) return null;
  return (
    <PopoverRoot onOpenChange={setOpen} open={open}>
      <PopoverTrigger className={styles.quiet}>
        <PlusIcon size={14} aria-hidden="true" />
        Add filter
      </PopoverTrigger>
      <PopoverPopup padding="list" size="fit">
        <div className={styles.columnMenu}>
          <FilterForm
            columns={columns}
            numbers={false}
            onAdd={(filter) => {
              setOpen(false);
              onAdd(filter);
            }}
          />
        </div>
      </PopoverPopup>
    </PopoverRoot>
  );
}

function Columns({
  names,
  onFollow,
  table,
}: {
  names: ReadonlySet<string>;
  onFollow(
    table: string,
    column: string,
  ): ((value: string) => void) | undefined;
  table: Table;
}) {
  if (!table.columns.length)
    return (
      <Notice
        title="Unable to load the columns."
        text="This view references a table or column that no longer exists."
      />
    );
  return (
    <div className={styles.columns}>
      <table aria-label={`Columns of ${table.name}`}>
        <thead>
          <tr>
            {["Column", "Type", "Required", "Default", "Key", "Links to"].map(
              (title) => (
                <th key={title} scope="col">
                  {title}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {table.columns.map(
            ({ name, type, required, default: value, key, links }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td
                  className={styles.mono}
                  data-sql={kindOf(type) || undefined}
                >
                  {type}
                </td>
                <td>
                  {required ? (
                    <CheckIcon
                      aria-label="Required"
                      className={styles.yes}
                      size={15}
                    />
                  ) : null}
                </td>
                <td className={styles.mono}>
                  {value === null ? null : <Sql names={names} text={value} />}
                </td>
                <td>
                  {key ? (
                    <span className={styles.withIcon}>
                      <KeyIcon
                        aria-hidden="true"
                        className={styles.key}
                        size={13}
                      />
                      Primary key
                    </span>
                  ) : null}
                </td>
                <td>
                  {links ? (
                    onFollow(links.table, links.column) ? (
                      <button
                        className={styles.link}
                        onClick={() =>
                          onFollow(links.table, links.column)?.("")
                        }
                        type="button"
                      >
                        {links.table}.{links.column}
                      </button>
                    ) : (
                      `${links.table}.${links.column}`
                    )
                  ) : null}
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}
