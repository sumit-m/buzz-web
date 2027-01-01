import { expect, it } from "vitest";
import type { Table } from "../../../../server/files/sqlite-types";
import { coloured, queryOf } from "./sql";
import { suggest } from "./suggest";

const table = (
  name: string,
  columns: Record<string, string>,
  type: Table["type"] = "table",
): Table => ({
  name,
  type,
  sql: "",
  columns: Object.entries(columns).map(([column, of]) => ({
    name: column,
    type: of,
    required: false,
    default: null,
    key: false,
  })),
  indexes: [],
  triggers: [],
});
const TABLES = [
  table("customers", { id: "INTEGER", name: "TEXT" }),
  table("orders", { id: "INTEGER", customer_id: "INTEGER", total: "REAL" }),
  table("top customers", { name: "TEXT" }, "view"),
];
const NAMES = new Set(TABLES.map(({ name }) => name));

const colours = (sql: string) =>
  coloured(sql, NAMES)
    .filter(({ colour }) => colour && colour !== "mark")
    .map(({ text, colour }) => `${text}:${colour}`)
    .join(" ");

it("gives every part of a statement the colour of what it means", () => {
  expect(
    colours(
      "CREATE TABLE orders (id INTEGER PRIMARY KEY, name TEXT NOT NULL DEFAULT 'x', pic BLOB, n REAL REFERENCES customers (id))",
    ),
  ).toBe(
    "CREATE:command TABLE:command orders:name INTEGER:number PRIMARY:rule KEY:rule TEXT:text NOT:rule NULL:rule DEFAULT:rule 'x':text BLOB:binary REAL:number REFERENCES:rule customers:name",
  );
  expect(
    colours(
      "SELECT count(*) AS orders, o.date FROM orders o WHERE total IS NOT NULL AND id > 40 -- why",
    ),
  ).toBe(
    "SELECT:command count:function AS:command FROM:command orders:name WHERE:command IS:command NOT:command NULL:command AND:command 40:number -- why:comment",
  );
});

it("writes a table's filters and sort as a query", () => {
  expect(
    queryOf(
      TABLES[1] as Table,
      [
        { column: "total", is: "greater", value: "40" },
        { column: "customer_id", is: "equals", value: "x'y" },
        { column: "id", is: "null", value: "" },
      ],
      { column: "total", descending: true },
    ),
  ).toBe(
    "SELECT *\nFROM orders\nWHERE total > 40\n  AND customer_id = 'x''y'\n  AND id IS NULL\nORDER BY total DESC",
  );
  expect(
    queryOf(
      TABLES[2] as Table,
      [{ column: "name", is: "contains", value: "8%" }],
      undefined,
    ),
  ).toBe(
    "SELECT *\nFROM \"top customers\"\nWHERE name LIKE '%8\\%%' ESCAPE '\\'",
  );
});

const offered = (typed: string) => {
  const caret = typed.indexOf("|");
  const { items } = suggest(typed.replace("|", ""), caret, TABLES);
  return items.map(({ insert, of }) => (of ? `${of}.${insert}` : insert));
};

it("offers tables where one is named, and columns elsewhere", () => {
  expect(offered("SELECT * FROM cust|")).toEqual([
    "customers",
    "orders.customer_id",
    '"top customers"',
  ]);
  expect(offered("SELECT * FROM orders, cus|")[0]).toBe("customers");
  expect(offered("SELECT na| FROM customers")[0]).toBe("customers.name");
  expect(offered("SELECT o.t| FROM orders AS o")).toEqual(["orders.total"]);
  expect(offered("SELECT * FROM orders o JOIN customers c ON c.|")).toEqual([
    "customers.id",
    "customers.name",
  ]);
  expect(offered("SELECT * FROM orders WHER|")).toEqual(["WHERE"]);
  expect(offered("SELECT 'cust|")).toEqual([]);
  expect(offered("SELECT count(*) AS n|")).toEqual([]);
  expect(offered("SELECT * FROM customers|")).toEqual([]);
});
