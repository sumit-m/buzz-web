// What the page gets of a SQLite database, over HTTP, each answer from a real
// reader process.
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { open } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Question, Rows, Schema } from "./sqlite-types";

const root = mkdtempSync(join(tmpdir(), "buzz-sqlite-"));
const folder = join(root, "folder");
mkdirSync(folder);
vi.stubEnv("BUZZ_FILES_DIR", join(root, "cache"));
vi.stubEnv("BUZZ_SQLITE_MAX_SECONDS", "2");
vi.stubEnv("BUZZ_SQLITE_STALLED_SECONDS", "3");

let origin = "";
let server: ReturnType<typeof createServer>;
let writer: DatabaseSync;

const make = (name: string, sql: string) => {
  const database = new DatabaseSync(join(folder, name));
  database.exec(sql);
  return database;
};

beforeAll(async () => {
  const { answerDatabase, stopReading } = await import("./sqlite");
  server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "", "http://x");
    if (url.pathname === "/stop") {
      stopReading(url.searchParams.get("job"));
      response.end();
      return;
    }
    const name = url.searchParams.get("name") ?? "";
    const handle = await open(join(folder, name));
    const beside = await open(folder);
    try {
      const who = url.searchParams.get("who") ?? "ann";
      await answerDatabase(response, url.searchParams, who, handle, {
        beside,
        name,
      });
    } catch (error) {
      if (response.headersSent) return void response.destroy();
      response.writeHead((error as { status?: number }).status ?? 500);
      response.end(JSON.stringify({ error: (error as Error).message }));
    } finally {
      await handle.close();
      await beside.close();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  make(
    "shop.db",
    `CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
     CREATE TABLE orders (
       id INTEGER PRIMARY KEY,
       customer_id INTEGER NOT NULL REFERENCES customers,
       status TEXT NOT NULL DEFAULT 'open',
       total REAL,
       note TEXT,
       receipt BLOB
     );
     CREATE INDEX orders_by_status ON orders (status);
     CREATE TABLE settings (key TEXT PRIMARY KEY, value) WITHOUT ROWID;
     CREATE VIEW paid AS SELECT id, total FROM orders WHERE status = 'paid';
     CREATE VIEW broken AS SELECT * FROM gone;
     CREATE VIRTUAL TABLE words USING fts5(body);
     CREATE VIRTUAL TABLE places USING rtree(id, x0, x1);
     INSERT INTO places VALUES (1, 2, 3);
     INSERT INTO words VALUES ('fresh bread');
     INSERT INTO customers VALUES (1, 'Ines'), (2, 'Theo');
     INSERT INTO settings VALUES ('big', 9223372036854775807), ('10', 'ten');
     WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 250)
       INSERT INTO orders SELECT i, 1 + i % 2, iif(i % 5, 'paid', 'open'), i / 2.0,
         iif(i = 1, 'side "door", 8%', NULL), iif(i = 1, x'00ff10', NULL) FROM n;`,
  ).close();
  // Left open, with its last row only in the file beside it.
  writer = make("live.db", "PRAGMA journal_mode=WAL; CREATE TABLE t (a)");
  writer.exec("PRAGMA wal_autocheckpoint=0; INSERT INTO t VALUES (7)");
  writeFileSync(join(folder, "notes.db"), "not a database at all, but text");
  writeFileSync(join(folder, "empty.db"), "");
});

afterAll(() => {
  writer.close();
  server.close();
});

const ask = (question: Question, name = "shop.db", more = "") =>
  fetch(
    `${origin}/?${new URLSearchParams({ name, q: JSON.stringify(question) })}${more}`,
  );
const rows = async (question: Question, name?: string) =>
  (await (await ask(question, name)).json()) as Rows & { error?: string };

