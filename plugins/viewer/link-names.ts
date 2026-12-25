/** What messages call the uploaded files they link to. An upload's address is
 * a hash of its content, `/media/<hash>.<type>`, and most text types end in
 * `.bin`, so its name is only in a link's words: `[report.md](…)`. */

const NAMED =
  /\[((?:\\.|[^\]\\\n]){1,200})\]\(<?(https?:\/\/[^\s)>]+\/media\/[0-9a-f]{64}(?:\.[a-z0-9]{1,8})?)>?(?:\s+"[^"\n]*")?\)/g;
const KEEP = 2_000;

const names = new Map<string, string>();

/** Notes the names in a message's text, as the app folds it into a row
 * (web/app/fold-hooks.ts). The same address is the same file, so any
 * message's name for it will do. */
export function noteLinkNames(text: string) {
  if (!text.includes("/media/")) return;
  for (const [, name, url] of text.matchAll(NAMED)) {
    const plain = name?.replace(/[`*]/g, "").replace(/\\(.)/g, "$1").trim();
    if (!plain || !url || /^https?:/.test(plain)) continue;
    names.delete(url);
    names.set(url, plain);
  }
  for (const url of names.keys()) {
    if (names.size <= KEEP) break;
    names.delete(url);
  }
}

export const linkName = (url: string) => names.get(url);
