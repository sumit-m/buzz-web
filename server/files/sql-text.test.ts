import { expect, it } from "vitest";
import { oneQuery } from "./sql-text";

it.each([
  ["SELECT 1;", "SELECT 1"],
  [
    "  -- first\nselect ';' /* ; */;\n-- done",
    "  -- first\nselect ';' /* ; */",
  ],
  ['WITH "a;b" AS (SELECT 1) SELECT * FROM [a;b]', undefined],
  ["VALUES (1, 'it''s; fine')", undefined],
])("takes one query as it is written: %j", (sql, taken) => {
  expect(oneQuery(sql)).toEqual({ sql: taken ?? sql });
});

it.each([
  ["", "empty"],
  ["-- nothing yet\n", "empty"],
  ["SELECT 1; SELECT 2", "several"],
  ["DELETE FROM orders", "writes"],
  ["PRAGMA journal_mode=DELETE", "writes"],
])("refuses %j as %s", (sql, problem) => {
  expect(oneQuery(sql)).toEqual({ problem });
});
