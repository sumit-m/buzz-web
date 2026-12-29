// JSON output laid out to read: what fits the width stays on one line, the
// rest breaks into indented lines. Only the spaces between values change, so
// it stays the JSON the command wrote, long numbers and escapes included.

export type Kind = "key" | "string" | "number";
export type Piece = { text: string; kind?: Kind };

type Node =
  | { text: string; kind?: Kind }
  | {
      open: string;
      close: string;
      items: { key?: string; value: Node }[];
      /** Its length on one line. */
      flat: number;
    };

const TOKEN =
  /\s*(?:([{}[\],:])|("(?:[^"\\]|\\.)*")|(-?\d[\d.eE+-]*)|(true|false|null))/y;

/** The values in `text`, one after the other; undefined when it isn't JSON. */
function parse(text: string): Node[] | undefined {
  let at = 0;
  const next = () => {
    TOKEN.lastIndex = at;
    const found = TOKEN.exec(text);
    if (!found) return undefined;
    at = TOKEN.lastIndex;
    return found;
  };
  const value = (token = next()): Node | undefined => {
    if (!token) return undefined;
    const [, mark, string, number, word] = token;
    if (string) return { text: string, kind: "string" };
    if (number) return { text: number, kind: "number" };
    if (word) return { text: word };
    if (mark !== "{" && mark !== "[") return undefined;
    const close = mark === "{" ? "}" : "]";
    const items: { key?: string; value: Node }[] = [];
    let flat = 2;
    let token_ = next();
    while (token_ && token_[1] !== close) {
      let key: string | undefined;
      if (mark === "{") {
        key = token_[2];
        if (!key || next()?.[1] !== ":") return undefined;
        token_ = next();
      }
      const item = value(token_);
      if (!item) return undefined;
      items.push({ ...(key ? { key } : {}), value: item });
      flat += (key ? key.length + 2 : 0) + length(item) + 2;
      token_ = next();
      if (token_?.[1] === ",") {
        token_ = next();
        if (token_?.[1] === close) return undefined;
      } else if (token_?.[1] !== close) return undefined;
    }
    return token_ ? { open: mark, close, items, flat } : undefined;
  };
  const values: Node[] = [];
  while (text.slice(at).trim()) {
    const node = value();
    if (!node) return undefined;
    values.push(node);
  }
  return values;
}

const length = (node: Node) => ("open" in node ? node.flat : node.text.length);

/** `text` as pieces to draw at `columns` characters a line; undefined when it
 * isn't JSON with something in it. */
export function layJson(text: string, columns: number): Piece[] | undefined {
  if (!/^\s*[[{]/.test(text)) return undefined;
  const values = parse(text);
  if (!values) return undefined;
  const pieces: Piece[] = [];
  let plain = "";
  const put = (piece: string, kind?: Kind) => {
    if (!kind) {
      plain += piece;
      return;
    }
    if (plain) pieces.push({ text: plain });
    plain = "";
    pieces.push({ text: piece, kind });
  };
  const draw = (node: Node, indent: number, before: number) => {
    if (!("open" in node)) {
      put(node.text, node.kind);
      return;
    }
    if (!node.items.length) {
      put(node.open + node.close);
      return;
    }
    const broken = indent + before + node.flat > columns;
    const inner = indent + 2;
    put(node.open + (broken || node.open === "[" ? "" : " "));
    node.items.forEach(({ key, value }, index) => {
      if (index) put(broken ? "," : ", ");
      if (broken) put(`\n${" ".repeat(inner)}`);
      if (key) {
        put(key, "key");
        put(": ");
      }
      draw(value, inner, key ? key.length + 2 : 0);
    });
    if (broken) put(`\n${" ".repeat(indent)}`);
    put((broken || node.open === "[" ? "" : " ") + node.close);
  };
  values.forEach((node, index) => {
    if (index) put("\n");
    draw(node, 0, 0);
  });
  if (plain) pieces.push({ text: plain });
  return pieces;
}