it("tells the tables and views, their columns and their SQL", async () => {
  const { tables } = (await (await ask({ op: "schema" })).json()) as Schema;
  expect(tables.map(({ name, type }) => `${type} ${name}`)).toEqual([
    "view broken",
    "table customers",
    "table orders",
    "view paid",
    "table places",
    "table settings",
    "table words",
  ]);
  const orders = tables.find(({ name }) => name === "orders");
  expect(orders?.sql).toMatch(/^CREATE TABLE orders[\s\S]*;$/);
  expect(orders?.indexes).toEqual([
    "CREATE INDEX orders_by_status ON orders (status);",
  ]);
  expect(orders?.columns.slice(0, 3)).toEqual([
    { name: "id", type: "INTEGER", required: false, default: null, key: true },
    {
      name: "customer_id",
      type: "INTEGER",
      required: true,
      default: null,
      key: false,
      links: { table: "customers", column: "id" },
    },
    {
      name: "status",
      type: "TEXT",
      required: true,
      default: "'open'",
      key: false,
    },
  ]);
  const { counts } = await (
    await ask({ op: "counts", tables: ["orders", "broken", "customers"] })
  ).json();
  expect(counts).toEqual({ orders: 250, customers: 2 });
});

it("reads a page of rows, sorted and filtered", async () => {
  const first = await rows({ op: "rows", table: "orders", page: 0 });
  expect(first).toMatchObject({ total: 250, more: true });
  expect(first.rows).toHaveLength(100);
  expect(first.rows[0]).toEqual([
    1,
    2,
    "paid",
    { n: "0.5" },
    'side "door", 8%',
    { size: 3 },
  ]);
  const last = await rows({
    op: "rows",
    table: "orders",
    page: 2,
    sort: { column: "total", descending: true },
  });
  expect(last).toMatchObject({ total: 250, more: false });
  expect(last.rows.at(-1)?.[0]).toBe(1);

  const filtered = async (
    column: string,
    is: "equals" | "contains" | "greater" | "less" | "null" | "filled",
    value = "",
    table = "orders",
  ) =>
    (
      await rows({
        op: "rows",
        table,
        page: 0,
        filters: [{ column, is, value }],
      })
    ).total;
  expect(await filtered("status", "equals", "open")).toBe(50);
  expect(await filtered("customer_id", "equals", "2")).toBe(125);
  expect(await filtered("note", "contains", "DOOR")).toBe(1);
  expect(await filtered("note", "contains", "8%")).toBe(1);
  expect(await filtered("note", "contains", "9%")).toBe(0);
  expect(await filtered("total", "greater", "100")).toBe(50);
  expect(await filtered("total", "less", "1")).toBe(1);
  expect(await filtered("receipt", "null")).toBe(249);
  expect(await filtered("receipt", "filled")).toBe(1);
  expect(await filtered("value", "equals", "ten", "settings")).toBe(1);
});

it("reads views, virtual tables and values JSON has no number for", async () => {
  expect((await rows({ op: "rows", table: "paid", page: 0 })).total).toBe(200);
  expect((await rows({ op: "rows", table: "words", page: 0 })).rows).toEqual([
    ["fresh bread"],
  ]);
  expect((await rows({ op: "rows", table: "places", page: 0 })).total).toBe(1);
  const settings = await rows({
    op: "rows",
    table: "settings",
    page: 0,
    sort: { column: "value", descending: false },
  });
  expect(settings.rows).toEqual([
    ["big", { n: "9223372036854775807" }],
    ["10", "ten"],
  ]);
  expect(
    (await rows({ op: "rows", table: "broken", page: 0 })).error,
  ).toContain("gone");
});

it("runs a query as it is written, a page at a time", async () => {
  const sql =
    "SELECT customers.name, count(*) AS orders, 1 AS orders FROM orders JOIN customers ON customers.id = customer_id GROUP BY 1 ORDER BY 1; -- all";
  const found = await rows({ op: "rows", sql, page: 0 });
  expect(found.columns.map(({ name }) => name)).toEqual([
    "name",
    "orders",
    "orders",
  ]);
  expect(found.rows).toEqual([
    ["Ines", 125, 1],
    ["Theo", 125, 1],
  ]);
  const second = await rows({
    op: "rows",
    sql: "SELECT id FROM orders ORDER BY id DESC",
    page: 1,
  });
  expect(second).toMatchObject({ total: 250, more: true });
  expect(second.rows[0]).toEqual([150]);
});

