// SQL as its smallest pieces, for the server to tell one statement from two
// and for the page to colour it. Pure: no Node, no DOM.

export type SqlPiece = {
  kind: "word" | "name" | "string" | "number" | "comment" | "mark" | "space";
  text: string;
};

const PIECE =
  /(?<space>\s+)|(?<comment>--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|(?<string>[xX]?'(?:[^']|'')*(?:'|$))|(?<name>"(?:[^"]|"")*(?:"|$)|`(?:[^`]|``)*(?:`|$)|\[[^\]]*(?:\]|$))|(?<number>0[xX][0-9a-fA-F]+|(?:\d[\d_]*(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)|(?<word>[\p{L}_$][\p{L}\p{N}_$]*)|(?<mark>[\s\S])/gu;

export function sqlPieces(sql: string): SqlPiece[] {
  return [...sql.matchAll(PIECE)].map((match) => {
    const kind = Object.entries(match.groups ?? {}).find(
      ([, text]) => text !== undefined,
    )?.[0];
    return { kind: (kind ?? "mark") as SqlPiece["kind"], text: match[0] };
  });
}

const says = (piece: SqlPiece) =>
  piece.kind !== "space" && piece.kind !== "comment";

/** The one statement in `sql`, without what closes it; or why it isn't one
 * that reads. */
export function oneQuery(
  sql: string,
): { sql: string } | { problem: "empty" | "several" | "writes" } {
  const pieces = sqlPieces(sql);
  const first = pieces.find(says);
  if (!first) return { problem: "empty" };
  const end = pieces.findIndex(
    ({ kind, text }) => kind === "mark" && text === ";",
  );
  if (
    end >= 0 &&
    pieces.slice(end + 1).some((one) => says(one) && one.text !== ";")
  )
    return { problem: "several" };
  if (!/^(select|with|values)$/i.test(first.text)) return { problem: "writes" };
  return {
    sql: (end < 0 ? pieces : pieces.slice(0, end))
      .map(({ text }) => text)
      .join(""),
  };
}
