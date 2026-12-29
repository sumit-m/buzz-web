// One question to one SQLite database, answered in a process of its own
// (sqlite.ts starts it): the only way to stop a query that runs too long.
//
// The question is JSON on stdin and the database is open as fd 3. Answers go to
// stdout, a line of JSON each (`rows` answers twice: its rows, then how many
// there are in all), or the bytes of a download. A failure is JSON on stderr.
//
// Anyone may have made the file, so it is opened read-only as one that never
// changes (nothing is written or locked beside it), with SQLite's defensive
// mode, an authorizer that lets statements only read, and a cap on memory;
// sqlite.ts caps time and temporary disk.
import { fstatSync, readdirSync, readFileSync, writeSync } from "node:fs";
import { constants, DatabaseSync, type StatementSync } from "node:sqlite";
import { oneQuery } from "./sql-text.ts";
import {
  type Cell,
  type Column,
  FILTERS,
  PAGE,
  type Question,
  type Rows,
  type Source,
  type Table,
} from "./sqlite-types.ts";

const FD = 3;
const MEMORY = 256 * 1024 * 1024;
/** Characters of a text the grid shows, and those of one opened whole. */
const IN_GRID = 300;
const WHOLE = 1_000_000;
/** Counting every table stops after this; the rest show no number. */
const COUNTS_MS = 5_000;
const READS = new Set([
  "data_version",
  "foreign_key_list",
  "table_list",
  "table_xinfo",
]);

type Value = null | string | number | bigint | Uint8Array;

/** A failure with what the page is told of it. */
const refused = (kind: string) => Object.assign(new Error(kind), { kind });

const named = (name: string) => `"${name.replaceAll('"', '""')}"`;

const openFiles = () =>
  readdirSync("/proc/self/fd")
    .map(Number)
    .filter((fd) => {
      try {
        return fstatSync(fd).isFile();
      } catch {
        // The listing's own.
        return false;
      }
    });

/** The database at fd 3. SQLite looks its path up again, so what it opened is
 * checked to be that same file: whoever can write in a Folder could have put a
 * link to another in its place. */
function openDatabase() {
  const before = new Set(openFiles());
  const database = new DatabaseSync(
    new URL(`file:///proc/self/fd/${FD}?immutable=1`),
    { readOnly: true, readBigInts: true, returnArrays: true },
  );
  const file = fstatSync(FD);
  for (const fd of openFiles()) {
    const opened = fstatSync(fd);
    if (!before.has(fd) && (opened.ino !== file.ino || opened.dev !== file.dev))
      throw refused("moved");
  }
  database.enableDefensive(true);
  database.exec(
    `PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA hard_heap_limit=${MEMORY}`,
  );
  return database;
}

type Listed = { name: string; type: string };

/** Tables and views, SQLite's own left out; virtual tables keep theirs in
 * `shadow` ones. */
function listed(database: DatabaseSync): Listed[] {
  return (database.prepare("PRAGMA table_list").all() as unknown as Value[][])
    .map(
      ([schema, name, type]) =>
        ({ schema, name, type }) as Listed & { schema: string },
    )
    .filter(({ schema, name }) => schema === "main" && !/^sqlite_/i.test(name));
}

function onlyReads(database: DatabaseSync, tables: readonly Listed[]) {
  const shadow = new Set(
    tables.filter(({ type }) => type === "shadow").map(({ name }) => name),
  );
  const writes: number[] = [
    constants.SQLITE_INSERT,
    constants.SQLITE_UPDATE,
    constants.SQLITE_DELETE,
  ];
  database.setAuthorizer((action, first, second) => {
    const fine =
      action === constants.SQLITE_SELECT ||
      action === constants.SQLITE_READ ||
      action === constants.SQLITE_RECURSIVE ||
      (action === constants.SQLITE_FUNCTION && second !== "load_extension") ||
      (action === constants.SQLITE_PRAGMA && READS.has(first ?? "")) ||
      // An R-tree prepares its writes as it opens; read-only, none can run.
      (writes.includes(action) && shadow.has(first ?? ""));
    return fine ? constants.SQLITE_OK : constants.SQLITE_DENY;
  });
}

