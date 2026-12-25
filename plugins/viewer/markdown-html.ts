/** HTML in a Markdown file, such as the centred title many READMEs start with,
 * as the Markdown it stands for. Nothing else of it is kept: no scripts,
 * styles or attributes but a link's address, a picture's address and size, and
 * centring. */
import type {
  BlockContent,
  DefinitionContent,
  ListItem,
  PhrasingContent,
  Root,
  RootContent,
  TableRow,
} from "mdast";

type Block = BlockContent | DefinitionContent;

const MAX_DEPTH = 50;

const LEFT_OUT = new Set(
  "script style template iframe object embed svg math head title noscript form input button select textarea".split(
    " ",
  ),
);
const BLOCKS = new Set(
  "address article aside blockquote center details div dl dd dt fieldset figcaption figure footer h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section summary table ul".split(
    " ",
  ),
);

const centred = { data: { hProperties: { align: "center" } } };

const isCentred = (element: Element) =>
  element.localName === "center" ||
  element.getAttribute("align")?.toLowerCase() === "center";

const parse = (html: string) =>
  new DOMParser().parseFromString(html, "text/html").body;

const size = (element: Element, name: "width" | "height") => {
  const value = Number.parseInt(element.getAttribute(name) ?? "", 10);
  return value > 0 ? { [name]: value } : {};
};

function inline(nodes: Iterable<Node>, depth = 0): PhrasingContent[] {
  return [...nodes].flatMap((node): PhrasingContent[] => {
    if (node.nodeType === Node.TEXT_NODE)
      return [
        { type: "text", value: (node.textContent ?? "").replace(/\s+/g, " ") },
      ];
    if (!(node instanceof Element) || LEFT_OUT.has(node.localName)) return [];
    if (depth > MAX_DEPTH)
      return [{ type: "text", value: node.textContent ?? "" }];
    const children = () => inline(node.childNodes, depth + 1);
    switch (node.localName) {
      case "br":
        return [{ type: "break" }];
      case "img":
        return [
          {
            type: "image",
            url: node.getAttribute("src") ?? "",
            alt: node.getAttribute("alt") ?? "",
            data: {
              hProperties: {
                ...size(node, "width"),
                ...size(node, "height"),
              },
            },
          },
        ];
      case "a": {
        const url = node.getAttribute("href");
        return url ? [{ type: "link", url, children: children() }] : children();
      }
      case "b":
      case "strong":
        return [{ type: "strong", children: children() }];
      case "i":
      case "em":
        return [{ type: "emphasis", children: children() }];
      case "s":
      case "del":
        return [{ type: "delete", children: children() }];
      case "code":
      case "kbd":
      case "samp":
        return [{ type: "inlineCode", value: node.textContent ?? "" }];
      default:
        return children();
    }
  });
}

const says = (content: readonly PhrasingContent[]) =>
  content.some((part) => part.type !== "text" || part.value.trim());

function blocks(parent: Element, centre: boolean, depth = 0): Block[] {
  const made: Block[] = [];
  let run: Node[] = [];
  const look = centre ? centred : {};
  const flush = () => {
    const children = inline(run, depth);
    run = [];
    if (says(children)) made.push({ type: "paragraph", children, ...look });
  };
  for (const node of parent.childNodes) {
    if (!(node instanceof Element) || !BLOCKS.has(node.localName)) {
      run.push(node);
      continue;
    }
    flush();
    if (depth > MAX_DEPTH) continue;
    const middle = centre || isCentred(node);
    const inside = () => blocks(node, middle, depth + 1);
    const heading = /^h([1-6])$/.exec(node.localName)?.[1];
    if (heading)
      made.push({
        type: "heading",
        depth: Number(heading) as 1 | 2 | 3 | 4 | 5 | 6,
        children: inline(node.childNodes, depth),
        ...(middle ? centred : {}),
      });
    else if (node.localName === "hr") made.push({ type: "thematicBreak" });
    else if (node.localName === "pre")
      made.push({ type: "code", value: node.textContent ?? "" });
    else if (node.localName === "blockquote")
      made.push({ type: "blockquote", children: inside() });
    else if (node.localName === "summary")
      made.push({
        type: "paragraph",
        children: [
          { type: "strong", children: inline(node.childNodes, depth) },
        ],
      });
    else if (node.localName === "ul" || node.localName === "ol")
      made.push({
        type: "list",
        ordered: node.localName === "ol",
        children: [...node.children].map(
          (item): ListItem => ({
            type: "listItem",
            children: blocks(item, middle, depth + 1),
          }),
        ),
      });
    else if (node.localName === "table") {
      const rows = [...node.querySelectorAll("tr")].map(
        (row): TableRow => ({
          type: "tableRow",
          children: [...row.children].map((cell) => ({
            type: "tableCell",
            children: inline(cell.childNodes, depth),
          })),
        }),
      );
      if (rows.length) made.push({ type: "table", children: rows });
    } else made.push(...inside());
  }
  flush();
  return made;
}

/** `<div align="center">` and its end each stand alone when Markdown is
 * between them. */
const OPENS = /^<(?:div|p|center|h[1-6])\b[^>]*>\s*$/i;
const CLOSES = /^<\/(?:div|p|center|h[1-6])\s*>\s*$/i;

/** A remark plugin; a profile that has it sets `html: "convert"`. */
export function markdownHtml() {
  return (tree: Root) => {
    const visit = (parent: { type: string; children: RootContent[] }) => {
      const isBlock = ["root", "blockquote", "listItem"].includes(parent.type);
      const result: RootContent[] = [];
      let centre = false;
      const { children } = parent;
      for (let at = 0; at < children.length; at++) {
        const node = children[at];
        if (!node) continue;
        if (node.type !== "html") {
          if ("children" in node) visit(node);
          if (centre && (node.type === "paragraph" || node.type === "heading"))
            node.data = { ...node.data, ...centred.data };
          result.push(node);
          continue;
        }
        const html = node.value.trim();
        if (isBlock) {
          const body = parse(html);
          if (OPENS.test(html))
            centre =
              !!body.firstElementChild && isCentred(body.firstElementChild);
          else if (CLOSES.test(html)) centre = false;
          else result.push(...blocks(body, centre));
          continue;
        }
        // Inside a line each tag stands alone, its words beside it.
        const href = /^<a\s/i.test(html)
          ? parse(html).querySelector("a")?.getAttribute("href")
          : undefined;
        const end = href
          ? children.findIndex(
              (other, index) =>
                index > at &&
                other.type === "html" &&
                /^<\/a\s*>$/i.test(other.value.trim()),
            )
          : -1;
        if (href && end > at) {
          const link = { type: "link", children: children.slice(at + 1, end) };
          visit(link);
          result.push({
            type: "link",
            url: href,
            children: link.children as PhrasingContent[],
          });
          at = end;
        } else
          result.push(
            ...inline(parse(html).childNodes).filter(
              (part) => part.type !== "text",
            ),
          );
      }
      parent.children = result;
    };
    visit(tree);
  };
}
