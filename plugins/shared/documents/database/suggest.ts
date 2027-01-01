/** What the query box offers for the word being typed: tables and views where
 * one is named, columns elsewhere, then SQL's own words. Pure: no React. */
import { sqlPieces } from "../../../../server/files/sql-text";
import type { Table } from "../../../../server/files/sqlite-types";
import { COMMANDS, named, unquoted } from "./sql";

export type Suggestion = {
  name: string;
  insert: string;
  kind: "table" | "view" | "column" | "word";
  /** The table a column is in. */
  of?: string;
};

const MOST = 8;
const NAMES_NEXT = /^(from|join|into|update|table)$/i;

export function suggest(
  sql: string,
  caret: number,
  tables: readonly Table[],
): { start: number; items: Suggestion[] } {
  const none = { start: caret, items: [] };
  const before = sqlPieces(sql.slice(0, caret));
  const typed = before.at(-1);
  if (typed?.kind === "comment" || typed?.kind === "string") return none;
  const word = typed?.kind === "word" ? typed.text : "";
  const lead = before
    .slice(0, word ? -1 : undefined)
    .filter(({ kind }) => kind !== "comment");
  const said = lead.filter(({ kind }) => kind !== "space");
  const dotted = said.at(-1)?.text === ".";
  // A name of one's own is next.
  if (said.at(-1)?.text.toUpperCase() === "AS") return none;
  if (!word && !dotted) return none;

  const byName = new Map(tables.map((one) => [one.name.toLowerCase(), one]));
  const used = new Map<string, Table>();
  const all = sqlPieces(sql).filter(
    ({ kind }) => kind !== "space" && kind !== "comment",
  );
  all.forEach(({ text }, at) => {
    const table = byName.get(unquoted(text).toLowerCase());
    if (!table || !/^(from|join|,)$/i.test(all[at - 1]?.text ?? "")) return;
    used.set(table.name.toLowerCase(), table);
    const next = all[at + 1]?.text.toLowerCase() === "as" ? at + 2 : at + 1;
    const alias = all[next];
    if (alias?.kind === "word" && !COMMANDS.includes(alias.text.toUpperCase()))
      used.set(alias.text.toLowerCase(), table);
  });

  const columns = (of: Iterable<Table>): Suggestion[] =>
    [...new Set(of)].flatMap((table) =>
      table.columns.map(({ name }) => ({
        name,
        insert: named(name),
        kind: "column" as const,
        of: table.name,
      })),
    );
  const names: Suggestion[] = tables.map(({ name, type }) => ({
    name,
    insert: named(name),
    kind: type,
  }));
  let offered: Suggestion[];
  if (dotted) {
    const owner = unquoted(said.at(-2)?.text ?? "").toLowerCase();
    const table = used.get(owner) ?? byName.get(owner);
    offered = table ? columns([table]) : [];
  } else {
    // In `FROM a, b` the second is named too.
    const clause = said
      .filter(
        ({ kind, text }) =>
          kind === "word" && COMMANDS.includes(text.toUpperCase()),
      )
      .at(-1);
    const naming =
      NAMES_NEXT.test(said.at(-1)?.text ?? "") ||
      (said.at(-1)?.text === "," && NAMES_NEXT.test(clause?.text ?? ""));
    const fields = [...columns(used.values()), ...columns(tables)];
    offered = [
      ...(naming ? [...names, ...fields] : [...fields, ...names]),
      ...COMMANDS.map((name) => ({
        name,
        insert: name,
        kind: "word" as const,
      })),
    ];
  }
  const sought = word.toLowerCase();
  const seen = new Set<string>();
  const fits = offered.filter(({ name, kind, of }) => {
    const key = `${kind} ${of} ${name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return kind === "word"
      ? word.length > 1 && name.toLowerCase().startsWith(sought)
      : name.toLowerCase().startsWith(sought) ||
          (word.length > 2 && name.toLowerCase().includes(sought));
  });
  const starts = ({ name }: Suggestion) =>
    name.toLowerCase().startsWith(sought) ? 0 : 1;
  const items = fits
    .map((item, at) => ({ item, at }))
    .sort((a, b) => starts(a.item) - starts(b.item) || a.at - b.at)
    .map(({ item }) => item)
    .slice(0, MOST);
  // Nothing left to complete.
  if (items.some(({ insert }) => insert === word)) return none;
  return { start: caret - word.length, items };
}