it.each([
  ["DELETE FROM orders", "Only SELECT queries run here"],
  ["WITH a AS (SELECT 1) DELETE FROM orders", "Only SELECT queries run here"],
  ["SELECT 1; SELECT 2", "Only one query can be run at a time"],
  ["SELECT nme FROM customers", "no such column: nme"],
  ["SELECT load_extension('x')", "not authorized"],
])("refuses %s", async (sql, error) => {
  const response = await ask({ op: "rows", sql, page: 0 });
  expect(response.status).toBe(422);
  expect((await response.json()).error).toContain(error);
});

const ENDLESS =
  "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n) SELECT count(*) FROM n";

it("stops a query that runs too long, or that its page stops", async () => {
  const late = await ask({ op: "rows", sql: ENDLESS, page: 0 });
  expect([late.status, (await late.json()).error]).toEqual([
    504,
    "Stopped after 2 seconds",
  ]);
  const started = performance.now();
  const asked = ask(
    { op: "rows", sql: ENDLESS, page: 0 },
    "shop.db",
    "&job=j1",
  );
  await new Promise((resolve) => setTimeout(resolve, 300));
  await fetch(`${origin}/stop?job=j1`);
  expect((await asked).status).toBe(499);
  expect(performance.now() - started).toBeLessThan(1500);
});

it("shows the rows even when counting them all takes too long", async () => {
  const sql =
    "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n) SELECT i FROM n";
  const found = await rows({ op: "rows", sql, page: 0 });
  expect(found).toMatchObject({ total: null, more: true });
  expect(found.rows).toHaveLength(100);
}, 10_000);

it("gives one row whole, a value as it is stored and all rows as CSV", async () => {
  const filters = [{ column: "id", is: "less", value: "3" } as const];
  const row = await rows({ op: "row", table: "orders", at: 0, filters });
  expect(row.rows[0]?.[4]).toBe('side "door", 8%');
  const receipt = await ask(
    { op: "value", table: "orders", at: 0, column: 5 },
    "shop.db",
    "&as=receipt",
  );
  expect(new Uint8Array(await receipt.arrayBuffer())).toEqual(
    new Uint8Array([0, 0xff, 0x10]),
  );
  const csv = await ask({ op: "csv", table: "orders", filters });
  expect(csv.headers.get("content-disposition")).toContain("attachment");
  expect(await csv.text()).toBe(
    'id,customer_id,status,total,note,receipt\r\n1,2,paid,0.5,"side ""door"", 8%",[binary: 3 bytes]\r\n2,1,paid,1.0,,\r\n',
  );
});

const NUMBERS =
  "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 3000000)";

it("opens a database while downloads wait for a slow connection, and ends those", async () => {
  const sql = `${NUMBERS} SELECT i, printf('%0100d', i) FROM n`;
  const slow = await Promise.all(
    ["ann", "ben"].map((who) =>
      ask({ op: "csv", sql }, "shop.db", `&who=${who}`),
    ),
  );
  const third = ask({ op: "csv", table: "customers" }, "shop.db", "&who=cleo");
  const schema = (await (await ask({ op: "schema" })).json()) as Schema;
  expect(schema.tables.length).toBeGreaterThan(0);
  expect(await (await third).text()).toBe("id,name\r\n1,Ines\r\n2,Theo\r\n");
  // The third got its turn by one of them being ended.
  const ends = await Promise.allSettled(slow.map((one) => one.text()));
  expect(ends.map(({ status }) => status)).toContain("rejected");
}, 15_000);

