/** A SQLite database: its tables and views, one of them open, a query of one's
 * own, and the SQL that makes it all. */
import { CutHint } from "../../shared/Hint";
import {
  type CSSProperties,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Schema, Table } from "../../../server/files/sqlite-types";
import { useColorMode } from "../../../src/shared/color-mode";
import {
  CodeIcon,
  EyeIcon,
  ListSearchIcon,
  TableIcon,
} from "../../../src/shared/design-system/icons/index";
import { Button } from "../../../src/shared/design-system/ui/Button";
import { SearchField } from "../../../src/shared/design-system/ui/SearchField";
import { Select } from "../../../src/shared/design-system/ui/Select";
import { LoadingSpinner } from "../../shared/LoadingSpinner";
import { FileToolbar, UnsupportedFile } from "../../viewer/DocumentView";
import viewerStyles from "../../viewer/Viewer.module.css";
import { useVisibleBox } from "../visible-box";
import { ask } from "./client";
import { CopySql, type SqlPart, SqlParts } from "./Code";
import { Notice } from "./Notice";
import { FIRST_QUERY, QueryBox, type QueryState } from "./QueryBox";
import { type Failure, failureOf } from "./rows";
import { queryOf } from "./sql";
import { FIRST_VIEW, TableView, type View } from "./TableView";
import styles from "./Database.module.css";

/** What is of the whole database, shown over the table that was open. */
type Whole = "query" | "schema";

const LOWEST = 360;
/** As in the styles: less has no room for the list, or for these names. */
const NARROW = 704;

const WHOLE = [
  ["query", "Query", "Write and run a SELECT query", ListSearchIcon],
  ["schema", "Schema", "Show the SQL of all tables and views", CodeIcon],
] as const;

function useSchema(database: string) {
  const [schema, setSchema] = useState<Schema>();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState<Failure>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setSchema(undefined);
    setCounts({});
    setError(undefined);
    ask<Schema>(database, { op: "schema" }, signal).then(
      (found) => {
        if (signal.aborted) return;
        setSchema(found);
        // Counting a view would run it.
        const tables = found.tables
          .filter(({ type }) => type === "table")
          .map(({ name }) => name);
        if (!tables.length) return;
        ask<{ counts: Record<string, number> }>(
          database,
          { op: "counts", tables },
          signal,
        ).then(
          (answer) => !signal.aborted && setCounts(answer.counts),
          () => {},
        );
      },
      (reason) => !signal.aborted && setError(failureOf(reason)),
    );
    return () => controller.abort();
  }, [database]);
  return { schema, counts, error };
}

const allSql = (tables: readonly Table[]): SqlPart[] => {
  const of = (type: Table["type"]) =>
    tables.filter((one) => one.type === type && one.sql).map(({ sql }) => sql);
  return [
    { title: "Tables", statements: of("table") },
    { title: "Indexes", statements: tables.flatMap(({ indexes }) => indexes) },
    { title: "Views", statements: of("view") },
    {
      title: "Triggers",
      statements: tables.flatMap(({ triggers }) => triggers),
    },
  ];
};

export default function Database({
  database,
  download,
  name,
}: {
  database: string;
  download: string | undefined;
  /** The file's. */
  name: string;
}) {
  const colorMode = useColorMode();
  const { schema, counts, error } = useSchema(database);
  const [whole, setWhole] = useState<Whole>();
  const frame = useRef<HTMLDivElement>(null);
  const box = useVisibleBox(frame);
  const narrow = !!box && box.width < NARROW;
  return (
    <div
      className={viewerStyles.document}
      data-color-mode={colorMode}
      data-wide-preview=""
    >
      <FileToolbar
        download={download}
        name={name}
        view={
          schema?.tables.length ? (
            <span className={styles.whole}>
              {WHOLE.map(([one, label, about, Icon]) => (
                <Button
                  aria-label={label}
                  aria-pressed={one === whole}
                  key={one}
                  onClick={() => setWhole(one === whole ? undefined : one)}
                  size="sm"
                  title={about}
                  variant="outline-subtle"
                >
                  <Icon size={16} aria-hidden="true" />
                  {narrow ? null : label}
                </Button>
              ))}
            </span>
          ) : null
        }
      />
      <div
        className={styles.database}
        data-color-mode={colorMode}
        data-testid="files-database"
        ref={frame}
        style={
          {
            "--room": `${Math.max(LOWEST, box?.height ?? 0)}px`,
          } as CSSProperties
        }
      >
        {error ? (
          error.status === 415 ? (
            <UnsupportedFile />
          ) : (
            <Notice title="Unable to open the database." text={error.message} />
          )
        ) : !schema ? (
          <p className={styles.empty} role="status">
            <LoadingSpinner />
            Opening the database…
          </p>
        ) : !schema.tables.length ? (
          <p className={styles.empty}>This database contains no tables.</p>
        ) : (
          <Opened
            counts={counts}
            database={database}
            onWhole={setWhole}
            schema={schema}
            whole={whole}
          />
        )}
      </div>
    </div>
  );
}

