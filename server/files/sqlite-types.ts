// What the page asks of a SQLite database and what it is answered
// (sqlite.ts, plugins/shared/documents/database).

/** null; text; a whole number; any other number, as it is written; binary
 * data by its size; or the start of a text too long for a grid. */
export type Cell =
  | null
  | string
  | number
  | { n: string }
  | { size: number }
  | { start: string };

export type Column = {
  name: string;
  type: string;
  required: boolean;
  default: string | null;
  /** In the table's primary key. */
  key: boolean;
  /** The table and column its values are found in. */
  links?: { table: string; column: string };
};

export type Table = {
  name: string;
  type: "table" | "view";
  sql: string;
  columns: Column[];
  indexes: string[];
  triggers: string[];
};

export type Schema = {
  tables: Table[];
  /** The changes another program has not yet saved into the file are left
   * out: the server had no room to read them. */
  stale?: true;
};

export const FILTERS = [
  "equals",
  "contains",
  "greater",
  "less",
  "null",
  "filled",
] as const;

export type Filter = {
  column: string;
  is: (typeof FILTERS)[number];
  value: string;
};

export type Sort = { column: string; descending: boolean };

/** Rows of a table or view, or of a query. */
export type Source =
  | { table: string; filters?: Filter[]; sort?: Sort }
  | { sql: string };

export type Question =
  | { op: "schema" }
  | { op: "counts"; tables: string[] }
  | ({ op: "rows"; page: number } & Source)
  /** Row `at`, counted from 0, whole. */
  | ({ op: "row"; at: number } & Source)
  /** A download: every row as CSV, or one value as it is stored. */
  | ({ op: "csv" } & Source)
  | ({ op: "value"; at: number; column: number } & Source);

export type Rows = {
  columns: { name: string; type: string }[];
  rows: Cell[][];
  /** Rows in all; null when counting them took too long. */
  total: number | null;
  /** There is a page after this one. */
  more: boolean;
  ms: number;
};

export const PAGE = 100;