it("doesn't pass off a download that failed on the way as a whole one", async () => {
  const sql = `${NUMBERS} SELECT iif(i < 200000, i, abs(-9223372036854775807 - 1)) FROM n`;
  const csv = await ask({ op: "csv", sql });
  expect(csv.status).toBe(200);
  await expect(csv.text()).rejects.toThrow();
});

it("reads a database in use with its last changes, and leaves nothing beside it", async () => {
  const before = readdirSync(folder);
  expect(
    (await rows({ op: "rows", table: "t", page: 0 }, "live.db")).rows,
  ).toEqual([[7]]);
  // As it was left by a program that crashed, or copied with its changes.
  for (const suffix of ["", "-wal"])
    copyFileSync(
      join(folder, `live.db${suffix}`),
      join(folder, `left.db${suffix}`),
    );
  expect(
    (await rows({ op: "rows", table: "t", page: 0 }, "left.db")).rows,
  ).toEqual([[7]]);
  expect(readdirSync(folder)).toEqual(
    [...before, "left.db", "left.db-wal"].sort(),
  );
});

it("says what isn't a database, and opens an empty one", async () => {
  expect((await ask({ op: "schema" }, "notes.db")).status).toBe(415);
  expect(await (await ask({ op: "schema" }, "empty.db")).json()).toEqual({
    tables: [],
  });
});

it("says when a database is damaged", async () => {
  const bytes = new Uint8Array(40_960).fill(7);
  bytes.set(new TextEncoder().encode("SQLite format 3\0"));
  writeFileSync(join(folder, "damaged.db"), bytes);
  const response = await ask({ op: "schema" }, "damaged.db");
  expect([response.status, (await response.json()).error]).toEqual([
    422,
    "The database is damaged",
  ]);
});

it("reads an upload once, and asks the relay each time who may", async () => {
  const { answerUpload } = await import("./sqlite");
  const blob = `${"ab".repeat(32)}.db`;
  const asked: string[] = [];
  const tokenOf = (pubkey: string) => btoa(JSON.stringify({ pubkey }));
  const [me, you] = [tokenOf("me"), tokenOf("you")];
  const relay = createServer((request, response) => {
    asked.push(`${request.method} ${request.headers.authorization}`);
    const known = request.url === `/media/${blob}`;
    const bytes = readFileSync(join(folder, "shop.db"));
    response.writeHead(
      !known
        ? 404
        : request.headers.authorization === `Nostr ${me}`
          ? 200
          : 403,
      { "content-length": bytes.byteLength },
    );
    response.end(request.method === "GET" ? bytes : undefined);
  });
  const front = createServer((request, response) => {
    const { searchParams } = new URL(request.url ?? "", "http://x");
    const { port } = relay.address() as AddressInfo;
    answerUpload(
      response,
      `http://127.0.0.1:${port}`,
      searchParams,
      request.headers.authorization,
    ).catch((error: { status?: number }) => {
      response.writeHead(error.status ?? 500);
      response.end();
    });
  });
  for (const one of [relay, front])
    await new Promise<void>((done) => one.listen(0, "127.0.0.1", done));
  const open = (who: string, name = blob) =>
    fetch(
      `http://127.0.0.1:${(front.address() as AddressInfo).port}/?${new URLSearchParams({ blob: name, q: JSON.stringify({ op: "rows", table: "customers", page: 0 }) })}`,
      { headers: { Authorization: `Nostr ${who}` } },
    );
  try {
    expect((await open(you)).status).toBe(403);
    const together = await Promise.all([open(me), open(me)]);
    for (const one of together) expect((await one.json()).total).toBe(2);
    expect((await open(you)).status).toBe(403);
    expect(asked.filter((one) => one.startsWith("GET"))).toHaveLength(1);
    expect((await open(me, "../secret")).status).toBe(400);
    expect((await open(me, "cd".repeat(32))).status).toBe(404);
  } finally {
    relay.close();
    front.close();
  }
});