function Opened({
  counts,
  database,
  onWhole,
  schema: { tables, stale },
  whole,
}: {
  counts: Readonly<Record<string, number>>;
  database: string;
  onWhole(whole: Whole | undefined): void;
  schema: Schema;
  whole: Whole | undefined;
}) {
  const first = tables.find(({ type }) => type === "table") ?? tables[0];
  const [open, setOpen] = useState(first?.name ?? "");
  const [views, setViews] = useState<Readonly<Record<string, View>>>({});
  const [query, setQuery] = useState<QueryState>(FIRST_QUERY);
  const [search, setSearch] = useState("");
  const names = useMemo(
    () => new Set(tables.map(({ name }) => name.toLowerCase())),
    [tables],
  );
  const groups = (["table", "view"] as const).map((type) => ({
    type,
    title: type === "table" ? "Tables" : "Views",
    all: tables.filter((one) => one.type === type),
  }));
  const table = whole ? undefined : tables.find(({ name }) => name === open);
  const show = (name: string, view?: Partial<View>) => {
    if (view)
      setViews((before) => ({
        ...before,
        [name]: { ...(before[name] ?? FIRST_VIEW), ...view },
      }));
    setOpen(name);
    onWhole(undefined);
  };
  const follow = (to: string, column: string) => {
    // SQLite finds it whatever its case.
    const found = tables.find(
      ({ name }) => name.toLowerCase() === to.toLowerCase(),
    );
    return (
      found &&
      ((value: string) =>
        show(
          found.name,
          value
            ? {
                tab: "data",
                filters: [{ column, is: "equals", value }],
                sort: undefined,
                page: 0,
                open: 0,
              }
            : {},
        ))
    );
  };

  const picker = (
    <div className={styles.picker}>
      <Select
        groups={groups
          .filter(({ all }) => all.length)
          .map(({ title, all }) => ({
            label: title,
            options: all.map(({ name }) => ({ value: name, label: name })),
          }))}
        label="Show"
        onValueChange={(name) => show(name)}
        size="sm"
        value={open}
        variant="compact"
      />
    </div>
  );
  const parts = useMemo(() => allSql(tables), [tables]);
  const sought = search.trim().toLowerCase();

  return (
    <>
      <nav aria-label="Tables and views" className={styles.list}>
        <SearchField
          label="Search tables and views"
          onValueChange={setSearch}
          placeholder="Search tables and views"
          value={search}
          variant="compact"
        />
        <div className={styles.names}>
          {groups.map(({ type, title, all }) => {
            const found = all.filter(({ name }) =>
              name.toLowerCase().includes(sought),
            );
            if (!found.length) return null;
            const Icon = type === "table" ? TableIcon : EyeIcon;
            return (
              <section aria-label={title} key={type}>
                <h4 className={styles.heading}>
                  {title} <small>{found.length}</small>
                </h4>
                {found.map(({ name }) => (
                  <CutHint key={name} text={name}>
                    <button
                      aria-current={table?.name === name || undefined}
                      data-kind={type}
                      onClick={() => show(name)}
                      type="button"
                    >
                      <Icon size={16} aria-hidden="true" />
                      <span>{name}</span>
                      {counts[name] === undefined ? null : (
                        <small>{counts[name].toLocaleString()}</small>
                      )}
                    </button>
                  </CutHint>
                ))}
              </section>
            );
          })}
          {sought &&
          !tables.some(({ name }) => name.toLowerCase().includes(sought)) ? (
            <p className={styles.heading}>No tables or views match.</p>
          ) : null}
        </div>
      </nav>
      <div className={styles.main}>
        {stale ? (
          <Notice text="Unable to read the latest changes: another program is writing to this database and the server is out of space." />
        ) : null}
        {table ? (
          <TableView
            database={database}
            key={table.name}
            names={names}
            onFollow={follow}
            onQuery={(filters, sort) => {
              setQuery((before) => ({
                ...before,
                text: queryOf(table, filters, sort),
                ran: undefined,
                stopped: false,
                open: undefined,
                page: 0,
              }));
              onWhole("query");
            }}
            onView={(view) =>
              setViews((before) => ({ ...before, [table.name]: view }))
            }
            picker={picker}
            table={table}
            view={views[table.name] ?? FIRST_VIEW}
          />
        ) : whole === "query" ? (
          <QueryBox
            database={database}
            names={names}
            onState={(change) =>
              setQuery((before) => ({ ...before, ...change }))
            }
            state={query}
            tables={tables}
          />
        ) : (
          <>
            <div className={styles.bar}>
              <h3 className={styles.title}>Schema</h3>
              <span className={styles.space} />
              <CopySql parts={parts} />
            </div>
            <SqlParts names={names} parts={parts} />
          </>
        )}
      </div>
    </>
  );
}