function columnsOf(database: DatabaseSync, table: string): Column[] {
  const rows = database
    .prepare(`PRAGMA table_xinfo(${named(table)})`)
    .all() as unknown as Value[][];
  const links = new Map<string, { table: string; column: string }>();
  const foreign = database
    .prepare(`PRAGMA foreign_key_list(${named(table)})`)
    .all() as unknown as Value[][];
  for (const [id, , to, from, column] of foreign) {
    // A key of several columns names no row by one of them.
    if (foreign.filter((one) => one[0] === id).length > 1) continue;
    const found =
      column ??
      (
        database
          .prepare(`PRAGMA table_xinfo(${named(String(to))})`)
          .all() as unknown as Value[][]
      ).find((one) => one[5] === 1n)?.[1];
    if (found)
      links.set(String(from), { table: String(to), column: String(found) });
  }
  return rows
    .filter((row) => row[6] !== 1n)
    .map(([, name, type, required, otherwise, key]) => {
      const link = links.get(String(name));
      return {
        name: String(name),
        type: String(type),
        required: required === 1n,
        default: otherwise === null ? null : String(otherwise),
        key: key !== 0n,
        ...(link ? { links: link } : {}),
      };
    });
}

function schema(database: DatabaseSync, tables: readonly Listed[]): Table[] {
  const made = database
    .prepare("SELECT type, tbl_name, name, sql FROM sqlite_schema")
    .all() as unknown as (string | null)[][];
  const sqlOf = (type: string, table: string) =>
    made
      .filter((one) => one[0] === type && one[1] === table && one[3])
      .map((one) => `${one[3]};`);
  return tables
    .filter(({ type }) => type !== "shadow")
    .map(({ name, type }) => {
      let columns: Column[] = [];
      try {
        columns = columnsOf(database, name);
      } catch {
        // A view of something that is gone; opening it says what.
      }
      const kind = type === "view" ? "view" : "table";
      return {
        name,
        type: kind,
        sql: sqlOf(kind, name)[0] ?? "",
        columns,
        indexes: sqlOf("index", name),
        triggers: sqlOf("trigger", name),
      } satisfies Table;
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

const NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
const isText = (type: string) =>
  /CHAR|CLOB|TEXT/i.test(type) && !/INT/i.test(type);

/** The text typed into a filter as the number it is written as. */
const numeric = (value: string): Value => {
  const text = value.trim();
  if (/^[+-]?\d+$/.test(text)) {
    const whole = BigInt(text);
    if (BigInt.asIntN(64, whole) === whole) return whole;
  }
  return Number(text);
};

type Read = {
  sql: string;
  /** Counts the same rows. */
  count: string;
  values: Value[];
  /** Binary values are their sizes. */
  sized: boolean;
};

/** The rows of `source`, in an order that is the same each time. `short`
 * reads of a binary value only its size, and of a text only its start. */
function reading(database: DatabaseSync, source: Source, short: boolean): Read {
  if ("sql" in source) {
    const query = oneQuery(source.sql);
    if ("problem" in query) throw refused(query.problem);
    return {
      sql: query.sql,
      count: `SELECT count(*) FROM (${query.sql}\n)`,
      values: [],
      sized: false,
    };
  }
  const { table, filters = [], sort } = source;
  const columns = columnsOf(database, table);
  const typeOf = (name: string) => {
    const found = columns.find((column) => column.name === name);
    if (!found) throw refused("no-column");
    return found.type;
  };
  const values: Value[] = [];
  const where = filters.map(({ column, is, value }) => {
    const type = typeOf(column);
    const at = named(column);
    const number = NUMBER.test(value.trim()) && !isText(type);
    if (!FILTERS.includes(is)) throw refused("invalid");
    if (is === "null") return `${at} IS NULL`;
    if (is === "filled") return `${at} IS NOT NULL`;
    if (is === "contains") {
      values.push(`%${value.replace(/[\\%_]/g, "\\$&")}%`);
      return `${at} LIKE ? ESCAPE '\\'`;
    }
    if (is === "equals") {
      values.push(value);
      if (!number) return `${at} = ?`;
      values.push(numeric(value));
      return `(${at} = ? OR ${at} = ?)`;
    }
    values.push(number ? numeric(value) : value);
    return `${at} ${is === "greater" ? ">" : "<"} ?`;
  });
  const sized = short && columns.length > 0;
  const shown = !sized
    ? "*"
    : columns
        .map(({ name }) => {
          const at = named(name);
          return `CASE typeof(${at}) WHEN 'blob' THEN CAST(length(${at}) AS BLOB) WHEN 'text' THEN substr(${at}, 1, ${IN_GRID + 1}) ELSE ${at} END AS ${at}`;
        })
        .join(", ");
  const order: string[] = [];
  if (sort) {
    typeOf(sort.column);
    order.push(`${named(sort.column)} ${sort.descending ? "DESC" : "ASC"}`);
    order.push(...rowName(database, table, columns));
  }
  // Named with their table: alone, a column's name means what is shown of it.
  const by = order.map((one) => `${named(table)}.${one}`).join(", ");
  const from = `FROM ${named(table)}${where.length ? ` WHERE ${where.join(" AND ")}` : ""}`;
  return {
    sql: `SELECT ${shown} ${from}${by ? ` ORDER BY ${by}` : ""}`,
    count: `SELECT count(*) ${from}`,
    values,
    sized,
  };
}

/** What tells a table's rows apart: its row id, or its key when it has none;
 * nothing for a view. */
function rowName(
  database: DatabaseSync,
  table: string,
  columns: readonly Column[],
) {
  const taken = new Set(columns.map(({ name }) => name.toLowerCase()));
  const id = ["rowid", "_rowid_", "oid"].find((name) => !taken.has(name));
  try {
    if (id) {
      database.prepare(`SELECT ${id} FROM ${named(table)} LIMIT 0`);
      return [id];
    }
  } catch {
    // WITHOUT ROWID, or a view.
  }
  return columns.filter(({ key }) => key).map(({ name }) => named(name));
}

/** A real number as SQLite's own shell writes it. */
const real = (value: number) =>
  Number.isInteger(value) && !/e/.test(String(value))
    ? `${value}.0`
    : String(value).replace("Infinity", "Inf");

function cell(value: Value, sized: boolean, limit: number): Cell {
  if (typeof value === "string")
    return value.length > limit ? { start: value.slice(0, limit) } : value;
  if (typeof value === "bigint") {
    const number = Number(value);
    return Number.isSafeInteger(number) ? number : { n: String(value) };
  }
  if (typeof value === "number") return { n: real(value) };
  if (value === null) return null;
  return {
    size: sized
      ? Number(Buffer.from(value).toString("latin1"))
      : value.byteLength,
  };
}

const say = (bytes: string | Uint8Array) => {
  const all = typeof bytes === "string" ? Buffer.from(bytes) : bytes;
  for (let at = 0; at < all.byteLength; ) {
    try {
      at += writeSync(1, all, at);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EAGAIN") throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
    }
  }
};
const answer = (value: unknown) => say(`${JSON.stringify(value)}\n`);

const columnsOfRead = (statement: StatementSync) =>
  statement.columns().map(({ name, type }) => ({ name, type: type ?? "" }));

function* rowsOf(statement: StatementSync, values: readonly Value[]) {
  yield* statement.iterate(...values) as unknown as Iterable<Value[]>;
}

function rows(database: DatabaseSync, source: Source, page: number) {
  const started = performance.now();
  const from = page * PAGE;
  const table = "table" in source;
  const { sql, count, values, sized } = reading(database, source, true);
  // A query keeps its own columns' names by being run as it is written.
  const statement = database.prepare(
    table ? `${sql} LIMIT ${PAGE + 1} OFFSET ${from}` : sql,
  );
  const found: Cell[][] = [];
  let at = table ? from : 0;
  let more = false;
  for (const row of rowsOf(statement, values)) {
    if (at >= from + PAGE) {
      more = true;
      break;
    }
    if (at++ >= from)
      found.push(row.map((value) => cell(value, sized, IN_GRID)));
  }
  const shown: Rows = {
    columns: columnsOfRead(statement),
    rows: found,
    more,
    total: more || (from && !found.length) ? null : from + found.length,
    ms: performance.now() - started,
  };
  answer(shown);
  if (shown.total !== null) return;
  const [total] = database.prepare(count).get(...values) as unknown as Value[];
  answer({ total: Number(total), ms: performance.now() - started });
}

/** Row `at` as it is stored, with its columns. */
function rowAt(database: DatabaseSync, source: Source, at: number) {
  const { sql, values } = reading(database, source, false);
  const table = "table" in source;
  const statement = database.prepare(
    table ? `${sql} LIMIT 1 OFFSET ${at}` : sql,
  );
  let left = table ? 0 : at;
  for (const row of rowsOf(statement, values))
    if (left-- === 0) return { columns: columnsOfRead(statement), row };
  throw refused("no-row");
}

const quoted = (text: string) =>
  /[",\r\n]/.test(text) || /^\s|\s$/.test(text)
    ? `"${text.replaceAll('"', '""')}"`
    : text;

const written = (value: Value) =>
  value === null
    ? ""
    : typeof value === "string"
      ? quoted(value)
      : typeof value === "number"
        ? real(value)
        : typeof value === "bigint"
          ? String(value)
          : `[binary: ${value.byteLength} bytes]`;

function csv(database: DatabaseSync, source: Source) {
  const { sql, values } = reading(database, source, false);
  const statement = database.prepare(sql);
  let text = `${columnsOfRead(statement)
    .map(({ name }) => quoted(name))
    .join(",")}\r\n`;
  for (const row of rowsOf(statement, values)) {
    text += `${row.map(written).join(",")}\r\n`;
    if (text.length < 256 * 1024) continue;
    say(text);
    text = "";
  }
  say(text);
}

function counts(database: DatabaseSync, tables: readonly string[]) {
  const until = performance.now() + COUNTS_MS;
  for (const table of tables) {
    if (performance.now() > until) return;
    try {
      const [count] = database
        .prepare(`SELECT count(*) FROM ${named(table)}`)
        .get() as unknown as Value[];
      answer({ table, count: Number(count) });
    } catch {
      // Opening the table says what is wrong with it.
    }
  }
}

function reply(database: DatabaseSync, question: Question) {
  const tables = listed(database);
  onlyReads(database, tables);
  switch (question.op) {
    case "schema":
      return answer({ tables: schema(database, tables) });
    case "counts":
      return counts(database, question.tables);
    case "rows":
      return rows(database, question, question.page);
    case "row": {
      const { row, columns } = rowAt(database, question, question.at);
      return answer({
        columns,
        rows: [row.map((value) => cell(value, false, WHOLE))],
      });
    }
    case "csv":
      return csv(database, question);
    case "value": {
      const { row } = rowAt(database, question, question.at);
      const value = row[question.column];
      if (value === undefined || value === null) throw refused("no-row");
      return say(
        typeof value === "string" || value instanceof Uint8Array
          ? value
          : written(value),
      );
    }
  }
}

/** Puts the changes beside a copied database into its file, for it to be
 * read alone. */
function settle(path: string) {
  const database = new DatabaseSync(path);
  database.enableDefensive(true);
  database.exec("PRAGMA trusted_schema=OFF; PRAGMA journal_mode=DELETE");
  database.close();
}

/** SQLite's result codes, by what the page says about them. */
const KINDS: Record<number, string> = {
  7: "memory",
  8: "writes",
  10: "disk",
  11: "damaged",
  13: "disk",
  14: "moved",
  23: "writes",
  26: "damaged",
};

/** Answers the question on stdin, and ends the process. */
export function runReader(): never {
  let code = 0;
  try {
    const question = JSON.parse(readFileSync(0, "utf8")) as
      | Question
      | { op: "settle"; path: string };
    if (question.op === "settle") settle(question.path);
    else reply(openDatabase(), question);
  } catch (error) {
    const { kind, errcode, message } = error as Error & {
      kind?: string;
      errcode?: number;
    };
    const known = kind ?? KINDS[(errcode ?? 0) & 0xff];
    writeSync(2, JSON.stringify({ kind: known ?? "sql", message }));
    code = 1;
  }
  process.exit(code);
}
