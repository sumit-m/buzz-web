/** SQL in the page: its colours, each with one meaning, and the query that a
 * table's filters and sort stand for. Pure: no React. */
import { sqlPieces } from "../../../../server/files/sql-text";
import type {
  Filter,
  Sort,
  Table,
} from "../../../../server/files/sqlite-types";

/** What a value or a type is, for its colour; empty when it could be any. */
export type Kind = "number" | "text" | "binary" | "";

/** What a column of `type` holds, by the names SQLite and people use. */
export function kindOf(type: string): Kind {
  if (/INT|REAL|FLOA|DOUB|NUM|DEC|BOOL/i.test(type)) return "number";
  if (/CHAR|CLOB|TEXT|DATE|TIME|JSON/i.test(type)) return "text";
  return /BLOB/i.test(type) ? "binary" : "";
}

export type Colour =
  | "command"
  | "rule"
  | "name"
  | "function"
  | "comment"
  | "mark"
  | Exclude<Kind, "">;

export type Coloured = { text: string; colour?: Colour | undefined };

const words = (list: string) => new Set(list.split(" "));
export const COMMANDS =
  "ALL AND ASC BETWEEN BY CASE CAST COLLATE CROSS DESC DISTINCT ELSE END ESCAPE EXCEPT EXISTS FILTER FROM FULL GLOB GROUP HAVING IN INNER INTERSECT IS JOIN LEFT LIKE LIMIT MATCH NATURAL NOT NULL OFFSET ON OR ORDER OUTER OVER PARTITION RECURSIVE RIGHT SELECT THEN UNION USING VALUES WHEN WHERE WINDOW WITH".split(
    " ",
  );
const COMMAND = words(
  `${COMMANDS.join(" ")} ABORT ACTION AFTER ALWAYS AS BEFORE BEGIN CASCADE CONFLICT CREATE DEFERRABLE DEFERRED DELETE DO DROP EACH FAIL FOR IF IGNORE INDEX INITIALLY INSERT INSTEAD INTO NO NOTHING OF RAISE REPLACE RESTRICT ROLLBACK ROW ROWID SET STRICT TABLE TEMP TEMPORARY TRIGGER UPDATE VIEW VIRTUAL WITHOUT`,
);
const RULE = words(
  "AUTOINCREMENT CHECK CONSTRAINT DEFAULT FOREIGN GENERATED KEY PRIMARY REFERENCES STORED UNIQUE",
);
/** What is named after these is a table, view, index or trigger. */
const NAMES_NEXT = words(
  "TABLE VIEW INDEX TRIGGER EXISTS INTO REFERENCES FROM JOIN UPDATE ON",
);

export const unquoted = (text: string) =>
  /^["`[]/.test(text)
    ? text.slice(1, -1).replaceAll('""', '"').replaceAll("``", "`")
    : text;

export function coloured(sql: string, names: ReadonlySet<string>): Coloured[] {
  const pieces = sqlPieces(sql);
  let before = "";
  let ruled = false;
  return pieces.map(({ kind, text }, at) => {
    if (kind === "space") return { text };
    if (kind === "comment") return { text, colour: "comment" };
    const last = before;
    before = text.toUpperCase();
    if (kind === "mark") return { text, colour: "mark" };
    if (kind === "number" || kind === "string")
      return { text, colour: kind === "number" ? "number" : "text" };
    if (kind === "word") {
      const word = before;
      // NOT NULL is a rule of a column, and part of a condition elsewhere.
      if (word === "NOT" || word === "NULL") {
        const next = pieces.slice(at + 1).find((one) => one.kind !== "space");
        if (word === "NOT")
          ruled = next?.text.toUpperCase() === "NULL" && last !== "IS";
        const rule = ruled;
        if (word === "NULL") ruled = false;
        return { text, colour: rule ? "rule" : "command" };
      }
      if (RULE.has(word)) return { text, colour: "rule" };
      const type = kindOf(text);
      const after = last === "AS" || /^[\p{L}_$"`[]/u.test(last);
      if (
        type &&
        after &&
        !NAMES_NEXT.has(last) &&
        !names.has(text.toLowerCase())
      )
        return { text, colour: type };
      if (COMMAND.has(word) && last !== ".") return { text, colour: "command" };
    }
    const name = unquoted(text).toLowerCase();
    if (
      last !== "." &&
      last !== "AS" &&
      (NAMES_NEXT.has(last) || names.has(name))
    )
      return { text, colour: "name" };
    if (kind === "word" && pieces[at + 1]?.text === "(" && last !== ".")
      return { text, colour: "function" };
    return { text };
  });
}

const RESERVED = new Set([...COMMAND, ...RULE]);

/** `name` as SQL needs it: quoted only when it has to be. */
export const named = (name: string) =>
  /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !RESERVED.has(name.toUpperCase())
    ? name
    : `"${name.replaceAll('"', '""')}"`;

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;

/** The query that shows what `filters` and `sort` show of a table. */
export function queryOf(
  table: Pick<Table, "name" | "columns">,
  filters: readonly Filter[],
  sort: Sort | undefined,
) {
  const conditions = filters.map(({ column, is, value }) => {
    const type = table.columns.find(({ name }) => name === column)?.type ?? "";
    const number =
      /^\s*[+-]?(\d+(\.\d*)?|\.\d+)\s*$/.test(value) && kindOf(type) !== "text";
    const compared = number ? value.trim() : literal(value);
    switch (is) {
      case "null":
        return `${named(column)} IS NULL`;
      case "filled":
        return `${named(column)} IS NOT NULL`;
      case "contains": {
        const escaped = value.replace(/[\\%_]/g, "\\$&");
        return `${named(column)} LIKE ${literal(`%${escaped}%`)}${escaped === value ? "" : " ESCAPE '\\'"}`;
      }
      default:
        return `${named(column)} ${{ equals: "=", greater: ">", less: "<" }[is]} ${compared}`;
    }
  });
  return [
    "SELECT *",
    `FROM ${named(table.name)}`,
    ...conditions.map((one, at) => `${at ? "  AND" : "WHERE"} ${one}`),
    ...(sort
      ? [`ORDER BY ${named(sort.column)}${sort.descending ? " DESC" : ""}`]
      : []),
  ].join("\n");
}
